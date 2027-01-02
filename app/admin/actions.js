'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { adminSession, endAdminSession, startAdminSession } from '@/lib/admin-auth';
import { addOrderNote, all, categoryTrail, one, run, saveShipment, updateOrder } from '@/lib/db';
import { slugify } from '@/lib/format';
import { promoCode, promoPattern } from '@/lib/promotions';

export async function signIn(form) {
  if (!(await startAdminSession(form.get('email'), form.get('password') ?? form.get('key')))) redirect('/admin/login?error=1');
  redirect('/admin');
}

export async function signOut() {
  await endAdminSession();
  redirect('/admin/login');
}

const text = (form, key, max, required = false) => {
  const value = String(form.get(key) || '').trim();
  if ((required && !value) || value.length > max) throw new Error(`Enter a valid ${key} (up to ${max} characters).`);
  return value;
};
const integer = (form, key, min, max) => {
  const value = text(form, key, 12, true);
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < min || number > max) throw new Error(`Enter a valid ${key}.`);
  return number;
};
const imageFrom = form => {
  const image = text(form, 'image', 600);
  if (image && !/^\/(?!\/)[\w/.-]+\.(webp|png|jpe?g|avif|gif)$/i.test(image) && !/^https:\/\/[^\s<>]+$/i.test(image)) throw new Error('Use a local image path or an HTTPS image URL.');
  return image;
};
const pence = (form, key, required = false) => {
  const value = text(form, key, 10, required);
  if (!value) return 0;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) throw new Error(`Enter a valid ${key} in pounds.`);
  return Math.round(Number(value) * 100);
};
const isChecked = (form, field) => Number(form.get(field) === 'on');
const dateField = (form, field) => {
  const value = text(form, field, 10);
  if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value)) throw new Error('Enter a valid promotion date.');
  return value;
};
const trackingLink = (value) => {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { throw new Error('Enter a valid HTTPS tracking link.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Enter a valid HTTPS tracking link.');
  return url.href;
};
async function shipmentLabel(file) {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > 2 * 1024 * 1024) throw new Error('Upload a shipping label of 2 MB or less.');
  const contents = Buffer.from(await file.arrayBuffer());
  const formats = [
    ['application/pdf', 'pdf', Buffer.from('%PDF-')],
    ['image/png', 'png', Buffer.from('89504e470d0a1a0a', 'hex')],
    ['image/jpeg', 'jpg', Buffer.from('ffd8ff', 'hex')],
  ];
  const format = formats.find(([, , signature]) => contents.subarray(0, signature.length).equals(signature));
  if (!format) throw new Error('Upload a PDF, PNG or JPEG shipping label.');
  const [mime, extension] = format;
  const base = file.name.replace(/.*[/\\]/, '').replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9._ -]/g, '').trim().slice(0, 110);
  return { filename: (base || 'shipping-label') + '.' + extension, mime, contents };
}
const getSlug = (form, name) => {
  const slug = slugify(text(form, 'slug', 100) || name);
  if (!slug || slug.length > 100) throw new Error('Enter a valid URL slug.');
  return slug;
};

async function saveProduct(id, form) {
  const name = text(form, 'name', 100, true);
  const values = [getSlug(form, name), name, integer(form, 'store', 1, Number.MAX_SAFE_INTEGER), imageFrom(form),
    text(form, 'description', 5000, true), text(form, 'highlights', 2500), isChecked(form, 'featured'), isChecked(form, 'active')];
  if (id) {
    await run('UPDATE products SET slug=?,name=?,store_id=?,image=?,description=?,highlights=?,featured=?,active=? WHERE id=?', ...values, id);
    return id;
  }
  return (await one('INSERT INTO products (slug,name,store_id,image,description,highlights,featured,active) VALUES (?,?,?,?,?,?,?,?) RETURNING id', ...values)).id;
}

