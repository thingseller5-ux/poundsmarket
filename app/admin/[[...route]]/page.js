import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowDownRight, ArrowLeft, ArrowRight, BadgePercent, Boxes, ChartNoAxesColumnIncreasing, ChevronRight, CircleAlert, ExternalLink, LayoutDashboard, LogOut, Mail, Monitor, Package, Plus, Search, ShoppingBag, Store, Tags } from 'lucide-react';
import { mutate, signIn, signOut } from '@/app/admin/actions';
import { AdminOrderDetail, AdminOrderQueue, OrderStatus } from '@/components/admin-orders';
import { AdminPromotionEditor, AdminPromotions } from '@/components/admin-promotions';
import { AdminProductGallery } from '@/components/admin-product-gallery';
import { AdminNewProductForm } from '@/components/admin-new-product-form';
import { adminLoginMode, adminSession } from '@/lib/admin-auth';
import { all, categoryTrail, one, storefrontSettings } from '@/lib/db';
import { money } from '@/lib/format';
import { coverImageSql, productPhotos } from '@/lib/product-images';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Marketplace Admin' };

const navGroups = [
  ['Workspace', [['Overview', '', LayoutDashboard]]],
  ['Operations', [['Orders', 'orders', ShoppingBag], ['Inventory', 'inventory', Boxes], ['Support', 'support', Mail]]],
  ['Merchandising', [['Products', 'products', Package], ['Categories', 'categories', Tags], ['Stores', 'stores', Store],
    ['Promotions', 'promotions', BadgePercent], ['Storefront', 'storefront', Monitor]]],
];
const nav = navGroups.flatMap(([, items]) => items);
const singular = { categories: 'category', stores: 'store', products: 'product', variants: 'variant' };
const idOf = key => /^\d{1,10}$/.test(key || '') && Number(key) <= 2147483647 ? Number(key) : null;
const number = value => (value || 0).toLocaleString('en-GB');
const priceInput = value => value == null ? '' : (value / 100).toFixed(2);
const date = value => new Date(value.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });

function Console({ current, children }) {
  return <div className="admin">
    <a className="skip-link" href="#admin-main">Skip to content</a>
    <header className="admin-header">
      <Link href="/admin" className="brand"><span className="brand-icon">£</span><span>PoundsMarket</span></Link>
      <span className="console-name">Marketplace Admin</span>
      <div className="admin-header-actions"><Link href="/"><ExternalLink size={16}/> <span>Storefront</span></Link>
        <form action={signOut}><button aria-label="Sign out"><LogOut size={16}/> <span>Sign out</span></button></form></div>
    </header>
    <div className="admin-layout">
      <aside className="admin-sidebar"><nav aria-label="Admin navigation">
        {navGroups.map(([group, items]) => <div className="admin-nav-group" key={group}><span className="admin-nav-label">{group}</span>
          {items.map(([name, url, Icon]) => <Link key={url} aria-current={current === url ? 'page' : undefined} href={url ? '/admin/' + url : '/admin'}><Icon size={18}/>{name}</Link>)}
        </div>)}
      </nav></aside>
      <main id="admin-main" className="admin-main">{children}</main>
    </div>
  </div>;
}

function Login({ error }) {
  const mode = adminLoginMode();
  return <main className="admin-login"><div className="login-panel">
    <Link href="/" className="brand"><span className="brand-icon">£</span><span>PoundsMarket</span></Link>
    <h1>Marketplace admin</h1>
    <p>{mode === 'password' ? 'Sign in with your admin email and password.' : mode === 'key' ? 'Use your local admin key to sign in.' : 'Admin access is awaiting configuration.'}</p>
    {mode !== 'unavailable' && <form action={signIn}>
      {mode === 'password' && <label>Email<input name="email" type="email" autoComplete="username" maxLength={200} required autoFocus/></label>}
      <label>{mode === 'password' ? 'Password' : 'Admin key'}<input name={mode === 'password' ? 'password' : 'key'} type="password"
        autoComplete="current-password" maxLength={500} required autoFocus={mode === 'key'}/></label>
      {error && <p className="alert" role="alert">The sign-in details did not match.</p>}
      <button className="admin-primary">Sign in <ArrowRight size={16}/></button>
    </form>}
    {mode === 'key' && <small>For the default setup, read <code>data/admin-key.txt</code> in the project folder.</small>}
    <Link className="admin-text-link" href="/"><ArrowLeft size={16}/> Back to storefront</Link>
  </div></main>;
}

