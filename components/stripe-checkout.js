'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, CreditCard, RotateCcw } from 'lucide-react';
import { useShop } from '@/components/shop-client';

export function StripeReceipt({ orderId, paymentStatus }) {
  const { cart, ready, rememberOrder, setQuantity } = useShop();
  const handled = useRef(false);
  useEffect(() => {
    if (!ready || handled.current || !orderId || paymentStatus !== 'Paid') return;
    handled.current = true;
    rememberOrder(orderId);
    const key = 'pm-checkout-' + orderId;
    try {
      const purchased = JSON.parse(sessionStorage.getItem(key));
      if (Array.isArray(purchased)) {
        sessionStorage.removeItem(key);
        for (const { id, quantity } of purchased) {
          const current = cart.find(item => item.id === id);
          if (current && current.quantity >= quantity) setQuantity(id, current.quantity - quantity);
        }
      }
    } catch {}
  }, [ready, cart, orderId, paymentStatus, rememberOrder, setQuantity]);
  if (!orderId) return <div className="empty-box"><CreditCard size={38}/><h1>Checkout details unavailable</h1>
    <p>Use your order reference and checkout email to check your order.</p><Link className="primary-button" href="/orders">Track an order <ArrowRight size={17}/></Link></div>;
  const paid = paymentStatus === 'Paid';
  const expired = paymentStatus === 'Expired';
  const Icon = paid ? Check : CreditCard;
  return <div className="empty-box"><Icon size={38}/><h1>{paid ? 'Test payment confirmed' : expired ? 'Checkout expired' : 'Payment confirmation pending'}</h1>
    <p>Order reference <strong>{orderId}</strong>. {paid ? 'Your test order is placed.' : expired ? 'You can start a new checkout from your basket.' : 'Check your order for the latest status.'}</p>
    <Link className="primary-button" href={expired ? '/cart' : `/orders?id=${encodeURIComponent(orderId)}`}>{expired ? 'Back to basket' : 'Track order'} <ArrowRight size={17}/></Link></div>;
}

export function StripeCancellation({ orderId, requestId }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function cancel() {
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/checkout-cancel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: orderId, requestId }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      router.replace(body.paid ? `/orders?id=${encodeURIComponent(orderId)}` : '/cart');
    } catch (error) {
      setError(error.message);
      setPending(false);
    }
  }
  return <div className="empty-box"><RotateCcw size={38}/><h1>Back from Stripe Checkout</h1>
    <p>Close this payment session and release reserved stock. Your basket will still be on this device.</p>
    <button type="button" disabled={pending} className="primary-button" onClick={cancel}>{pending ? 'Cancelling…' : 'Cancel payment and return to basket'} <ArrowRight size={17}/></button>
    {error && <p className="alert" role="alert">{error}</p>}
  </div>;
}
