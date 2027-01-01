import { adminSession } from '@/lib/admin-auth';
import { mediaId } from '@/lib/product-images';
import { one } from '@/lib/storage';

export async function GET(_request, { params }) {
  const { id } = await params;
  if (!mediaId.test(id)) return new Response(null, { status: 404 });
  const photo = await one(`SELECT i.contents,p.active FROM product_images i
    JOIN products p ON p.id=i.product_id WHERE i.id=?`, id);
  if (!photo || (!photo.active && !await adminSession())) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }
  return new Response(new Uint8Array(photo.contents), { headers: {
    'Content-Type': 'image/webp',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-cache',
  } });
}