function Heading({ title, detail, back, action }) {
  return <header className="admin-page-heading">
    {back && <div className="admin-back"><Link href={back.href}> <ArrowLeft size={15}/>{back.label}</Link></div>}
    <div><div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{action}</div>
  </header>;
}

function Table({ head, rows, empty = 'No records found.' }) {
  return <div className="admin-table-frame"><table className="admin-table">
    <thead><tr>{head.map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((row, index) => <tr key={index}>{row.map((content, cell) => <td key={cell}>{content}</td>)}</tr>) : <tr><td colSpan={head.length} className="admin-table-empty">{empty}</td></tr>}</tbody>
  </table></div>;
}

function OrdersTable({ rows }) {
  return <Table head={['Order', 'Customer', 'Status', 'Payment', 'Total', 'Date']} empty="Orders will appear after checkout."
    rows={rows.map(order => [<Link href={`/admin/orders/${order.id}`} className="admin-text-link">{order.id}</Link>,
      order.name, <OrderStatus status={order.status}/>, <OrderStatus status={order.payment_status}/>, money(order.subtotal + order.shipping - order.discount), date(order.created_at)])}/>;
}

async function Dashboard() {
  const [products, stores, orderCount, paid, vendors, orders] = await Promise.all([
    one('SELECT COUNT(*) AS value FROM products WHERE active=1'),
    one('SELECT COUNT(*) AS value FROM stores'),
    one('SELECT COUNT(*) AS value FROM orders'),
    one("SELECT COALESCE(SUM(subtotal+shipping-discount),0) AS value FROM orders WHERE payment_status='Paid'"),
    all('SELECT p.name AS product, v.* FROM variants v JOIN products p ON p.id=v.product_id WHERE v.active=1 AND p.active=1 AND v.stock<=5 ORDER BY stock, v.id LIMIT 6'),
    all('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 6'),
  ]);
  const metrics = [
    ['Active products', products.value, Package, '/admin/products'],
    ['Stores', stores.value, Store, '/admin/stores'],
    ['Orders', orderCount.value, ShoppingBag, '/admin/orders'],
    ['Paid order value', money(paid.value), ChartNoAxesColumnIncreasing, '/admin/orders'],
  ];
  return <>
    <Heading title="Marketplace overview" detail="Monitor your catalog, inventory and local orders." action={<Link className="admin-primary" href="/admin/products/new"><Plus size={17}/> Add product</Link>}/>
    <div className="admin-metrics">{metrics.map(([label, value, Icon, href]) => <Link href={href} className="admin-metric" key={label}><span><Icon size={20}/></span><div><small>{label}</small><strong>{typeof value === 'number' ? number(value) : value}</strong></div><ChevronRight size={16}/></Link>)}</div>
    <section className="admin-panel"><div className="admin-panel-title"><h2>Recent orders</h2><Link className="admin-text-link" href="/admin/orders?queue=ready">Open fulfilment queue <ArrowRight size={15}/></Link></div><OrdersTable rows={orders}/></section>
    <section className="admin-panel"><div className="admin-panel-title"><h2>Low stock</h2><Link className="admin-text-link" href="/admin/inventory">Open inventory <ArrowRight size={15}/></Link></div>
      <Table head={['Product', 'Variant', 'SKU', 'In stock']} empty="All active variants have more than five units in stock."
        rows={vendors.map(row => [<Link className="admin-text-link" href={`/admin/products/${row.product_id}`}>{row.product}</Link>,
          row.name, row.sku, <span className="status low"><ArrowDownRight size={14}/>{row.stock}</span>])}/>
    </section>
  </>;
}

function SearchRecords({ current, query, selected }) {
  return <form className="admin-filter" action={`/admin/${current}`}>
    <label className="admin-search"><Search size={17}/><input name="q" type="search" defaultValue={query} placeholder="Search records…" aria-label="Search records"/></label>
    {current === 'inventory' && <label className="admin-check"><input name="stock" type="checkbox" value="low" defaultChecked={selected === 'low'}/> Low stock only</label>}
    {current === 'products' && <label className="admin-check"><input name="photos" type="checkbox" value="missing" defaultChecked={selected === 'missing'}/> No uploaded photos</label>}
    <button className="admin-secondary">Apply</button>{(query || selected) && <Link className="admin-text-link" href={`/admin/${current}`}>Clear</Link>}
  </form>;
}

