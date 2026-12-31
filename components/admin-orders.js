import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronRight, ClipboardList, Clock3, CreditCard, Download, ExternalLink, FileUp, MapPin, MessageSquare, Package, Search, Truck } from 'lucide-react';
import { mutate } from '@/app/admin/actions';
import { AdminSubmit, CopyValue, ShipmentFields } from '@/components/admin-interactions';
import { all, one } from '@/lib/db';
import { money, statuses } from '@/lib/format';

const stages = [['Placed', Package], ['Processing', ClipboardList], ['Shipped', Truck], ['Delivered', CheckCircle2]];
const filters = [
  ['all', 'All orders'], ['ready', 'To fulfil'], ['shipped', 'Shipped'], ['delivered', 'Delivered'],
  ['payment', 'Awaiting payment'], ['cancelled', 'Cancelled'],
];
const paymentOptions = ['Paid', 'Pending', 'Expired', 'Test order'];
const dateText = (value, time = false) => new Date(value.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London',
  ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
});
const searchValue = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';
const queueHref = input => {
  const params = new URLSearchParams(Object.entries(input).filter(([, value]) => value && value !== 'all'));
  return '/admin/orders' + (params.size ? '?' + params : '');
};

export function OrderStatus({ status }) {
  return <span className={`status ${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>;
}

export async function AdminOrderQueue({ input }) {
  const q = searchValue(input.q);
  const queue = filters.some(([value]) => value === input.queue) ? input.queue : 'all';
  const payment = paymentOptions.includes(input.payment) ? input.payment : '';
  const missing = input.shipment === 'missing' ? 'missing' : '';
  const sort = input.sort === 'oldest' ? 'oldest' : '';
  const page = /^[1-9][0-9]{0,4}$/.test(input.page || '') ? Number(input.page) : 1;
  const parameters = { q, queue, payment, shipment: missing, sort };
  const [counts, orders] = await Promise.all([
    one(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status IN ('Placed','Processing')) AS ready,
      COUNT(*) FILTER (WHERE status='Shipped') AS shipped, COUNT(*) FILTER (WHERE status='Delivered') AS delivered,
      COUNT(*) FILTER (WHERE status='Awaiting payment') AS payment, COUNT(*) FILTER (WHERE status='Cancelled') AS cancelled FROM orders`),
    all(`SELECT o.id,o.name,o.email,o.status,o.payment_status,o.subtotal,o.shipping,o.discount,o.created_at,s.carrier,s.tracking_number,s.untracked
      FROM orders o LEFT JOIN shipments s ON s.order_id=o.id
      WHERE instr(lower(o.id || ' ' || o.name || ' ' || o.email || ' ' || COALESCE(s.tracking_number,'') || ' ' || o.coupon_code),lower(?)) > 0
        AND (CASE ? WHEN 'ready' THEN o.status IN ('Placed','Processing') WHEN 'shipped' THEN o.status='Shipped'
          WHEN 'delivered' THEN o.status='Delivered' WHEN 'payment' THEN o.status='Awaiting payment'
          WHEN 'cancelled' THEN o.status='Cancelled' ELSE TRUE END)
        AND (?='' OR o.payment_status=?)
        AND (?='' OR (s.order_id IS NULL AND o.status IN ('Placed','Processing','Shipped','Delivered')))
      ORDER BY o.created_at ${sort ? 'ASC' : 'DESC'},o.id DESC LIMIT 26 OFFSET ?`, q, queue, payment, payment, missing, (page - 1) * 25),
  ]);
  return <>
    <header className="admin-page-heading"><h1>Orders</h1><p>Find orders, check payments, and manage fulfilment.</p></header>
    <section className="admin-panel orders-queue">
      <nav className="order-queue-tabs" aria-label="Order views">
        {filters.map(([value, label]) => <Link href={queueHref({ ...parameters, queue: value })} key={value} aria-current={queue === value ? 'page' : undefined}>
          {label} <span>{value === 'all' ? counts.total : counts[value]}</span>
        </Link>)}
      </nav>
      <form action="/admin/orders" className="admin-filter order-queue-filter">
        <input type="hidden" name="queue" value={queue}/>
        <label className="admin-search"><Search size={17}/><input name="q" type="search" defaultValue={q} placeholder="Order, customer or tracking ID" aria-label="Search orders"/></label>
        <select name="payment" aria-label="Payment status" defaultValue={payment}><option value="">Any payment</option>{paymentOptions.map(value => <option key={value}>{value}</option>)}</select>
        <select name="shipment" aria-label="Shipment details" defaultValue={missing}><option value="">Any shipment</option><option value="missing">Missing shipment details</option></select>
        <select name="sort" aria-label="Sort orders" defaultValue={sort}><option value="">Newest first</option><option value="oldest">Oldest first</option></select>
        <button className="admin-secondary">Apply filters</button>{(q || payment || missing || sort) && <Link className="admin-text-link" href={queueHref({ queue })}>Clear filters</Link>}
      </form>
      <div className="admin-table-frame" tabIndex={0} role="region" aria-label="Orders table">
        <table className="admin-table order-queue-table"><thead><tr>{['Order', 'Customer', 'Fulfilment', 'Payment', 'Shipment', 'Total', ''].map(column => <th scope="col" key={column}>{column || <span className="sr-only">Open order</span>}</th>)}</tr></thead>
          <tbody>{orders.slice(0, 25).map(order => <tr key={order.id}>
            <td><Link className="admin-text-link mono" href={`/admin/orders/${order.id}`}>{order.id}</Link><small>{dateText(order.created_at)}</small></td>
            <td><strong>{order.name}</strong><small>{order.email}</small></td>
            <td><OrderStatus status={order.status}/></td><td><OrderStatus status={order.payment_status}/></td>
            <td>{order.untracked ? 'Untracked' : order.carrier || '—'}{order.tracking_number && <small className="mono">{order.tracking_number}</small>}</td>
            <td><strong>{money(order.subtotal + order.shipping - order.discount)}</strong></td>
            <td><Link className="admin-row-open" href={`/admin/orders/${order.id}`} aria-label={`Open order ${order.id}`}><ChevronRight size={18}/></Link></td>
          </tr>)}{!orders.length && <tr><td colSpan={7} className="admin-table-empty">No orders match these filters.</td></tr>}</tbody>
        </table>
      </div>
      {(page > 1 || orders.length > 25) && <nav className="admin-table-footer order-pagination" aria-label="Order pages">
        {page > 1 && <Link className="admin-secondary" href={queueHref({ ...parameters, page: page - 1 })}>Previous</Link>}
        <span>Page {page}</span>{orders.length > 25 && <Link className="admin-secondary" href={queueHref({ ...parameters, page: page + 1 })}>Next</Link>}
      </nav>}
    </section>
  </>;
}