function adminFailure(kind, error) {
  if (error.code === '23505' || error.message.includes('UNIQUE constraint')) return kind === 'promotions' ? 'That promo code is already in use.' : 'That URL slug or SKU is already in use.';
  if (error.code === '23503' || error.message.includes('FOREIGN KEY constraint')) return 'The associated record is missing or still in use.';
  if (!error.code) return error.message;
  console.error('Admin database error:', error.code);
  return 'Could not save the change. Try again.';
}

export async function createProduct(form) {
  if (!(await adminSession())) return { error: 'Your admin session expired. Sign in and try again.' };
  let id;
  try {
    id = await saveProduct(null, form);
  } catch (error) {
    return { error: adminFailure('products', error) };
  }
  revalidatePath('/', 'layout');
  return { id };
}

export async function mutate(kind, id, parent, form) {
  if (!(await adminSession())) redirect('/admin/login');
  let destination = '/admin';
  let errorPath = '/admin';
  let failure;
  try {
    if (kind === 'promotions') {
      destination = '/admin/promotions';
      errorPath = destination + '/' + (id || 'new');
      const code = promoCode(text(form, 'code', 24, true));
      if (!promoPattern.test(code)) throw new Error('Use 3–24 letters, numbers or hyphens for the promo code.');
      const discountKind = text(form, 'kind', 10, true);
      if (!['percent', 'fixed'].includes(discountKind)) throw new Error('Choose a percentage or fixed discount.');
      const amount = discountKind === 'percent' ? integer(form, 'amount', 1, 100) : pence(form, 'amount', true);
      if (!amount) throw new Error('The discount must be greater than zero.');
      const starts = dateField(form, 'starts_on');
      const ends = dateField(form, 'ends_on');
      if (starts && ends && starts > ends) throw new Error('The end date must be on or after the start date.');
      const fields = [code, text(form, 'name', 100, true), discountKind, amount, pence(form, 'minimum'), starts, ends, isChecked(form, 'active')];
      if (id) {
        const original = await one('SELECT code FROM promotions WHERE id=?', id);
        if (!original || original.code !== code) throw new Error('Create a new promotion to use a different code.');
        await run('UPDATE promotions SET name=?,kind=?,amount=?,minimum=?,starts_on=?,ends_on=?,active=? WHERE id=?', ...fields.slice(1), id);
      }
      else await run('INSERT INTO promotions (code,name,kind,amount,minimum,starts_on,ends_on,active) VALUES (?,?,?,?,?,?,?,?)', ...fields);
    } else if (kind === 'storefront') {
      destination = errorPath = '/admin/storefront';
      const settings = {
        eyebrow: text(form, 'eyebrow', 36),
        headline: text(form, 'headline', 75, true),
        description: text(form, 'description', 220),
        image: imageFrom(form),
        primary_label: text(form, 'primary_label', 40, true),
        primary_link: text(form, 'primary_link', 220, true),
        secondary_label: text(form, 'secondary_label', 40),
        secondary_link: text(form, 'secondary_link', 220),
      };
      for (const link of [settings.primary_link, settings.secondary_link]) {
        if (link && !/^\/(?!\/)[a-zA-Z0-9/_?.+%&#=~-]*$/.test(link)) throw new Error('Enter storefront links beginning with a single slash.');
      }
      await run("INSERT INTO settings (key,value) VALUES ('storefront',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(settings));
    } else if (kind === 'categories') {
      destination = '/admin/categories';
      errorPath = destination + '/' + (id || 'new');
      const name = text(form, 'name', 100, true);
      const parentId = form.get('parent') ? integer(form, 'parent', 1, Number.MAX_SAFE_INTEGER) : null;
      if (id && parentId && categoryTrail(parentId, await all('SELECT id,parent_id FROM categories')).some(category => category.id === id)) throw new Error('A category cannot sit inside its own branch.');
      const values = [getSlug(form, name), name, parentId, imageFrom(form), text(form, 'description', 1000)];
      if (id) await run('UPDATE categories SET slug=?,name=?,parent_id=?,image=?,description=? WHERE id=?', ...values, id);
      else await run('INSERT INTO categories (slug,name,parent_id,image,description) VALUES (?,?,?,?,?)', ...values);
    } else if (kind === 'stores') {
      destination = '/admin/stores';
      errorPath = destination + '/' + (id || 'new');
      const name = text(form, 'name', 100, true);
      const values = [getSlug(form, name), name, integer(form, 'category', 1, Number.MAX_SAFE_INTEGER), text(form, 'description', 1000)];
      if (id) await run('UPDATE stores SET slug=?,name=?,category_id=?,description=? WHERE id=?', ...values, id);
      else await run('INSERT INTO stores (slug,name,category_id,description) VALUES (?,?,?,?)', ...values);
    } else if (kind === 'products') {
      destination = '/admin/products';
      errorPath = destination + '/' + (id || 'new');
      destination += '/' + await saveProduct(id, form);
    } else if (kind === 'variants') {
      destination = '/admin/products/' + parent;
      errorPath = destination + '/variants/' + (id || 'new');
      const price = pence(form, 'price', true);
      const compare = pence(form, 'compare_at');
      if (compare && compare <= price) throw new Error('Original price must be above the current price.');
      const values = [text(form, 'sku', 60, true).toUpperCase(), text(form, 'name', 100, true), price, compare,
        integer(form, 'stock', 0, 1000000), imageFrom(form), isChecked(form, 'active')];
      if (id) {
        const originalStock = integer(form, 'original_stock', 0, Number.MAX_SAFE_INTEGER);
        const updated = await run('UPDATE variants SET sku=?,name=?,price=?,compare_at=?,stock=?,image=?,active=? WHERE id=? AND product_id=? AND stock=?',
          ...values, id, parent, originalStock);
        if (!updated) throw new Error('Stock changed while you were editing. Review the current quantity and try again.');
      } else await run('INSERT INTO variants (sku,name,price,compare_at,stock,image,active,product_id) VALUES (?,?,?,?,?,?,?,?)', ...values, parent);
    } else if (kind === 'support') {
      destination = errorPath = '/admin/support/' + id;
      const status = text(form, 'status', 30, true);
      if (!['Open', 'In review', 'Resolved'].includes(status)) throw new Error('Choose a support request status.');
      await run('UPDATE support_requests SET status=? WHERE id=?', status, id);
    } else if (kind === 'shipment') {
      destination = errorPath = '/admin/orders/' + id;
      const untracked = form.get('delivery_mode') === 'untracked';
      const carrier = text(form, 'carrier', 80, !untracked);
      const trackingNumber = untracked ? '' : text(form, 'tracking_number', 100, true);
      await saveShipment(id, {
        carrier, trackingNumber, untracked,
        service: text(form, 'service', 80),
        trackingUrl: untracked ? '' : trackingLink(text(form, 'tracking_url', 500)),
        version: integer(form, 'version', 0, 2147483647),
        label: await shipmentLabel(form.get('label')),
        shipNow: form.get('intent') === 'ship',
      });
    } else if (kind === 'order-note') {
      destination = errorPath = '/admin/orders/' + id;
      await addOrderNote(id, text(form, 'note', 1500, true));
    } else if (kind === 'orders') {
      destination = errorPath = '/admin/orders/' + id;
      await updateOrder(id, text(form, 'status', 30, true));
    } else if (kind === 'remove-category' || kind === 'remove-store') {
      const table = kind === 'remove-category' ? 'categories' : 'stores';
      destination = '/admin/' + table;
      errorPath = destination + '/' + id;
      if (kind === 'remove-category' && (await one('SELECT id FROM categories WHERE parent_id=?', id) || await one('SELECT id FROM stores WHERE category_id=?', id))) {
        throw new Error('Move this category’s subcategories and stores before removing it.');
      }
      if (kind === 'remove-store' && await one('SELECT id FROM products WHERE store_id=?', id)) {
        throw new Error('Move this store’s products before removing it.');
      }
      await run(`DELETE FROM ${table} WHERE id=?`, id);
    }
  } catch (error) {
    failure = adminFailure(kind, error);
  }
  if (failure) redirect(`${errorPath}?error=${encodeURIComponent(failure)}`);
  revalidatePath('/', 'layout');
  redirect(`${destination}?saved=1`);
}
