import Link from 'next/link';
import { notFound } from 'next/navigation';
import { all, catalog, categoryPath, categoryTrail, one, productBySlug, storesInCategory, storePath } from '@/lib/db';
import { Breadcrumbs, CatalogBrowser, DepartmentCards, ProductGrid, SectionHeading, StoreCards, trailEntries } from '@/components/shop';
import { Basket, OrderLookup, ProductPurchase } from '@/components/shop-client';
import { ProductComparison, RecentProducts, SavedProducts } from '@/components/saved';
import { infoTitles, ShopInfoPage } from '@/components/shop-info';
import { stripeRequested } from '@/lib/payments';
import { productPhotos } from '@/lib/product-images';

const pageNames = { search: 'Browse products', deals: 'Today’s deals', new: 'New arrivals', saved: 'Saved products', cart: 'Your basket',
  checkout: 'Checkout', orders: 'Track an order', stores: 'Store directory', departments: 'Shop by department',
  compare: 'Compare products', recent: 'Recently viewed', ...infoTitles };
const scalar = value => typeof value === 'string' ? value : '';
const price = value => /^\d{1,7}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : null;
const pageSize = 24;

export async function generateMetadata({ params }) {
  const { route: [page, slug] } = await params;
  const tables = { category: 'categories', store: 'stores', product: 'products' };
  const table = Object.hasOwn(tables, page) ? tables[page] : null;
  return { title: table && slug ? (await one(`SELECT name FROM ${table} WHERE slug = ?`, slug))?.name : (Object.hasOwn(pageNames, page) ? pageNames[page] : 'Marketplace') };
}

