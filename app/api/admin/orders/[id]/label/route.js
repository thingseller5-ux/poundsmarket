import { adminSession } from '@/lib/admin-auth';
import { one } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(_request, { params }) {
  if (!(await adminSession())) return new Response(null, { status: 401 });
  const { id } = await params;
  const label = await one('SELECT filename,mime,contents FROM shipment_labels WHERE order_id=?', id);
  if (!label) return new Response(null, { status: 404 });
  return new Response(label.contents, { headers: {
    'Content-Type': label.mime,
    'Content-Disposition': `attachment; filename="${label.filename.replace(/[^a-zA-Z0-9._ -]/g, '_')}"`,
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
  } });
}
