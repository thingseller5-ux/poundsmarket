import { notFound } from 'next/navigation';
import { StripeCancellation } from '@/components/stripe-checkout';

export const metadata = { title: 'Cancel checkout' };

export default async function CancelStripePage({ searchParams }) {
  const { id, request } = await searchParams;
  if (typeof id !== 'string' || !/^PM-[A-F0-9]{16}$/.test(id) ||
    typeof request !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request)) notFound();
  return <div className="wrap page-content"><StripeCancellation orderId={id} requestId={request}/></div>;
}
