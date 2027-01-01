'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ExternalLink, GitCompareArrows, Heart, Package, RotateCcw, ShoppingBag, Tag, Trash2, Truck, X } from 'lucide-react';
import { money, statuses } from '@/lib/format';

const ShopContext = createContext(null);
export const useShop = () => useContext(ShopContext);

export function ShopProvider({ children }) {
  const [cart, setCart] = useState([]);
  const [saved, setSaved] = useState([]);
  const [compared, setCompared] = useState([]);
  const [recent, setRecent] = useState([]);
  const [orderRefs, setOrderRefs] = useState([]);
  const [coupon, setCouponValue] = useState('');
  const currentCart = useRef([]);
  const currentSaved = useRef([]);
  const currentCompared = useRef([]);
  const currentRecent = useRef([]);
  const currentOrders = useRef([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    try {
      for (const [key, ref, setter] of [
        ['cart', currentCart, setCart], ['saved', currentSaved, setSaved],
        ['compare', currentCompared, setCompared], ['recent', currentRecent, setRecent],
        ['orders', currentOrders, setOrderRefs],
      ]) {
        const stored = JSON.parse(localStorage.getItem('pm-' + key));
        if (Array.isArray(stored)) {
          ref.current = stored;
          setter(stored);
        }
      }
      setCouponValue(localStorage.getItem('pm-coupon') || '');
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  function update(key, ref, setter, items) {
    ref.current = items;
    setter(items);
    try { localStorage.setItem('pm-' + key, JSON.stringify(items)); } catch {}
  }

  function setQuantity(id, quantity) {
    const count = Math.max(0, Math.min(99, quantity));
    const items = currentCart.current;
    update('cart', currentCart, setCart, count ? items.map(item => item.id === id ? { ...item, quantity: count } : item) : items.filter(item => item.id !== id));
  }
  function add(id, quantity, stock) {
    const items = currentCart.current;
    const current = items.find(item => item.id === id)?.quantity || 0;
    const count = Math.min(stock, current + quantity, 99);
    if (count <= current) {
      setNotice('Your basket already has the available quantity');
      return;
    }
    update('cart', currentCart, setCart, current ? items.map(item => item.id === id ? { ...item, quantity: count } : item) : [...items, { id, quantity: count }]);
    setNotice('Added to your basket');
  }
  function toggleSaved(slug) {
    const items = currentSaved.current;
    update('saved', currentSaved, setSaved, items.includes(slug) ? items.filter(item => item !== slug) : [...items, slug]);
  }
  function toggleCompare(slug) {
    const items = currentCompared.current;
    if (items.includes(slug)) update('compare', currentCompared, setCompared, items.filter(item => item !== slug));
    else if (items.length < 4) {
      update('compare', currentCompared, setCompared, [...items, slug]);
      setNotice('Added to comparison');
    } else setNotice('Remove an item to compare another product');
  }
  function recordView(slug) {
    const items = currentRecent.current;
    if (items[0] !== slug) update('recent', currentRecent, setRecent, [slug, ...items.filter(item => item !== slug)].slice(0, 12));
  }
  function rememberOrder(id) {
    const items = currentOrders.current;
    update('orders', currentOrders, setOrderRefs, [id, ...items.filter(item => item !== id)].slice(0, 12));
  }
  function setCoupon(value) {
    const code = value.trim().toUpperCase();
    setCouponValue(code);
    try { localStorage.setItem('pm-coupon', code); } catch {}
  }
  return <ShopContext.Provider value={{ cart, saved, compared, recent, orderRefs, ready, coupon, setCoupon, add, setQuantity, toggleSaved, toggleCompare, recordView, rememberOrder,
    clearRecent: () => update('recent', currentRecent, setRecent, []), clearCompare: () => update('compare', currentCompared, setCompared, []),
    clear: () => update('cart', currentCart, setCart, []) }}>
    {children}
    {notice && <div className="toast" role="status"><Check size={18}/>{notice}<button className="icon-button" aria-label="Dismiss" onClick={() => setNotice('')}><X size={16}/></button></div>}
  </ShopContext.Provider>;
}

export function SaveButton({ slug }) {
  const { saved, toggleSaved } = useShop();
  const active = saved.includes(slug);
  return <button type="button" className={`save-button ${active ? 'saved' : ''}`} aria-pressed={active} aria-label={active ? 'Remove from saved products' : 'Save product'} onClick={() => toggleSaved(slug)}>
    <Heart size={19} fill={active ? 'currentColor' : 'none'}/></button>;
}

export function QuickAdd({ product }) {
  const { add } = useShop();
  return <button className="quick-add" disabled={!product.stock} aria-label={`Add ${product.name} to basket`} onClick={() => add(product.variant_id, 1, product.stock)}><ShoppingBag size={17}/></button>;
}

export function CompareButton({ slug, compact = false }) {
  const { compared, toggleCompare } = useShop();
  const active = compared.includes(slug);
  return <button type="button" className={`compare-button ${compact ? 'compact' : ''}`} aria-pressed={active}
    aria-label={active ? 'Remove from comparison' : 'Add to comparison'} onClick={() => toggleCompare(slug)}>
    <GitCompareArrows size={17}/>{!compact && (active ? 'Added to compare' : 'Compare')}
  </button>;
}

export function ProductPurchase({ product, variants, photos }) {
  const { add, ready, recordView } = useShop();
  const [id, setId] = useState(variants.find(v => v.stock)?.id || variants[0]?.id);
  const [quantity, setQuantity] = useState(1);
  const option = variants.find(v => v.id === id) || variants[0];
  const [variantSelected, setVariantSelected] = useState(false);
  const [galleryImage, setGalleryImage] = useState(null);
  const legacy = [...new Set([option?.image, product.image, ...variants.map(variant => variant.image)].filter(Boolean))]
    .map(src => ({ src, alt: '' }));
  const pictures = photos.length ? [...photos, ...legacy.filter(photo => photo.src === option?.image)] : legacy;
  const variantImage = variantSelected && (photos.find(photo => photo.variant_id === option?.id)?.src || option?.image);
  const display = pictures.find(photo => photo.src === (galleryImage || variantImage)) || pictures[0];
  useEffect(() => { if (ready) recordView(product.slug); }, [ready, product.slug, recordView]);
  return <div className="product-detail">
    <div className="detail-gallery"><div className="detail-photo">
      {display ? <a href={display.src} target="_blank" rel="noreferrer" aria-label="Open full-size product image"><img src={display.src} alt={display.alt || product.name}/></a> : <Package size={72}/>}
      <SaveButton slug={product.slug}/></div>
      {pictures.length > 1 && <div className="gallery-thumbs">{pictures.map((picture, index) => <button key={picture.src} type="button" onClick={() => setGalleryImage(picture.src)} aria-label={`Show image ${index + 1}${picture.alt ? ': ' + picture.alt : ''}`} aria-pressed={display?.src === picture.src}><img src={picture.src} loading="lazy" alt=""/></button>)}</div>}
    </div>
    <div className="detail-info">
      <Link className="store-label" href={`/store/${product.store_slug}`}>Shop {product.store_name}</Link>
      <h1>{product.name}</h1>
      {product.reviews > 0 && <div className="rating"><span aria-hidden="true">★★★★★</span> {product.rating.toFixed(1)} <span className="muted">({product.reviews} demo ratings)</span></div>}
      <p>{product.description}</p>
      <div className="detail-price">{option && <><strong>{money(option.price)}</strong>{option.compare_at > option.price && <del>{money(option.compare_at)}</del>}</>}</div>
      {variants.length > 1 && <fieldset className="variant-pick"><legend>Option <strong>{option?.name}</strong></legend>
        <div>{variants.map(variant => <button key={variant.id} className={variant.id === id ? 'selected' : ''} type="button" aria-pressed={variant.id === id} onClick={() => { setId(variant.id); setVariantSelected(true); setQuantity(1); setGalleryImage(null); }}>{variant.name}{variant.stock === 0 ? ' · Sold out' : ''}</button>)}</div>
      </fieldset>}
      <div className={option?.stock ? 'in-stock' : 'out-stock'}>{option?.stock ? (option.stock <= 5 ? `Only ${option.stock} left` : 'In stock') : 'Currently unavailable'}</div>
      {option && <p className="variant-sku">SKU {option.sku}</p>}
      <div className="purchase-row">
        <label>Qty <select value={quantity} disabled={!option?.stock} onChange={event => setQuantity(Number(event.target.value))}>
          {Array.from({ length: Math.max(1, Math.min(99, option?.stock || 0)) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select></label>
        <button className="primary-button" disabled={!option?.stock} onClick={() => add(option.id, quantity, option.stock)}><ShoppingBag size={18}/> Add to basket</button>
        <CompareButton slug={product.slug}/>
      </div>
      <div className="detail-shipping"><Link href="/delivery"><Truck size={19}/> Delivery information</Link><Link href="/returns"><RotateCcw size={18}/> Returns and cancellations</Link></div>
    </div>
  </div>;
}

export function Empty({ title, description, icon = 'basket' }) {
  const Icon = icon === 'heart' ? Heart : ShoppingBag;
  return <div className="empty-box"><Icon size={38}/><h2>{title}</h2><p>{description}</p><Link className="primary-button" href="/search">Browse products <ArrowRight size={17}/></Link></div>;
}

export function Basket({ checkout = false, stripe = false }) {
  const { cart, saved, ready, coupon, setCoupon, setQuantity, toggleSaved, clear, rememberOrder } = useShop();
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const request = useRef(null);
  const body = JSON.stringify({ items: cart, coupon });
  const current = result?.body === body;
  const items = result?.items || [];
  const blocked = items.some(line => line.unavailable || line.quantity > line.stock);
  const subtotal = result?.subtotal || 0;
  const delivery = result?.shipping || 0;
  const promotion = result?.promotion;

  useEffect(() => {
    if (!ready || !cart.length) return;
    const controller = new AbortController();
    setFailed('');
    fetch('/api/basket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load your basket.');
        setResult({ body, ...data });
      })
      .catch(error => { if (error.name !== 'AbortError') setFailed(error.message); });
    return () => controller.abort();
  }, [ready, body, cart.length]);

  async function submit(event) {
    event.preventDefault();
    if (submitting || !current || failed || blocked || promotion?.error) return;
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const payload = JSON.stringify({ items: cart, customer: form, coupon });
    if (request.current?.payload !== payload) request.current = { payload, id: window.crypto.randomUUID() };
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cart, requestId: request.current.id, customer: form, coupon }),
      });
      const order = await response.json();
      if (!response.ok) {
        if (response.status === 409) request.current = null;
        throw new Error(order.error);
      }
      rememberOrder(order.id);
      if (order.url) {
        try { sessionStorage.setItem('pm-checkout-' + order.id, JSON.stringify(cart)); } catch {}
        window.location.assign(order.url);
        return;
      }
      setConfirmation(order);
      clear();
    } catch (error) {
      setMessage(error.message || 'Your order could not be placed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmation) return <div className="empty-box"><Check size={42}/><h1>{confirmation.paid ? 'Test payment confirmed' : 'Order placed'}</h1><p>Save your order number <strong>{confirmation.id}</strong>. Use it with your email to track your order.</p>
    <Link className="primary-button" href={`/orders?id=${encodeURIComponent(confirmation.id)}`}>Track order <ArrowRight size={17}/></Link></div>;
  if (!ready) return <p role="status">Loading your basket…</p>;
  if (!cart.length) return <Empty title="Your basket is empty" description="Find something you like and add it to your basket." />;
  if (!result && failed) return <div className="alert" role="alert">{failed} <button className="text-button" onClick={() => location.reload()}>Try again</button></div>;
  if (!result) return <p role="status">Updating your basket…</p>;
  return <div className="basket-layout">
    {checkout ? <form id="checkout-form" className="surface checkout-form" onSubmit={submit}>
      <h2>Contact and delivery</h2>
      <label>Full name<input required name="name" autoComplete="name" maxLength={100}/></label>
      <label>Email<input required name="email" type="email" autoComplete="email" maxLength={200}/></label>
      <label>Street address<input required name="address" autoComplete="street-address" maxLength={240}/></label>
      <div className="form-pair"><label>Town or city<input required name="city" autoComplete="address-level2" maxLength={100}/></label>
        <label>UK postcode<input required name="postcode" autoComplete="postal-code" maxLength={12}/></label></div>
      <p className="muted">{stripe ? 'You’ll enter test payment details on Stripe’s hosted checkout. No real payment is collected.' : 'Local test checkout. No payment is collected.'}</p>
      {message && <div className="alert" role="alert">{message}</div>}
    </form> : <div className="surface basket-items">{items.map(line => <div className="basket-item" key={line.id}>
      {line.image ? <img src={line.image} alt=""/> : <div className="line-placeholder"><Package size={26}/></div>}
      <div><h3>{line.unavailable ? 'Unavailable item' : <Link href={`/product/${line.slug}`}>{line.name}</Link>}</h3>
        {!line.unavailable && <><p>{line.variant}</p><strong>{money(line.price)}</strong>{line.quantity > line.stock && <p className="out-stock">{line.stock} available</p>}
          <button type="button" className="basket-save" onClick={() => { if (!saved.includes(line.slug)) toggleSaved(line.slug); setQuantity(line.id, 0); }}>Save for later</button></>}</div>
      <div className="line-actions">{!line.unavailable && line.stock > 0 && <select aria-label={`Quantity for ${line.name}`} value={line.quantity} onChange={event => setQuantity(line.id, Number(event.target.value))}>
        {line.quantity > line.stock && <option disabled value={line.quantity}>{line.quantity}</option>}
        {Array.from({ length: Math.min(99, line.stock) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>}
        <button type="button" className="icon-button" aria-label={`Remove ${line.name || 'item'}`} onClick={() => setQuantity(line.id, 0)}><Trash2 size={18}/></button></div>
    </div>)}</div>}
    <aside className="surface summary"><h2>Order summary</h2>
      <form key={coupon} className="basket-promo" onSubmit={event => {
        event.preventDefault();
        setMessage('');
        setCoupon(String(new FormData(event.currentTarget).get('code') || ''));
      }}>
        <label htmlFor="basket-promo-code"><Tag size={16}/> Promo code</label>
        <div><input id="basket-promo-code" name="code" autoComplete="off" placeholder="Enter code" maxLength={24} defaultValue={coupon}/>
          <button type="submit" className="secondary-button" disabled={!current && !failed || submitting}>Apply</button></div>
        {coupon && <button type="button" className="basket-save" disabled={submitting} onClick={() => { setMessage(''); setCoupon(''); }}>Remove code</button>}
        {current && promotion?.error && <p className="out-stock" role="alert">{promotion.error}</p>}
        {current && promotion?.code && !promotion.error && <p className="promo-applied" role="status"><Check size={15}/> {promotion.code} applied</p>}
      </form>
      <p className="basket-delivery-tip"><Truck size={17}/>{delivery ? `Add ${money(5000 - subtotal)} for free UK delivery` : 'Your basket qualifies for free UK delivery'}</p>
      <div><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
      {promotion?.discount > 0 && <div className="promo-discount"><span>Promo discount</span><strong>−{money(promotion.discount)}</strong></div>}
      <div><span>UK delivery</span><strong>{delivery ? money(delivery) : 'Free'}</strong></div>
      <div className="summary-total"><span>Total</span><strong>{money(subtotal + delivery - (promotion?.discount || 0))}</strong></div>
      {failed ? <p className="out-stock" role="alert">{failed} <button type="button" className="text-button" onClick={() => location.reload()}>Try again</button></p> :
        !current ? <p role="status" className="muted">Updating your totals…</p> :
        promotion?.error ? <p className="muted">Remove the code or meet its conditions to continue.</p> :
        blocked ? <p className="out-stock">Update your basket to continue. {checkout && <Link href="/cart">Edit basket</Link>}</p> :
        checkout ? <button form="checkout-form" className="primary-button" disabled={submitting}>{submitting ? 'Preparing checkout…' : stripe ? 'Continue to Stripe' : 'Place test order'} <ArrowRight size={17}/></button> :
          <Link className="primary-button" href="/checkout">Go to checkout <ArrowRight size={17}/></Link>}
    </aside>
  </div>;
}

export function OrderLookup({ initialId }) {
  const { orderRefs } = useShop();
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);
  const [reference, setReference] = useState(initialId);
  useEffect(() => { setReference(initialId); setState(null); }, [initialId]);
  async function lookup(event) {
    event.preventDefault();
    setState(null);
    setPending(true);
    try {
      const response = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      setState(await response.json());
    } catch { setState({ error: 'Unable to look up the order. Try again.' }); }
    finally { setPending(false); }
  }
  return <div className="basket-layout"><form className="surface checkout-form" onSubmit={lookup}>
    <h2>Find your order</h2><label>Order number<input name="id" value={reference} onChange={event => setReference(event.target.value)} placeholder="PM-…" maxLength={30} required/></label>
    <label>Checkout email<input type="email" name="email" maxLength={200} required/></label>
    <button className="primary-button" disabled={pending}>{pending ? 'Looking up…' : 'Track order'} <ArrowRight size={17}/></button>
    {state?.error && <div className="alert" role="alert">{state.error}</div>}
  </form><div>{state?.id && <section className="surface tracked-order" aria-live="polite"><small>{state.id}</small><h2>{state.status}</h2>
    <p>Payment status <strong>{state.payment_status}</strong></p>
    {statuses.includes(state.status) && state.status !== 'Cancelled' && <ol className="order-progress">{statuses.filter(status => status !== 'Cancelled').map((status, index) => <li key={status}
      className={index <= statuses.indexOf(state.status) ? 'reached' : ''} aria-current={status === state.status ? 'step' : undefined}>{status}</li>)}</ol>}
    {state.shipment && <div className="customer-shipment"><h3><Truck size={19}/> Shipment details</h3>
      <p>{[state.shipment.carrier, state.shipment.service].filter(Boolean).join(' · ') || 'Standard delivery'}</p>
      {state.shipment.shipped_at && <p>Dispatched {new Date(state.shipment.shipped_at.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { timeZone: 'Europe/London' })}</p>}
      {state.shipment.untracked ? <p>This shipment is untracked.</p> : <>
        <p>Tracking ID <strong className="mono">{state.shipment.tracking_number}</strong></p>
        {state.shipment.tracking_url && <a className="secondary-button" href={state.shipment.tracking_url} target="_blank" rel="noreferrer">Track with carrier <ExternalLink size={16}/></a>}
      </>}
    </div>}
    <ul>{state.items.map(line => <li key={line.id}>{line.quantity} × {line.product_name} · {line.variant_name}</li>)}</ul>
    {state.coupon_code && <p>Promo {state.coupon_code} saved {money(state.discount)}</p>}
    <strong>Total {money(state.subtotal + state.shipping - state.discount)}</strong>
  </section>}
  {orderRefs.length > 0 && <section className="surface order-history"><h2>Orders on this device</h2>
    {orderRefs.map(id => <button key={id} type="button" className="secondary-button" onClick={() => { setReference(id); setState(null); }}>{id}</button>)}
  </section>}</div></div>;
}