async function Records({ current, input }) {
  const query = typeof input.q === 'string' ? input.q.trim().slice(0, 100) : '';
  const match = query.toLowerCase();
  const name = nav.find(([, path]) => current === path)[0];
  let details, head, rows, selected;
  if (current === 'categories') {
    details = 'Organise departments and their subcategories.';
    head = ['Name', 'Type', 'Parent', 'Stores', 'URL slug'];
    rows = (await all(`SELECT c.*, parent.name AS parent_name, (SELECT COUNT(*) FROM stores WHERE category_id=c.id) AS stores
      FROM categories c LEFT JOIN categories parent ON c.parent_id=parent.id WHERE instr(lower(c.name || ' ' || c.slug), ?) > 0 ORDER BY c.id`, match))
      .map(row => [editLink(current, row), row.parent_id ? 'Subcategory' : 'Department', row.parent_name || '—', row.stores, row.slug]);
  } else if (current === 'stores') {
    details = 'Manage the storefronts attached to each department.';
    head = ['Name', 'Category path', 'Products', 'URL slug'];
    const [stores, categories] = await Promise.all([
      all(`SELECT s.*, (SELECT COUNT(*) FROM products WHERE store_id=s.id) AS products FROM stores s
        WHERE instr(lower(s.name || ' ' || s.slug), ?) > 0 ORDER BY s.name`, match),
      all('SELECT id,parent_id,name FROM categories'),
    ]);
    rows = stores.map(row => [editLink(current, row), categoryTrail(row.category_id, categories).map(c => c.name).join(' / '), row.products, row.slug]);
  } else if (current === 'products') {
    details = 'Manage listings, galleries, visibility and variants.';
    selected = input.photos === 'missing' ? 'missing' : '';
    head = ['Product', 'Store', 'Photos', 'Variants', 'Stock', 'Visibility'];
    rows = (await all(`SELECT p.*,s.name AS store_name, (SELECT COUNT(*) FROM variants WHERE product_id=p.id AND active=1) AS variants,
      ${coverImageSql} AS cover_image, (SELECT COUNT(*) FROM product_images WHERE product_id=p.id) AS photo_count,
      (SELECT COALESCE(SUM(stock),0) FROM variants WHERE product_id=p.id AND active=1) AS stock
      FROM products p JOIN stores s ON s.id=p.store_id WHERE instr(lower(p.name || ' ' || s.name || ' ' || p.slug), ?) > 0
      AND (?=0 OR NOT EXISTS (SELECT 1 FROM product_images WHERE product_id=p.id)) ORDER BY p.id DESC`, match, Number(!!selected)))
      .map(row => [<div className="admin-product-cell">{(row.cover_image || row.image) && <img src={row.cover_image || row.image} alt="" loading="lazy"/>}{editLink(current, row)}</div>,
        row.store_name, <Link className="admin-text-link" href={`/admin/products/${row.id}#product-images`}>{row.photo_count ? `${row.photo_count} ${row.photo_count === 1 ? 'photo' : 'photos'}` : 'Add photos'}</Link>, row.variants, row.stock,
        <span className={`status ${row.active && row.variants ? 'delivered' : ''}`}>{row.active ? (row.variants ? 'Visible' : 'Needs variant') : 'Hidden'}</span>]);
  } else if (current === 'inventory') {
    details = 'Track stock and open any variant to adjust quantities, pricing and availability.';
    selected = input.stock === 'low' ? 'low' : '';
    head = ['Product', 'Variant', 'SKU', 'Price', 'In stock', 'Visibility'];
    rows = (await all(`SELECT v.*, p.name AS product, p.active AS product_active FROM variants v JOIN products p ON p.id=v.product_id
      WHERE instr(lower(p.name || ' ' || v.name || ' ' || v.sku), ?) > 0 AND (?=0 OR v.stock<=5) ORDER BY v.stock, v.id`, match, Number(!!selected)))
      .map(row => [<Link className="admin-text-link" href={`/admin/products/${row.product_id}`}>{row.product}</Link>, <Link className="admin-text-link" href={`/admin/products/${row.product_id}/variants/${row.id}`}>{row.name}</Link>,
        row.sku, money(row.price), <span className={`status ${row.stock <= 5 ? 'low' : 'delivered'}`}>{row.stock}</span>,
        row.active && row.product_active ? 'Visible' : 'Hidden']);
  }
  return <><Heading title={name} detail={details} action={singular[current] && <Link className="admin-primary" href={`/admin/${current}/new`}><Plus size={17}/> Add {singular[current]}</Link>}/>
    <section className="admin-panel">
      <SearchRecords current={current} query={query} selected={selected}/>
      <Table head={head} rows={rows}/>
      <div className="admin-table-footer">{rows.length} {rows.length === 1 ? 'record' : 'records'}</div>
    </section></>;
}

