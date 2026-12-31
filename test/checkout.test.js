import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

delete process.env.DATABASE_URL;
process.env.POUNDSMARKET_DATA_DIR = mkdtempSync(join(tmpdir(), 'pm-checkout-test-'));

const { addOrderNote, all, attachStripeSession, cartLines, catalog, one, OrderError, placeOrder, resolveStripeOrder, run, saveShipment, updateOrder } = await import('../lib/db.js');
const { quotePromotion } = await import('../lib/promotions.js');
const { stripeLineItems } = await import('../lib/payments.js');
const demoCustomer = { name: 'Example Customer', email: 'orders@example.test', address: '1 Example Road', city: 'London', postcode: 'SW1A 1AA' };
const fixture = (order, id) => ({
  id, client_reference_id: order.id, metadata: { order_id: order.id }, currency: 'gbp', amount_total: order.subtotal + order.shipping,
});

test('Stripe locks stock only when issuing a session and processes payment and expiry once', async () => {
  const [product] = await catalog({ query: 'automotive starter' });
  const items = [{ id: product.variant_id, quantity: 1 }];
  const stock = async () => (await cartLines(items))[0].stock;
  const before = await stock();
  const input = { requestId: randomUUID(), customer: demoCustomer, items, payment: 'stripe' };
  const order = await placeOrder(input);
  assert.equal(await stock(), before);
  assert.equal((await placeOrder(input)).id, order.id);
  await assert.rejects(placeOrder({ ...input, items: [{ ...items[0], quantity: 2 }] }), OrderError);

  const firstSession = 'cs_test_example_fixture_1';
  await Promise.all([attachStripeSession(order.id, firstSession), attachStripeSession(order.id, firstSession)]);
  assert.equal(await stock(), before - 1);
  const event = fixture(order, firstSession);
  assert.equal(await resolveStripeOrder({ ...event, amount_total: 0 }, { paid: true }), null);
  assert.equal(await resolveStripeOrder({ ...event, id: 'cs_test_wrong_session' }, { paid: true }), null);
  for (let index = 0; index < 2; index++) assert.equal((await resolveStripeOrder(event, { paid: true })).payment_status, 'Paid');
  assert.equal((await resolveStripeOrder(event, { expired: true })).payment_status, 'Paid');
  assert.equal(await stock(), before - 1);

  const another = await placeOrder({ ...input, requestId: randomUUID() });
  const secondSession = 'cs_test_example_fixture_2';
  await attachStripeSession(another.id, secondSession);
  assert.equal(await stock(), before - 2);
  for (let index = 0; index < 2; index++) {
    assert.equal((await resolveStripeOrder(fixture(another, secondSession), { expired: true })).payment_status, 'Expired');
  }
  assert.equal(await stock(), before - 1);
});

test('Shipment changes and private labels follow the fulfilment steps', async () => {
  const [product] = await catalog({ query: 'headphones' });
  const order = await placeOrder({ requestId: randomUUID(), customer: demoCustomer, items: [{ id: product.variant_id, quantity: 1 }] });
  await updateOrder(order.id, 'Processing');
  await assert.rejects(updateOrder(order.id, 'Shipped'), /Save a tracked or untracked shipment/);
  const label = { filename: 'parcel.pdf', mime: 'application/pdf', contents: Buffer.from('%PDF-1.4') };
  const shipment = { carrier: 'Royal Mail', service: 'Tracked 48', trackingNumber: 'TEST-101', trackingUrl: 'https://example.test/tracking',
    untracked: false, version: 0, label, shipNow: true };
  await saveShipment(order.id, shipment);
  await assert.rejects(saveShipment(order.id, { ...shipment, trackingNumber: 'STALE' }), /changed while you were editing/);
  await addOrderNote(order.id, 'Example note');
  await updateOrder(order.id, 'Delivered');
  const saved = await one('SELECT * FROM shipments WHERE order_id=?', order.id);
  assert.equal(saved.tracking_number, 'TEST-101');
  assert.ok(saved.shipped_at);
  assert.equal(Buffer.from((await one('SELECT contents FROM shipment_labels WHERE order_id=?', order.id)).contents).toString(), '%PDF-1.4');
  assert.equal((await one('SELECT status FROM orders WHERE id=?', order.id)).status, 'Delivered');
  assert.deepEqual((await all('SELECT kind FROM order_activity WHERE order_id=? ORDER BY id', order.id)).map(event => event.kind),
    ['created', 'status', 'shipment', 'label', 'status', 'note', 'status']);
});

test('Promotions respect minimum and expiry and preserve the exact Stripe amount', async () => {
  await run("INSERT INTO promotions (code,name,kind,amount,minimum) VALUES ('WELCOME10','Welcome','percent',10,4000)");
  await run("INSERT INTO promotions (code,name,kind,amount,ends_on) VALUES ('EXPIRED5','Expired','fixed',500,'2000-01-01')");
  assert.ok((await quotePromotion('welcome10', 3900)).error);
  assert.ok((await quotePromotion('EXPIRED5', 10000)).error);
  const [product] = await catalog({ query: 'automotive starter' });
  const order = await placeOrder({ requestId: randomUUID(), customer: demoCustomer, items: [{ id: product.variant_id, quantity: 2 }], coupon: 'welcome10', payment: 'stripe' });
  const lines = await all('SELECT product_name,variant_name,price,quantity FROM order_items WHERE order_id=?', order.id);
  assert.equal(order.coupon_code, 'WELCOME10');
  assert.equal(order.discount, Math.round(order.subtotal / 10));
  assert.equal(stripeLineItems(lines, order).reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0), order.subtotal + order.shipping - order.discount);
  const odd = stripeLineItems([{ product_name: 'Example', variant_name: 'Option', price: 199, quantity: 3 }],
    { subtotal: 597, shipping: 395, discount: 10 });
  assert.equal(odd.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0), 982);
});
