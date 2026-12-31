import { StripeReceipt } from '@/components/stripe-checkout';
import { checkStripeSession } from '@/lib/payments';

export const metadata = { title: 'Payment result' };

export default async function StripeResult({ searchParams }) {
  const { session_id: sessionId } = await searchParams;
  const order = await checkStripeSession(sessionId);
  return <div className="wrap page-content"><StripeReceipt orderId={order?.id} paymentStatus={order?.payment_status}/></div>;
}
