import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { galleryLimit, imageBytesLimit } from './image-gallery.js';
import { all, forUpdate, one, run, transaction } from './storage.js';

export class GalleryError extends Error {}

export const mediaId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const coverImageSql = "(SELECT '/api/media/' || i.id FROM product_images i WHERE i.product_id=p.id ORDER BY i.position,i.id LIMIT 1)";
const photosSql = "SELECT id, variant_id, alt, '/api/media/' || id AS src FROM product_images";

export function productPhotos(productId, storefront = false) {
  return all(`${photosSql} WHERE product_id=? AND (?=0 OR variant_id IS NULL OR variant_id IN (
    SELECT id FROM variants WHERE product_id=? AND active=1
  ) OR id=(SELECT i.id FROM product_images i WHERE i.product_id=? ORDER BY i.position,i.id LIMIT 1))
  ORDER BY position,id`, productId, Number(storefront), productId, productId);
}

export async function preparePhoto(file) {
  if (!(file instanceof File) || !file.size || file.size > imageBytesLimit) {
    throw new GalleryError('Choose an image of 2 MB or less.');
  }
  try {
    const photo = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25_000_000 });
    const { format, pages } = await photo.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format) || pages > 1) throw new Error('Unsupported image');
    const contents = await photo.rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    if (contents.length > imageBytesLimit) throw new Error('Image exceeds the size limit');
    return contents;
  } catch {
    throw new GalleryError('Choose a valid JPEG, PNG or WebP photo up to 25 megapixels.');
  }
}

export function mutateGallery(productId, change) {
  return transaction(async () => {
    const product = await one('SELECT id FROM products WHERE id=?' + forUpdate(), productId);
    if (!product) throw new GalleryError('This product no longer exists.');
    const photos = await productPhotos(productId);
    if (change.variantId !== null && change.variantId !== undefined &&
      !await one('SELECT id FROM variants WHERE id=? AND product_id=?', change.variantId, productId)) {
      throw new GalleryError('Choose a variant from this product.');
    }
    if (change.kind === 'upload') {
      if (change.id && photos.some(photo => photo.id === change.id)) return photos;
      if (photos.length >= galleryLimit) throw new GalleryError(`This product already has ${galleryLimit} photos.`);
      await run(`INSERT INTO product_images (id,product_id,variant_id,position,alt,contents)
        SELECT ?,?,?,COALESCE(MAX(position)+1,0),'',? FROM product_images WHERE product_id=?`,
      change.id || randomUUID(), productId, change.variantId, change.contents, productId);
    } else {
      const index = photos.findIndex(photo => photo.id === change.id);
      if (index < 0) throw new GalleryError('This photo is no longer in the gallery. Refresh and try again.');
      if (change.kind === 'remove') {
        await run('DELETE FROM product_images WHERE id=?', change.id);
      } else if (change.kind === 'details') {
        await run('UPDATE product_images SET alt=?,variant_id=? WHERE id=?', change.alt, change.variantId, change.id);
      } else {
        const [photo] = photos.splice(index, 1);
        const destination = { cover: 0, earlier: Math.max(0, index - 1), later: Math.min(index + 1, photos.length) };
        if (!Object.hasOwn(destination, change.kind)) throw new GalleryError('Choose a valid photo action.');
        photos.splice(destination[change.kind], 0, photo);
        for (const [position, entry] of photos.entries()) {
          await run('UPDATE product_images SET position=? WHERE id=?', position, entry.id);
        }
      }
    }
    return productPhotos(productId);
  });
}
