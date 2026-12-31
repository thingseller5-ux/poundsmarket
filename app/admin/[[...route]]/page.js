import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowDownRight, ArrowLeft, ArrowRight, Boxes, ChartNoAxesColumnIncreasing, ChevronRight, CircleAlert, ExternalLink, LayoutDashboard, LogOut, Mail, Monitor, Package, Plus, Search, ShoppingBag, Store, Tags } from 'lucide-react';
import { mutate, signIn, signOut } from '@/app/admin/actions';
import { adminSession, localAdminKey } from '@/lib/admin-auth';
import { all, categoryTrail, one, storefrontSettings } from '@/lib/db';
import { money, statuses } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Marketplace Admin' };

const nav = [
  ['Overview', '', LayoutDashboard], ['Categories', 'categories', Tags], ['Stores', 'stores', Store],
  ['Products', 'products', Package], ['Inventory', 'inventory', Boxes], ['Orders', 'orders', ShoppingBag], ['Support', 'support', Mail], ['Storefront', 'storefront', Monitor],
];
const singular = { categories: 'category', stores: 'store', products: 'product', variants: 'variant' };
const idOf = key => /^\d{1,12}$/.test(key || '') ? Number(key) : null;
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
        {nav.map(([name, url, Icon]) => <Link key={url} aria-current={current === url ? 'page' : undefined} href={url ? '/admin/' + url : '/admin'}><Icon size={18}/>{name}</Link>)}
      </nav></aside>
      <main id="admin-main" className="admin-main">{children}</main>
    </div>
  </div>;
}

function Login({ error }) {
  localAdminKey();
  return <main className="admin-login"><div className="login-panel">
    <Link href="/" className="brand"><span className="brand-icon">£</span><span>PoundsMarket</span></Link>
    <h1>Marketplace admin</h1>
    <p>Use your local admin key to sign in.</p>
    <form action={signIn}>
      <label>Admin key<input name="key" type="password" autoComplete="current-password" maxLength={500} required autoFocus/></label>
      {error && <p className="alert" role="alert">That admin key did not match.</p>}
      <button className="admin-primary">Sign in <ArrowRight size={16}/></button>
    </form>
    <small>For the default setup, read <code>data/admin-key.txt</code> in the project folder.</small>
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

function OrderStatus({ status }) {
  return <span className={`status ${status.toLowerCase()}`}>{status}</span>;
}

function OrdersTable({ rows }) {
  return <Table head={['Order', 'Customer', 'Status', 'Total', 'Date']} empty="Orders will appear after a local checkout."
    rows={rows.map(order => [<Link href={`/admin/orders/${order.id}`} className="admin-text-link">{order.id}</Link>,
      order.name, <OrderStatus status={order.status}/>, money(order.subtotal + order.shipping), date(order.created_at)])}/>;
}

function Dashboard() {
  const metrics = [
    ['Active products', one('SELECT COUNT(*) AS value FROM products WHERE active=1').value, Package, '/admin/products'],
    ['Stores', one('SELECT COUNT(*) AS value FROM stores').value, Store, '/admin/stores'],
    ['Orders', one('SELECT COUNT(*) AS value FROM orders').value, ShoppingBag, '/admin/orders'],
    ['Test order value', money(one("SELECT COALESCE(SUM(subtotal+shipping),0) AS value FROM orders WHERE status != 'Cancelled'").value), ChartNoAxesColumnIncreasing, '/admin/orders'],
  ];
  const vendors = all('SELECT p.name AS product, v.* FROM variants v JOIN products p ON p.id=v.product_id WHERE v.active=1 AND p.active=1 AND v.stock<=5 ORDER BY stock, v.id LIMIT 6');
  const orders = all('SELECT * FROM orders ORDER BY created_at DESC, rowid DESC LIMIT 6');
  return <>
    <Heading title="Marketplace overview" detail="Monitor your catalog, inventory and local orders." action={<Link className="admin-primary" href="/admin/products/new"><Plus size={17}/> Add product</Link>}/>
    <div className="admin-metrics">{metrics.map(([label, value, Icon, href]) => <Link href={href} className="admin-metric" key={label}><span><Icon size={20}/></span><div><small>{label}</small><strong>{typeof value === 'number' ? number(value) : value}</strong></div><ChevronRight size={16}/></Link>)}</div>
    <section className="admin-panel"><div className="admin-panel-title"><h2>Recent orders</h2><Link className="admin-text-link" href="/admin/orders">View all <ArrowRight size={15}/></Link></div><OrdersTable rows={orders}/></section>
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
    {current === 'orders' && <select name="status" aria-label="Order status" defaultValue={selected || ''}><option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}</select>}
    {current === 'inventory' && <label className="admin-check"><input name="stock" type="checkbox" value="low" defaultChecked={selected === 'low'}/> Low stock only</label>}
    <button className="admin-secondary">Apply</button>{(query || selected) && <Link className="admin-text-link" href={`/admin/${current}`}>Clear</Link>}
  </form>;
}

