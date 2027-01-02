'use server';

import { revalidatePath } from 'next/cache';
import { adminSession } from '@/lib/admin-auth';
import { GalleryError, mediaId, mutateGallery, preparePhoto } from '@/lib/product-images';

export async function saveProductPhoto(productId, form) {
  if (!await adminSession()) return { error: 'Your admin session expired. Sign in and try again.' };
  if (!Number.isSafeInteger(productId) || productId <= 0) return { error: 'Choose a valid product.' };
  const kind = form.get('kind');
  const id = form.get('id');
  const alt = String(form.get('alt') || '').trim();
  const variantId = form.get('variant') ? Number(form.get('variant')) : null;
  try {
    if ((variantId !== null && (!Number.isSafeInteger(variantId) || variantId <= 0)) || alt.length > 160) {
      throw new GalleryError('Choose a valid variant and use 160 characters or fewer for alt text.');
    }
    if ((kind !== 'upload' || id !== null) && (typeof id !== 'string' || !mediaId.test(id))) throw new GalleryError('Choose a valid photo.');
    const contents = kind === 'upload' ? await preparePhoto(form.get('photo')) : undefined;
    const photos = await mutateGallery(productId, { kind, id, alt, variantId, contents });
    revalidatePath('/admin/products');
    revalidatePath('/admin/products/' + productId);
    return { photos };
  } catch (error) {
    if (error instanceof GalleryError) return { error: error.message };
    console.error('Product gallery update failed', error);
    return { error: 'The gallery could not be saved. Refresh and try again.' };
  }
}
