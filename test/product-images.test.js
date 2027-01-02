import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { galleryLimit } from '../lib/image-gallery.js';

delete process.env.DATABASE_URL;
process.env.POUNDSMARKET_DATA_DIR = mkdtempSync(join(tmpdir(), 'pm-gallery-test-'));

const { mutateGallery, preparePhoto, productPhotos } = await import('../lib/product-images.js');
const { cartLines, catalog, one } = await import('../lib/db.js');

test('uploaded photos keep their order, cover, variant and fallback across the catalog', async () => {
  const [product] = await catalog({ query: 'automotive starter' });
  const other = await one('SELECT id FROM variants WHERE product_id<>? LIMIT 1', product.id);
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#a45025' } }).png().toBuffer();
  const contents = await preparePhoto(new File([png], 'front.png'));
  assert.equal((await sharp(contents).metadata()).format, 'webp');
  await assert.rejects(preparePhoto(new File(['<svg/>'], 'bad.png')), /valid JPEG/);
  await assert.rejects(mutateGallery(product.id, { kind: 'upload', variantId: other.id, contents }), /from this product/);

  const [front] = await mutateGallery(product.id, { kind: 'upload', variantId: null, contents });
  const upload = { kind: 'upload', id: '00000000-0000-4000-8000-000000000001', variantId: product.variant_id, contents };
  const [, back] = await mutateGallery(product.id, upload);
  assert.equal((await mutateGallery(product.id, upload)).length, 2);
  assert.equal((await cartLines([{ id: product.variant_id, quantity: 1 }]))[0].image, back.src);
  await mutateGallery(product.id, { kind: 'cover', id: back.id });
  assert.equal((await catalog({ slugs: [product.slug] }))[0].cover_image, back.src);
  await mutateGallery(product.id, { kind: 'details', id: front.id, variantId: null, alt: 'Front of the product' });
  await mutateGallery(product.id, { kind: 'earlier', id: front.id });
  assert.deepEqual((await productPhotos(product.id, true)).map(photo => photo.id), [front.id, back.id]);
  assert.equal((await productPhotos(product.id, true))[0].alt, 'Front of the product');
  for (let position = 2; position < galleryLimit; position++) {
    await mutateGallery(product.id, { kind: 'upload', variantId: null, contents });
  }
  await assert.rejects(mutateGallery(product.id, { kind: 'upload', variantId: null, contents }), /already has 12 photos/);
  for (const photo of await productPhotos(product.id)) {
    await mutateGallery(product.id, { kind: 'remove', id: photo.id });
  }
  assert.equal((await catalog({ slugs: [product.slug] }))[0].cover_image, null);
});