function FulfilmentProgress({ status }) {
  const active = stages.findIndex(([name]) => name === status);
  if (active === -1) return null;
  return <ol className="fulfilment-progress" aria-label="Fulfilment progress">
    {stages.map(([name, Icon], index) => <li key={name} className={index <= active ? 'reached' : ''} aria-current={index === active ? 'step' : undefined}>
      <span>{index < active ? <CheckCircle2 size={19}/> : <Icon size={19}/>}</span><strong>{name}</strong>
    </li>)}
  </ol>;
}

function OrderActions({ order, shipment }) {
  const processing = order.status === 'Processing';
  const actions = {
    Placed: ['Processing', 'Start processing', 'The order is ready to pick and pack.'],
    Processing: ['Shipped', 'Mark as shipped', 'Save shipment details before confirming dispatch.'],
    Shipped: ['Delivered', 'Mark as delivered', 'Confirm delivery when the parcel has reached the customer.'],
  };
  const action = actions[order.status];
  const done = order.status === 'Delivered';
  const cancelled = order.status === 'Cancelled';
  return <section className="admin-panel fulfilment-next">
    <div className="fulfilment-panel-icon">{done ? <CheckCircle2 size={20}/> : <Truck size={20}/>}</div>
    <h2>{done ? 'Delivery complete' : cancelled ? 'Order cancelled' : action ? 'Next fulfilment step' : 'Awaiting payment'}</h2>
    <p>{action?.[2] || (done ? 'Shipment details and internal notes can still be updated.' :
      cancelled ? 'The order has no remaining fulfilment actions.' : 'Fulfilment becomes available after Stripe confirms the payment.')}</p>
    {processing && !shipment ? <Link className="admin-primary" href="#shipment">Add shipment details <ArrowRight size={16}/></Link> : action &&
      <form action={mutate.bind(null, 'orders', order.id, null)}>
        <input type="hidden" name="status" value={action[0]}/><AdminSubmit>{action[1]} <ArrowRight size={16}/></AdminSubmit>
      </form>}
    {order.payment_method === 'local' && ['Placed', 'Processing'].includes(order.status) && <details className="order-cancel">
      <summary>Cancel this test order</summary>
      <form action={mutate.bind(null, 'orders', order.id, null)}>
        <input type="hidden" name="status" value="Cancelled"/><button className="danger-button">Confirm cancellation</button>
      </form>
    </details>}
  </section>;
}