export default async function ShopPage({ params, searchParams }) {
  const { route } = await params;
  const [page, slug] = route;
  if (route.length > 2 || (['category', 'store', 'product'].includes(page) ? route.length !== 2 : route.length !== 1)) notFound();
  if (Object.hasOwn(infoTitles, page)) return <ShopInfoPage page={page}/>;
  const input = await searchParams;
  const filters = Object.fromEntries(['q', 'department', 'seller', 'sort', 'min', 'max', 'stock', 'discount', 'rating', 'view'].map(key => [key, scalar(input[key]).trim().slice(0, 120)]));
  if (!['price', '-price', 'rating', 'newest', 'popular', 'discount'].includes(filters.sort)) filters.sort = page === 'new' ? 'newest' : '';
  for (const key of ['stock', 'discount']) if (filters[key] !== '1') filters[key] = '';
  for (const key of ['min', 'max']) if (price(filters[key]) === null) filters[key] = '';
  if (!['4', '4.5'].includes(filters.rating)) filters.rating = '';
  if (filters.view !== 'list') filters.view = '';
  const pageNumber = /^[1-9]\d{0,5}$/.test(scalar(input.page)) ? Number(input.page) : 1;
  const options = { query: filters.q, sort: filters.sort, min: price(filters.min), max: price(filters.max), stock: filters.stock === '1',
    rating: Number(filters.rating), deals: page === 'deals' || filters.discount === '1',
    limit: pageSize + 1, offset: (pageNumber - 1) * pageSize };
  const categories = await all('SELECT * FROM categories ORDER BY id');
  const departments = categories.filter(category => !category.parent_id);

  const categoryOptions = (parent) => categories.flatMap(category => {
    if (parent && category.id === parent.id) return [];
    const trail = categoryTrail(category.id, categories);
    if (parent && !trail.some(level => level.id === parent.id)) return [];
    return [{ ...category, label: trail.slice(parent ? trail.findIndex(level => level.id === parent.id) + 1 : 0).map(level => level.name).join(' › ') }];
  });

  if (page === 'product') {
    const product = await productBySlug(slug);
    if (!product) notFound();
    const trail = categoryTrail(product.category_id, categories);
    const [variants, recommendations, photos] = await Promise.all([
      all('SELECT * FROM variants WHERE product_id = ? AND active = 1 ORDER BY id', product.id),
      catalog({ category: trail[0]?.id, limit: 6 }),
      productPhotos(product.id, true),
    ]);
    const related = recommendations.filter(item => item.id !== product.id).slice(0, 5);
    return <div className="wrap page-content">
      <Breadcrumbs entries={[...trailEntries(trail), { name: product.store_name, href: `/store/${product.store_slug}` }, { name: product.name }]}/>
      <ProductPurchase key={product.id} product={product} variants={variants} photos={photos}/>
      <div className="product-facts">
        <section className="surface product-description"><h2>About this item</h2><p>{product.description}</p>
          {product.highlights && <ul>{product.highlights.split('\n').filter(Boolean).map((item, i) => <li key={i}>{item}</li>)}</ul>}</section>
        <section className="surface product-description">
          <h2>Product details</h2><dl>
            <div><dt>Store</dt><dd><Link href={`/store/${product.store_slug}`}>{product.store_name}</Link></dd></div>
            {trail.length > 0 && <div><dt>Department</dt><dd><Link href={categoryPath(trail.at(-1))}>{trail.at(-1).name}</Link></dd></div>}
            {variants.length > 0 && <div><dt>Options</dt><dd>{variants.map(variant => variant.name).join(', ')}</dd></div>}
            {product.reviews > 0 && <div><dt>Rating</dt><dd>{product.rating.toFixed(1)}/5 from {product.reviews} sample ratings</dd></div>}
          </dl>
        </section>
      </div>
      {related.length > 0 && <section><SectionHeading title="More to explore"/><ProductGrid products={related}/></section>}
      <RecentProducts compact exclude={slug}/>
    </div>;
  }

  if (page === 'category' || page === 'store') {
    const category = page === 'category' ? categories.find(item => item.slug === slug) : null;
    const store = page === 'store' ? await one('SELECT * FROM stores WHERE slug = ?', slug) : null;
    if (!category && !store) notFound();
    const record = category || store;
    const trail = trailEntries(categoryTrail(category?.id || store.category_id, categories));
    if (store) trail.push({ name: store.name });
    else trail[trail.length - 1].href = undefined;
    const children = category ? categories.filter(child => child.parent_id === category.id) : [];
    const descendants = category ? categoryOptions(category) : [];
    const selectedCategory = descendants.find(item => item.slug === filters.department);
    const stores = category ? await storesInCategory(category.id) : [];
    const allowedStores = selectedCategory ? await storesInCategory(selectedCategory.id) : stores;
    const selectedStore = allowedStores.find(item => item.slug === filters.seller);
    const pageFilters = { ...filters, department: selectedCategory?.slug || '', seller: selectedStore?.slug || '' };
    const products = await catalog({ ...options, category: selectedCategory?.id || category?.id, store: store?.id || selectedStore?.id });
    const pathname = category ? categoryPath(category) : storePath(store);
    return <div className="wrap page-content">
      <Breadcrumbs entries={trail}/>
      <header className="catalog-banner"><div><h1>{record.name}</h1>{record.description && <p>{record.description}</p>}</div>
        {category?.image && <img src={category.image} alt=""/>}</header>
      {children.length > 0 && <section><SectionHeading title="Subcategories"/><DepartmentCards categories={children}/></section>}
      {stores.length > 0 && <section><SectionHeading title="Shop by store"/><StoreCards stores={stores}/></section>}
      <section><SectionHeading title="Products"/>
        <CatalogBrowser products={products} pathname={pathname} filters={pageFilters} page={pageNumber} size={pageSize}
          categories={descendants} stores={allowedStores} mode={page}/></section>
    </div>;
  }

  if (!Object.hasOwn(pageNames, page)) notFound();
  const title = page === 'search' && filters.q ? `Results for “${filters.q}”` : pageNames[page];
  const browsing = ['search', 'deals', 'new'].includes(page);
  const department = categories.find(category => category.slug === filters.department);
  const stores = browsing || page === 'stores' ? await storesInCategory(department?.id) : [];
  const seller = stores.find(store => store.slug === filters.seller);
  const pageFilters = { ...filters, department: department?.slug || '', seller: seller?.slug || '' };
  const products = browsing ? await catalog({ ...options, category: department?.id, store: seller?.id }) : [];
  const storeMatches = stores.filter(store => `${store.name} ${store.category_name} ${store.description}`.toLowerCase().includes(filters.q.toLowerCase()));
  return <div className="wrap page-content">
    <Breadcrumbs entries={page === 'checkout' ? [{ name: 'Your basket', href: '/cart' }, { name: title }] : [{ name: title }]}/>
    <h1>{title}</h1>
    {browsing && <CatalogBrowser products={products} pathname={`/${page}`} filters={pageFilters} page={pageNumber} size={pageSize}
      categories={categoryOptions()} stores={stores} mode={page}/>}
    {page === 'departments' && <div className="department-directory">{departments.map(category => <section className="surface" key={category.id}>
      <SectionHeading title={category.name} caption={category.description} href={categoryPath(category)} link="Shop department"/>
      <div className="directory-links">{categories.filter(child => child.parent_id === category.id).map(child => <Link key={child.id} href={categoryPath(child)}>{child.name}</Link>)}</div>
    </section>)}</div>}
    {page === 'stores' && <>
      <form action="/stores" className="surface directory-search"><label>Find a store <input name="q" type="search" defaultValue={filters.q} placeholder="Store name or category"/></label>
        <label>Department <select name="department" defaultValue={department?.slug || ''}><option value="">All departments</option>
          {categoryOptions().map(item => <option value={item.slug} key={item.id}>{item.label}</option>)}</select></label><button className="primary-button">Find stores</button></form>
      <p className="result-count">{storeMatches.length} {storeMatches.length === 1 ? 'store' : 'stores'}</p>
      {storeMatches.length ? <StoreCards stores={storeMatches}/> : <p>No stores match this search. <Link className="section-link" href="/stores">Clear filters</Link></p>}
    </>}
    {page === 'saved' && <SavedProducts/>}
    {page === 'compare' && <ProductComparison/>}
    {page === 'recent' && <RecentProducts/>}
    {page === 'cart' && <Basket/>}
    {page === 'checkout' && <Basket checkout stripe={stripeRequested()}/>}
    {page === 'orders' && <OrderLookup initialId={scalar(input.id)}/>}
  </div>;
}