const editLink = (scope, row) => <Link className="admin-text-link" href={`/admin/${scope}/${row.id}`}>{row.name}</Link>;

function TextInput({ label, name, value, required, maxLength, placeholder, type = 'text', ...props }) {
  return <label>{label}<input name={name} type={type} required={required} maxLength={maxLength} placeholder={placeholder} defaultValue={value ?? ''} {...props}/></label>;
}

function TextArea({ label, name, value, required, maxLength, rows = 4, placeholder }) {
  return <label>{label}<textarea rows={rows} name={name} required={required} maxLength={maxLength} defaultValue={value || ''} placeholder={placeholder}/></label>;
}

async function Editor({ current, record, product }) {
  const type = singular[current];
  const isVariant = current === 'variants';
  const base = isVariant ? `/admin/products/${product.id}` : `/admin/${current}`;
  const action = mutate.bind(null, current, record?.id || null, product?.id || null);
  const categories = ['categories', 'stores'].includes(current) ? await all('SELECT * FROM categories ORDER BY id') : [];
  const sellers = current === 'products' ? await all('SELECT id,name FROM stores ORDER BY name') : [];
  const variants = current === 'products' && record ? await all('SELECT * FROM variants WHERE product_id=? ORDER BY id', record.id) : [];
  const photos = current === 'products' && record ? await productPhotos(record.id) : [];
  const storefront = current === 'categories' ? 'category' : current.slice(0, -1);
  const isNewProduct = current === 'products' && !record;
  const fields = <>
        <TextInput name="name" label={isVariant ? 'Option name' : 'Name'} value={record?.name} required maxLength={100}/>
        {!isVariant && <TextInput name="slug" label="URL slug" value={record?.slug} maxLength={100} placeholder="Generated from name when blank"/>}
        {current === 'categories' && <label>Parent category<select name="parent" defaultValue={record?.parent_id || ''}><option value="">None · top-level department</option>{categories.filter(c => c.id !== record?.id).map(c =>
          <option key={c.id} value={c.id}>{categoryTrail(c.id, categories).map(row => row.name).join(' / ')}</option>)}</select></label>}
        {current === 'stores' && <label>Category<select name="category" required defaultValue={record?.category_id || ''}><option value="" disabled>Select a category</option>{categories.map(c =>
          <option key={c.id} value={c.id}>{categoryTrail(c.id, categories).map(row => row.name).join(' / ')}</option>)}</select></label>}
        {current === 'products' && <label>Store<select name="store" required defaultValue={record?.store_id || ''}><option value="" disabled>Select a store</option>{sellers.map(seller =>
          <option key={seller.id} value={seller.id}>{seller.name}</option>)}</select></label>}
        {current === 'categories' && <TextInput name="image" label="Image URL" value={record?.image} maxLength={600} placeholder="/market/headphones.webp or https://…"/>}
        {(current === 'products' || isVariant) && <details className="product-media-details">
          <summary>Fallback image URL</summary>
          <TextInput name="image" label="Image URL" value={record?.image} maxLength={600} placeholder="/market/headphones.webp or https://…"/>
        </details>}
        {isVariant && <Link href={`${base}#product-images`} className="admin-text-link">Assign photos from the product gallery</Link>}
        {!isVariant && <TextArea name="description" label="Description" value={record?.description} maxLength={current === 'products' ? 5000 : 1000} required={current === 'products'}/>}
        {current === 'products' && <TextArea name="highlights" label="Highlights · one per line" value={record?.highlights} maxLength={2500} rows={4}/>}
        {isVariant && <>{record && <input type="hidden" name="original_stock" value={record.stock}/>}
          <TextInput name="sku" label="SKU" value={record?.sku} maxLength={60} required/>
          <div className="form-pair"><TextInput name="price" label="Price (£)" value={priceInput(record?.price)} type="number" min="0" step="0.01" required/>
            <TextInput name="compare_at" label="Original price (£)" value={record?.compare_at ? priceInput(record.compare_at) : ''} type="number" min="0" step="0.01"/></div>
          <TextInput name="stock" label="Stock quantity" value={record?.stock ?? 0} type="number" required min="0" max="1000000" step="1"/></>}
        {(current === 'products' || isVariant) && <label className="admin-check"><input type="checkbox" name="active" defaultChecked={record ? !!record.active : true}/> Visible in storefront</label>}
        {current === 'products' && <label className="admin-check"><input type="checkbox" name="featured" defaultChecked={!!record?.featured}/> Prioritise in featured sorting</label>}
        {isNewProduct && <p className="muted">After saving, add a visible variant with a price to make this product available in the catalog.</p>}
  </>;
  return <>
    <Heading title={record ? record.name : `Add ${type}`} detail={isVariant ? product.name : undefined} back={{ href: base, label: isVariant ? 'Back to product' : `Back to ${current}` }}
      action={record && !isVariant && <Link className="admin-secondary" href={`/${storefront}/${record.slug}`}><ExternalLink size={16}/> View storefront</Link>}/>
    {current === 'products' && record && <nav className="product-editor-nav" aria-label="Product sections">
      <a href="#product-details">Details</a><a href="#product-images">Photos</a><a href="#product-variants">Variants</a>
      {(!record.active || !variants.some(variant => variant.active)) && <span className="status">{record.active ? 'Needs a visible variant' : 'Hidden'}</span>}
    </nav>}
    <section id={current === 'products' ? 'product-details' : undefined} className="admin-panel admin-edit-panel"><div className="admin-panel-title"><h2>{type[0].toUpperCase() + type.slice(1)} details</h2></div>
      {isNewProduct ? <AdminNewProductForm>{fields}</AdminNewProductForm> : <form className="admin-edit-form" action={action}>
        {fields}
        <div className="admin-editor-actions"><button className="admin-primary">Save {type}</button><Link className="admin-secondary" href={base}>Cancel</Link></div>
      </form>}
    </section>
    {current === 'products' && record && <AdminProductGallery key={record.id} productId={record.id} photos={photos} variants={variants} fallback={record.image}/>}
    {current === 'products' && record && <section id="product-variants" className="admin-panel">
      <div className="admin-panel-title"><h2>Variants</h2><Link className="admin-secondary" href={`${base}/${record.id}/variants/new`}><Plus size={16}/> Add variant</Link></div>
      <Table head={['Option', 'SKU', 'Price', 'Stock', 'Visibility']} empty="Add a variant to set price and stock."
        rows={variants.map(variant => [<Link className="admin-text-link" href={`${base}/${record.id}/variants/${variant.id}`}>{variant.name}</Link>, variant.sku,
          money(variant.price), variant.stock, variant.active ? 'Visible' : 'Hidden'])}/>
    </section>}
    {record && ['categories', 'stores'].includes(current) && <form className="admin-remove" action={mutate.bind(null, 'remove-' + type, record.id, null)}>
      <button className="danger-button">Remove {type}</button>
    </form>}
  </>;
}