function ShipmentPanel({ order, shipment }) {
  const editable = ['Placed', 'Processing', 'Shipped', 'Delivered'].includes(order.status);
  const label = shipment?.label_name;
  return <section id="shipment" className="admin-panel fulfilment-panel">
    <div className="fulfilment-panel-title"><h2><Truck size={20}/> Shipment details</h2>{shipment && <span className="status">{shipment.untracked ? 'Untracked' : 'Tracked'}</span>}</div>
    {shipment?.tracking_number && <div className="tracking-summary"><div><small>{shipment.carrier}</small><strong className="mono">{shipment.tracking_number}</strong></div>
      <CopyValue value={shipment.tracking_number} label="Copy tracking ID" iconOnly/>
      {shipment.tracking_url && <a className="admin-secondary" href={shipment.tracking_url} target="_blank" rel="noreferrer" aria-label="Open carrier tracking"><ExternalLink size={15}/></a>}
    </div>}
    {shipment?.shipped_at && <p className="shipment-date">Dispatched {dateText(shipment.shipped_at, true)}</p>}
    {label && <div className="admin-label-row"><span><FileUp size={16}/>{label}</span>
      <a className="admin-text-link" href={`/api/admin/orders/${order.id}/label`} download><Download size={16}/> Download</a>
    </div>}
    {editable && <form className="admin-edit-form shipment-form" action={mutate.bind(null, 'shipment', order.id, null)}>
      <input type="hidden" name="version" value={shipment?.version || 0}/>
      <ShipmentFields key={shipment?.version || 0} shipment={shipment ? { untracked: shipment.untracked, carrier: shipment.carrier,
        service: shipment.service, tracking_number: shipment.tracking_number, tracking_url: shipment.tracking_url } : null}/>
      <label>{label ? 'Replace shipping label' : 'Upload shipping label'} (optional)
        <input name="label" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" aria-describedby="shipping-label-note"/>
      </label>
      <p className="muted" id="shipping-label-note">PDF, PNG or JPEG up to 2 MB. Visible only in admin.</p>
      <div className="shipment-buttons">
        <AdminSubmit secondary={order.status === 'Processing'}>Save shipment</AdminSubmit>
        {order.status === 'Processing' && <AdminSubmit name="intent" value="ship">Save and mark shipped <ArrowRight size={16}/></AdminSubmit>}
      </div>
    </form>}
    {!editable && <p className="fulfilment-panel-empty">{order.status === 'Cancelled' ? 'Shipping is closed for this order.' : 'Shipment details can be added once payment is confirmed.'}</p>}
  </section>;
}

function OrderActivity({ order, events }) {
  const activity = events.some(event => event.kind === 'created') ? events :
    [...events, { id: 'original', kind: 'created', title: 'Order recorded', detail: '', created_at: order.created_at }];
  return <section className="admin-panel fulfilment-panel">
    <div className="fulfilment-panel-title"><h2><Clock3 size={20}/> Activity</h2></div>
    <ol className="fulfilment-activity">{activity.map(event => <li key={event.id}>
      <span className="activity-dot" data-kind={event.kind} aria-hidden="true"/>
      <div><div className="activity-heading"><strong>{event.title}</strong><time dateTime={event.created_at.replace(' ', 'T') + 'Z'}>{dateText(event.created_at, true)}</time></div>
        {event.detail && <p>{event.detail}</p>}</div>
    </li>)}</ol>
    <form className="admin-edit-form fulfilment-note" action={mutate.bind(null, 'order-note', order.id, null)}>
      <label><span><MessageSquare size={15}/> Add an internal note</span><textarea required name="note" maxLength={1500} rows={2} placeholder="Packing instructions, exceptions or follow-up…"/></label>
      <div><AdminSubmit secondary>Save note</AdminSubmit></div>
    </form>
  </section>;
}