function Records({ current, input }) {
  const query = typeof input.q === 'string' ? input.q.trim().slice(0, 100) : '';
  const match = query.toLowerCase();
  const name = nav.find(([, path]) => current === path)[0];
  let details, head, rows, selected;
  if (current === 'categories') {
    details = 'Organise departments and their subcategories.';
    head = ['Name', 'Type', 'Parent', 'Stores', 'URL slug'];
    rows = all(`SELECT c.*, parent.name AS parent_name, (SELECT COUNT(*) FROM stores WHERE category_id=c.id) AS stores
      FROM categories c LEFT JOIN categories parent ON c.parent_id=parent.id WHERE instr(lower(c.name || ' ' || c.slug), ?) > 0 ORDER BY c.id`, match)
      .map(row => [editLink(current, row), row.parent_id ? 'Subcategory' : 'Department', row.parent_name || '—', row.stores, row.slug]);
  } else if (current === 'stores') {
    details = 'Manage the storefronts attached to each department.';
    head = ['Name', 'Category path', 'Products', 'URL slug'];
    rows = all(`SELECT s.*, (SELECT COUNT(*) FROM products WHERE store_id=s.id) AS products FROM stores s
      WHERE instr(lower(s.name || ' ' || s.slug), ?) > 0 ORDER BY s.name`, match)
      .map(row => [editLink(current, row), categoryTrail(row.category_id).map(c => c.name).join(' / '), row.products, row.slug]);
  } else if (current === 'products') {
    details = 'Manage listings, visibility, merchandising and variants.';
    head = ['Name', 'Store', 'Variants', 'Stock', 'Visibility'];
    rows = all(`SELECT p.*,s.name AS store_name, (SELECT COUNT(*) FROM variants WHERE product_id=p.id AND active=1) AS variants,
      (SELECT COALESCE(SUM(stock),0) FROM variants WHERE product_id=p.id AND active=1) AS stock
      FROM products p JOIN stores s ON s.id=p.store_id WHERE instr(lower(p.name || ' ' || s.name || ' ' || p.slug), ?) > 0 ORDER BY p.id DESC`, match)
      .map(row => [editLink(current, row), row.store_name, row.variants, row.stock,
        <span className={`status ${row.active && row.variants ? 'delivered' : ''}`}>{row.active ? (row.variants ? 'Visible' : 'Needs variant') : 'Hidden'}</span>]);
  } else if (current === 'inventory') {
    details = 'Track stock and open any variant to adjust quantities, pricing and availability.';
    selected = input.stock === 'low' ? 'low' : '';
    head = ['Product', 'Variant', 'SKU', 'Price', 'In stock', 'Visibility'];
    rows = all(`SELECT v.*, p.name AS product, p.active AS product_active FROM variants v JOIN products p ON p.id=v.product_id
      WHERE instr(lower(p.name || ' ' || v.name || ' ' || v.sku), ?) > 0 AND (?=0 OR v.stock<=5) ORDER BY v.stock, v.id`, match, Number(!!selected))
      .map(row => [row.product, <Link className="admin-text-link" href={`/admin/products/${row.product_id}/variants/${row.id}`}>{row.name}</Link>,
        row.sku, money(row.price), <span className={`status ${row.stock <= 5 ? 'low' : 'delivered'}`}>{row.stock}</span>,
        row.active && row.product_active ? 'Visible' : 'Hidden']);
  } else {
    details = 'Review test orders and manage their fulfilment status.';
    selected = statuses.includes(input.status) ? input.status : '';
    rows = all(`SELECT * FROM orders WHERE instr(lower(id || ' ' || name || ' ' || email), ?) > 0
      AND (?='' OR status=?) ORDER BY created_at DESC, rowid DESC`, match, selected, selected);
  }
  return <><Heading title={name} detail={details} action={singular[current] && <Link className="admin-primary" href={`/admin/${current}/new`}><Plus size={17}/> Add {singular[current]}</Link>}/>
    <section className="admin-panel">
      <SearchRecords current={current} query={query} selected={selected}/>
      {current === 'orders' ? <OrdersTable rows={rows}/> : <Table head={head} rows={rows}/>}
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

function Editor({ current, record, product }) {
  const type = singular[current];
  const isVariant = current === 'variants';
  const base = isVariant ? `/admin/products/${product.id}` : `/admin/${current}`;
  const action = mutate.bind(null, current, record?.id || null, product?.id || null);
  const categories = ['categories', 'stores'].includes(current) ? all('SELECT * FROM categories ORDER BY id') : [];
  const sellers = current === 'products' ? all('SELECT id,name FROM stores ORDER BY name') : [];
  const variants = current === 'products' && record ? all('SELECT * FROM variants WHERE product_id=? ORDER BY id', record.id) : [];
  const storefront = current === 'categories' ? 'category' : current.slice(0, -1);
  return <>
    <Heading title={record ? record.name : `Add ${type}`} detail={isVariant ? product.name : undefined} back={{ href: base, label: isVariant ? 'Back to product' : `Back to ${current}` }}
      action={record && !isVariant && <Link className="admin-secondary" href={`/${storefront}/${record.slug}`}><ExternalLink size={16}/> View storefront</Link>}/>
    <section className="admin-panel admin-edit-panel"><div className="admin-panel-title"><h2>{type[0].toUpperCase() + type.slice(1)} details</h2></div>
      <form className="admin-edit-form" action={action}>
        <TextInput name="name" label={isVariant ? 'Option name' : 'Name'} value={record?.name} required maxLength={100}/>
        {!isVariant && <TextInput name="slug" label="URL slug" value={record?.slug} maxLength={100} placeholder="Generated from name when blank"/>}
        {current === 'categories' && <label>Parent category<select name="parent" defaultValue={record?.parent_id || ''}><option value="">None · top-level department</option>{categories.filter(c => c.id !== record?.id).map(c =>
          <option key={c.id} value={c.id}>{categoryTrail(c.id).map(row => row.name).join(' / ')}</option>)}</select></label>}
        {current === 'stores' && <label>Category<select name="category" required defaultValue={record?.category_id || ''}><option value="" disabled>Select a category</option>{categories.map(c =>
          <option key={c.id} value={c.id}>{categoryTrail(c.id).map(row => row.name).join(' / ')}</option>)}</select></label>}
        {current === 'products' && <label>Store<select name="store" required defaultValue={record?.store_id || ''}><option value="" disabled>Select a store</option>{sellers.map(seller =>
          <option key={seller.id} value={seller.id}>{seller.name}</option>)}</select></label>}
        {current !== 'stores' && <TextInput name="image" label={isVariant ? 'Variant image' : 'Image'} value={record?.image} maxLength={600} placeholder="/market/headphones.webp or https://…"/>}
        {!isVariant && <TextArea name="description" label="Description" value={record?.description} maxLength={current === 'products' ? 5000 : 1000} required={current === 'products'}/>}
        {current === 'products' && <TextArea name="highlights" label="Highlights · one per line" value={record?.highlights} maxLength={2500} rows={4}/>}
        {isVariant && <><TextInput name="sku" label="SKU" value={record?.sku} maxLength={60} required/>
          <div className="form-pair"><TextInput name="price" label="Price (£)" value={priceInput(record?.price)} type="number" min="0" step="0.01" required/>
            <TextInput name="compare_at" label="Original price (£)" value={record?.compare_at ? priceInput(record.compare_at) : ''} type="number" min="0" step="0.01"/></div>
          <TextInput name="stock" label="Stock quantity" value={record?.stock ?? 0} type="number" required min="0" max="1000000" step="1"/></>}
        {(current === 'products' || isVariant) && <label className="admin-check"><input type="checkbox" name="active" defaultChecked={record ? !!record.active : true}/> Visible in storefront</label>}
        {current === 'products' && <label className="admin-check"><input type="checkbox" name="featured" defaultChecked={!!record?.featured}/> Prioritise in featured sorting</label>}
        {current === 'products' && !record && <p className="muted">Add at least one visible variant after saving to make this product available in the catalog.</p>}
        <div className="admin-editor-actions"><button className="admin-primary">Save {type}</button><Link className="admin-secondary" href={base}>Cancel</Link></div>
      </form>
    </section>
    {current === 'products' && record && <section className="admin-panel">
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

function OrderDetail({ order }) {
  const lines = all('SELECT * FROM order_items WHERE order_id=? ORDER BY id', order.id);
  const next = statuses.slice(statuses.indexOf(order.status) + 1, statuses.indexOf(order.status) + 2).filter(status => status !== 'Cancelled');
  if (['Placed', 'Processing'].includes(order.status)) next.push('Cancelled');
  return <>
    <Heading title={order.id} detail={`Placed on ${date(order.created_at)} · Local test order`} back={{ href: '/admin/orders', label: 'Back to orders' }}
      action={<OrderStatus status={order.status}/>}/>
    <section className="admin-panel"><div className="admin-panel-title"><h2>Order items</h2></div>
      <Table head={['Product', 'Option', 'SKU', 'Unit price', 'Quantity', 'Total']}
        rows={lines.map(line => [line.product_name, line.variant_name, line.sku, money(line.price), line.quantity, money(line.price * line.quantity)])}/>
      <div className="admin-table-footer">Delivery {money(order.shipping)} · Total {money(order.subtotal + order.shipping)}</div>
    </section>
    <div className="admin-order-grid">
      <section className="admin-panel"><div className="admin-panel-title"><h2>Delivery details</h2></div><div className="admin-address">
        <strong>{order.name}</strong><span>{order.email}</span><span>{order.address}</span><span>{order.city}, {order.postcode}</span>
      </div></section>
      {next.length > 0 && <section className="admin-panel"><div className="admin-panel-title"><h2>Update status</h2></div>
        <form className="admin-edit-form" action={mutate.bind(null, 'orders', order.id, null)}>
          <label>New status<select name="status" defaultValue="" required><option value="" disabled>Select a status</option>{next.map(status => <option key={status}>{status}</option>)}</select></label>
          <button className="admin-primary">Update order</button>
        </form></section>}
    </div>
  </>;
}

function SupportRequests({ request, query }) {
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
  const rows = all(`SELECT * FROM support_requests WHERE instr(lower(id || ' ' || name || ' ' || email || ' ' || topic || ' ' || order_ref), ?) > 0
    ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'In review' THEN 1 ELSE 2 END, created_at DESC, rowid DESC`, search.toLowerCase());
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

function StorefrontEditor() {
  const settings = storefrontSettings();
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
    else content = <Records current={current} input={input}/>;
  } else if (current === 'support' && route.length === 2) {
    const request = one('SELECT * FROM support_requests WHERE id=?', key);
    if (!request) notFound();
    content = <SupportRequests request={request}/>;
  }
  else if (current === 'orders' && route.length === 2) {
    const order = one('SELECT * FROM orders WHERE id=?', key);
    if (!order) notFound();
    content = <OrderDetail order={order}/>;
  } else if (current === 'products' && nested === 'variants' && route.length === 4 && idOf(key)) {
    const product = one('SELECT * FROM products WHERE id=?', idOf(key));
    const record = idOf(variant) && one('SELECT * FROM variants WHERE id=? AND product_id=?', idOf(variant), idOf(key));
    if (!product || (!record && variant !== 'new')) notFound();
    content = <Editor current="variants" record={record || null} product={product}/>;
  } else if (['categories', 'stores', 'products'].includes(current) && route.length === 2) {
    const record = idOf(key) && one(`SELECT * FROM ${current} WHERE id=?`, idOf(key));
    if (!record && key !== 'new') notFound();
    content = <Editor current={current} record={record || null}/>;
  } else notFound();
  return <Console current={current}>
    {typeof input.error === 'string' && <div className="alert" role="alert"><CircleAlert size={17}/>{input.error.slice(0, 300)}</div>}
    {input.saved === '1' && <div className="admin-notice" role="status">Changes saved.</div>}
    {content}
  </Console>;
}