async function SupportRequests({ request, query }) {
  const search = typeof query === 'string' ? query.trim().slice(0, 100) : '';
  if (request) {
    return <>
      <Heading title={request.id} detail={request.topic} back={{ href: '/admin/support', label: 'Back to support requests' }}/>
      <section className="admin-panel admin-edit-panel"><div className="admin-panel-title"><h2>Customer message</h2><span className="status">{request.status}</span></div>
        <div className="admin-address"><strong>{request.name}</strong><span>{request.email}</span><span>{date(request.created_at)}</span>
          {request.order_ref && <Link href={`/admin/orders/${request.order_ref}`} className="admin-text-link">{request.order_ref}</Link>}
          <p className="support-message">{request.message}</p></div>
        <form className="admin-edit-form" action={mutate.bind(null, 'support', request.id, null)}>
          <label>Status<select name="status" defaultValue={request.status}>
            {['Open', 'In review', 'Resolved'].map(status => <option key={status}>{status}</option>)}
          </select></label>
          <div><button className="admin-primary">Update request</button></div>
        </form></section>
    </>;
  }
  const rows = await all(`SELECT * FROM support_requests WHERE instr(lower(id || ' ' || name || ' ' || email || ' ' || topic || ' ' || order_ref), ?) > 0
    ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'In review' THEN 1 ELSE 2 END, created_at DESC, id DESC`, search.toLowerCase());
  return <>
    <Heading title="Support requests" detail="Read and track requests submitted through the marketplace contact page."/>
    <section className="admin-panel"><SearchRecords current="support" query={search}/>
      <Table head={['Reference', 'Topic', 'Customer', 'Status', 'Received']} empty="No support requests here yet."
        rows={rows.map(row => [<Link href={`/admin/support/${row.id}`} className="admin-text-link">{row.id}</Link>, row.topic, row.name,
          <span className={`status ${row.status === 'Resolved' ? 'delivered' : row.status === 'In review' ? 'processing' : 'placed'}`}>{row.status}</span>,
          date(row.created_at)])}/><div className="admin-table-footer">{rows.length} {rows.length === 1 ? 'request' : 'requests'}</div>
    </section>
  </>;
}