export async function AdminOrderDetail({ order }) {
  const [lines, shipment, events] = await Promise.all([
    all('SELECT * FROM order_items WHERE order_id=? ORDER BY id', order.id),
    one('SELECT s.*,l.filename AS label_name FROM shipments s LEFT JOIN shipment_labels l ON l.order_id=s.order_id WHERE s.order_id=?', order.id),
    all('SELECT id,kind,title,detail,created_at FROM order_activity WHERE order_id=? ORDER BY id DESC LIMIT 100', order.id),
  ]);
  const address = [order.name, order.address, order.city, order.postcode].join('\n');
  const total = order.subtotal + order.shipping - order.discount;
  const units = lines.reduce((count, line) => count + line.quantity, 0);
  return <>
    <div className="admin-back"><Link href="/admin/orders"><ArrowLeft size={16}/> Back to orders</Link></div>
    <header className="admin-panel order-hero">
      <div className="order-hero-top"><div><div className="order-reference"><h1>{order.id}</h1><CopyValue value={order.id} label="Copy order reference" iconOnly/></div>
        <p>{dateText(order.created_at, true)} · {order.payment_method === 'stripe' ? 'Stripe test checkout' : 'Local test order'}</p></div>
        <div className="order-hero-status"><OrderStatus status={order.status}/><OrderStatus status={order.payment_status}/></div></div>
      <FulfilmentProgress status={order.status}/>
    </header>
    <div className="fulfilment-layout">
      <div className="fulfilment-column">
        <section className="admin-panel fulfilment-panel">
          <div className="fulfilment-panel-title"><h2><Package size={20}/> Order items</h2><span>{units} {units === 1 ? 'unit' : 'units'}</span></div>
          <div className="admin-table-frame" tabIndex={0} role="region" aria-label="Order items"><table className="admin-table fulfilment-items">
            <thead><tr>{['Product', 'Qty', 'Unit price', 'Total'].map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
            <tbody>{lines.map(line => <tr key={line.id}><td><strong>{line.product_name}</strong><small>{line.variant_name} · {line.sku}</small></td>
              <td>{line.quantity}</td><td>{money(line.price)}</td><td><strong>{money(line.price * line.quantity)}</strong></td></tr>)}</tbody>
          </table></div>
          <dl className="fulfilment-totals">
            <div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
            {order.coupon_code && <div><dt>Promo · {order.coupon_code}</dt><dd>−{money(order.discount)}</dd></div>}
            <div><dt>UK delivery</dt><dd>{order.shipping ? money(order.shipping) : 'Free'}</dd></div>
            <div className="fulfilment-grand-total"><dt>Order total</dt><dd>{money(total)}</dd></div>
          </dl>
        </section>
        <OrderActivity order={order} events={events}/>
      </div>
      <div className="fulfilment-column">
        <OrderActions order={order} shipment={shipment}/>
        <ShipmentPanel order={order} shipment={shipment}/>
        <section className="admin-panel fulfilment-panel">
          <div className="fulfilment-panel-title"><h2><MapPin size={20}/> Delivery address</h2><CopyValue value={address} label="Copy address" iconOnly/></div>
          <address className="delivery-address"><strong>{order.name}</strong><span>{order.address}</span><span>{order.city} {order.postcode}</span><a href={`mailto:${order.email}`}>{order.email}</a></address>
        </section>
        <section className="admin-panel fulfilment-panel">
          <div className="fulfilment-panel-title"><h2><CreditCard size={20}/> Payment</h2><OrderStatus status={order.payment_status}/></div>
          <div className="fulfilment-payment"><strong>{money(total)}</strong><span>{order.payment_method === 'stripe' ? 'Stripe sandbox' : 'Local checkout'}</span></div>
        </section>
      </div>
    </div>
  </>;
}
