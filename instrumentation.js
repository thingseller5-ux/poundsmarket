export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.VERCEL || process.env.VERCEL_ENV || process.env.POUNDSMARKET_LOCAL_STRIPE_SYNC !== '1') return;
  const { reconcileStripeOrders, stripeRequested } = await import('./lib/payments.js');
  if (!stripeRequested()) return;
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await reconcileStripeOrders(); }
    catch (error) { console.error('Stripe reconciliation failed:', error.code || error.type || error.name); }
    finally { busy = false; }
  }, 20000);
  timer.unref();
}