async function StorefrontEditor() {
  const settings = await storefrontSettings();
  return <>
    <Heading title="Storefront" detail="Edit the homepage banner and its shopping links."
      action={<Link href="/" className="admin-secondary"><ExternalLink size={16}/> View storefront</Link>}/>
    <section className="admin-panel admin-edit-panel"><div className="admin-panel-title"><h2>Homepage banner</h2></div>
      <form className="admin-edit-form" action={mutate.bind(null, 'storefront', null, null)}>
        <TextInput name="eyebrow" label="Banner label" value={settings.eyebrow} maxLength={36}/>
        <TextArea name="headline" label="Headline" value={settings.headline} maxLength={75} rows={2} required/>
        <TextArea name="description" label="Description" value={settings.description} maxLength={220} rows={3}/>
        <TextInput name="image" label="Banner image" value={settings.image} maxLength={600}/>
        <div className="form-pair"><TextInput name="primary_label" label="Primary button label" value={settings.primary_label} maxLength={40} required/>
          <TextInput name="primary_link" label="Primary button path" value={settings.primary_link} maxLength={220} required/></div>
        <div className="form-pair"><TextInput name="secondary_label" label="Secondary link label" value={settings.secondary_label} maxLength={40}/>
          <TextInput name="secondary_link" label="Secondary link path" value={settings.secondary_link} maxLength={220} placeholder="First department when blank"/></div>
        <div className="admin-editor-actions"><button className="admin-primary">Save banner</button></div>
      </form>
    </section>
  </>;
}

export default async function AdminPage({ params, searchParams }) {
  const { route = [] } = await params;
  const input = await searchParams;
  const [current = '', key, nested, variant] = route;
  const authenticated = await adminSession();
  if (current === 'login' && route.length === 1) return authenticated ? redirect('/admin') : <Login error={input.error === '1'}/>;
  if (!authenticated) redirect('/admin/login');
  if (!nav.some(([, url]) => url === current)) notFound();
  let content;
  if (!current) content = <Dashboard/>;
  else if (!key) {
    if (current === 'storefront') content = <StorefrontEditor/>;
    else if (current === 'support') content = <SupportRequests query={input.q}/>;
    else if (current === 'orders') content = <AdminOrderQueue input={input}/>;
    else if (current === 'promotions') content = <AdminPromotions/>;
    else content = <Records current={current} input={input}/>;
  } else if (current === 'support' && route.length === 2) {
    const request = await one('SELECT * FROM support_requests WHERE id=?', key);
    if (!request) notFound();
    content = <SupportRequests request={request}/>;
  }
  else if (current === 'orders' && route.length === 2) {
    const order = await one('SELECT * FROM orders WHERE id=?', key);
    if (!order) notFound();
    content = <AdminOrderDetail order={order}/>;
  } else if (current === 'promotions' && route.length === 2) {
    const promotion = idOf(key) && await one('SELECT * FROM promotions WHERE id=?', idOf(key));
    if (!promotion && key !== 'new') notFound();
    content = <AdminPromotionEditor promotion={promotion || null}/>;
  } else if (current === 'products' && nested === 'variants' && route.length === 4 && idOf(key)) {
    const product = await one('SELECT * FROM products WHERE id=?', idOf(key));
    const record = idOf(variant) && await one('SELECT * FROM variants WHERE id=? AND product_id=?', idOf(variant), idOf(key));
    if (!product || (!record && variant !== 'new')) notFound();
    content = <Editor current="variants" record={record || null} product={product}/>;
  } else if (['categories', 'stores', 'products'].includes(current) && route.length === 2) {
    const record = idOf(key) && await one(`SELECT * FROM ${current} WHERE id=?`, idOf(key));
    if (!record && key !== 'new') notFound();
    content = <Editor current={current} record={record || null}/>;
  } else notFound();
  return <Console current={current}>
    {typeof input.error === 'string' && <div className="alert" role="alert"><CircleAlert size={17}/>{input.error.slice(0, 300)}</div>}
    {input.saved === '1' && <div className="admin-notice" role="status">Changes saved.</div>}
    {content}
  </Console>;
}
