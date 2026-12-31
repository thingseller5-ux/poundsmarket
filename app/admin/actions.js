'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { adminSession, endAdminSession, startAdminSession } from '@/lib/admin-auth';
import { categoryTrail, one, run, updateOrder } from '@/lib/db';
import { slugify } from '@/lib/format';

export async function signIn(form) {
  if (!(await startAdminSession(form.get('key')))) redirect('/admin/login?error=1');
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
const getSlug = (form, name) => {
  const slug = slugify(text(form, 'slug', 100) || name);
  if (!slug || slug.length > 100) throw new Error('Enter a valid URL slug.');
  return slug;
};

export async function mutate(kind, id, parent, form) {
  if (!(await adminSession())) redirect('/admin/login');
  let destination = '/admin';
  let errorPath = '/admin';
  let failure;
  try {
    if (kind === 'storefront') {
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
      run("INSERT INTO settings (key,value) VALUES ('storefront',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(settings));
    } else if (kind === 'categories') {
      destination = '/admin/categories';
      errorPath = destination + '/' + (id || 'new');
      const name = text(form, 'name', 100, true);
      const parentId = form.get('parent') ? integer(form, 'parent', 1, Number.MAX_SAFE_INTEGER) : null;
      if (id && parentId && categoryTrail(parentId).some(category => category.id === id)) throw new Error('A category cannot sit inside its own branch.');
      const values = [getSlug(form, name), name, parentId, imageFrom(form), text(form, 'description', 1000)];
      if (id) run('UPDATE categories SET slug=?,name=?,parent_id=?,image=?,description=? WHERE id=?', ...values, id);
      else run('INSERT INTO categories (slug,name,parent_id,image,description) VALUES (?,?,?,?,?)', ...values);
    } else if (kind === 'stores') {
      destination = '/admin/stores';
      errorPath = destination + '/' + (id || 'new');
      const name = text(form, 'name', 100, true);
      const values = [getSlug(form, name), name, integer(form, 'category', 1, Number.MAX_SAFE_INTEGER), text(form, 'description', 1000)];
      if (id) run('UPDATE stores SET slug=?,name=?,category_id=?,description=? WHERE id=?', ...values, id);
      else run('INSERT INTO stores (slug,name,category_id,description) VALUES (?,?,?,?)', ...values);
    } else if (kind === 'products') {
      destination = '/admin/products';
      errorPath = destination + '/' + (id || 'new');
      const name = text(form, 'name', 100, true);
      const values = [getSlug(form, name), name, integer(form, 'store', 1, Number.MAX_SAFE_INTEGER), imageFrom(form),
        text(form, 'description', 5000, true), text(form, 'highlights', 2500), isChecked(form, 'featured'), isChecked(form, 'active')];
      if (id) run('UPDATE products SET slug=?,name=?,store_id=?,image=?,description=?,highlights=?,featured=?,active=? WHERE id=?', ...values, id);
      else id = Number(run('INSERT INTO products (slug,name,store_id,image,description,highlights,featured,active) VALUES (?,?,?,?,?,?,?,?)', ...values).lastInsertRowid);
      destination += '/' + id;
    } else if (kind === 'variants') {
      destination = '/admin/products/' + parent;
      errorPath = destination + '/variants/' + (id || 'new');
      const price = pence(form, 'price', true);
      const compare = pence(form, 'compare_at');
      if (compare && compare <= price) throw new Error('Original price must be above the current price.');
      const values = [text(form, 'sku', 60, true).toUpperCase(), text(form, 'name', 100, true), price, compare,
        integer(form, 'stock', 0, 1000000), imageFrom(form), isChecked(form, 'active')];
      if (id) run('UPDATE variants SET sku=?,name=?,price=?,compare_at=?,stock=?,image=?,active=? WHERE id=? AND product_id=?', ...values, id, parent);
      else run('INSERT INTO variants (sku,name,price,compare_at,stock,image,active,product_id) VALUES (?,?,?,?,?,?,?,?)', ...values, parent);
    } else if (kind === 'support') {
      destination = errorPath = '/admin/support/' + id;
      const status = text(form, 'status', 30, true);
      if (!['Open', 'In review', 'Resolved'].includes(status)) throw new Error('Choose a support request status.');
      run('UPDATE support_requests SET status=? WHERE id=?', status, id);
    } else if (kind === 'orders') {
      destination = errorPath = '/admin/orders/' + id;
      updateOrder(id, text(form, 'status', 30, true));
    } else if (kind === 'remove-category' || kind === 'remove-store') {
      const table = kind === 'remove-category' ? 'categories' : 'stores';
      destination = '/admin/' + table;
      errorPath = destination + '/' + id;
      if (kind === 'remove-category' && (one('SELECT id FROM categories WHERE parent_id=?', id) || one('SELECT id FROM stores WHERE category_id=?', id))) {
        throw new Error('Move this category’s subcategories and stores before removing it.');
      }
      if (kind === 'remove-store' && one('SELECT id FROM products WHERE store_id=?', id)) {
        throw new Error('Move this store’s products before removing it.');
      }
      run(`DELETE FROM ${table} WHERE id=?`, id);
    }
  } catch (error) {
    if (error.message.includes('UNIQUE constraint')) failure = 'That URL slug or SKU is already in use.';
    else if (error.message.includes('FOREIGN KEY constraint')) failure = 'The associated record is missing or still in use.';
    else if (!error.code) failure = error.message;
    else { console.error('Admin database error:', error); failure = 'Could not save the change. Try again.'; }
  }
  if (failure) redirect(`${errorPath}?error=${encodeURIComponent(failure)}`);
  revalidatePath('/', 'layout');
  redirect(`${destination}?saved=1`);
}
