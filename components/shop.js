import Link from 'next/link';
import { ArrowRight, ChevronRight, List, Grid2X2, Package, SlidersHorizontal, Store, X } from 'lucide-react';
import { categoryPath, storePath } from '@/lib/db';
import { ProductCard } from '@/components/product-card';

export function Breadcrumbs({ entries = [] }) {
  return <nav className="breadcrumbs" aria-label="Breadcrumb">
    <Link href="/">Home</Link>{entries.map(({ name, href }, index) => <span key={index}><ChevronRight size={15}/>{href ? <Link href={href}>{name}</Link> : <span aria-current="page">{name}</span>}</span>)}
  </nav>;
}

export const trailEntries = (trail) => trail.map(category => ({ name: category.name, href: categoryPath(category) }));

export function DepartmentCards({ categories }) {
  return <div className="department-grid">{categories.map(category => <Link href={categoryPath(category)} className="category-card" key={category.id}>
    <div>{category.image ? <img src={category.image} alt=""/> : <Package size={40}/>}</div>
    <span>{category.name}<ArrowRight size={15}/></span>
  </Link>)}</div>;
}

export function StoreCards({ stores }) {
  return <div className="store-grid">{stores.map(store => <Link className="surface store-card" key={store.id} href={storePath(store)}>
    <div className="store-icon"><Store size={24}/></div><div><h3>{store.name}</h3><p>{store.description}</p>
      {store.category_name && <small>{store.category_name} · {store.product_count} {store.product_count === 1 ? 'product' : 'products'}</small>}</div><ArrowRight size={18}/>
  </Link>)}</div>;
}

export function ProductGrid({ products, list = false }) {
  if (!products.length) return <div className="empty-box"><Package size={36}/><h2>No products found</h2><p>Try adjusting your filters or browse another department.</p><Link href="/search" className="secondary-button">Browse all products</Link></div>;
  return <div className={`product-grid ${list ? 'product-list' : ''}`}>{products.map(product => <ProductCard key={product.id} product={product} list={list}/>)}</div>;
}

export function SectionHeading({ title, caption, href, link }) {
  return <div className="section-heading"><div><h2>{title}</h2>{caption && <p>{caption}</p>}</div>{href && <Link className="section-link" href={href}>{link}<ArrowRight size={16}/></Link>}</div>;
}

const sortOptions = [['', 'Featured'], ['newest', 'Newest arrivals'], ['popular', 'Most popular'], ['rating', 'Top rated'],
  ['price', 'Price: low to high'], ['-price', 'Price: high to low'], ['discount', 'Biggest savings']];

function catalogHref(pathname, filters, change = {}) {
  const query = new URLSearchParams(Object.entries({ ...filters, ...change }).filter(([, value]) => value));
  return pathname + (query.size ? '?' + query.toString() : '');
}

export function CatalogBrowser({ products, pathname, filters, page, size, categories = [], stores = [], mode }) {
  const catalogKey = new URLSearchParams(filters).toString();
  const labels = {
    department: categories.find(item => item.slug === filters.department)?.name,
    seller: stores.find(item => item.slug === filters.seller)?.name,
    min: filters.min && `From £${filters.min}`, max: filters.max && `Up to £${filters.max}`,
    rating: filters.rating && `${filters.rating}+ stars`, stock: filters.stock && 'In stock', discount: filters.discount && 'On sale',
  };
  const activeFilters = Object.entries(labels).filter(([, label]) => label);
  const clear = catalogHref(pathname, { q: filters.q, view: filters.view, sort: filters.sort });
  const allCategories = mode !== 'category';
  const listing = filters.view === 'list';
  return <div className="catalog-layout">
    <aside className="surface catalog-sidebar">
      <div className="facets-heading"><h2><SlidersHorizontal size={18}/> Filters</h2>{activeFilters.length > 0 && <Link href={clear}>Clear all</Link>}</div>
      <form method="get" action={pathname} id="catalog-filters" key={catalogKey}>
        {filters.q && <input type="hidden" name="q" value={filters.q}/>}
        {filters.view && <input type="hidden" name="view" value={filters.view}/>}
        {categories.length > 0 && <fieldset><legend>{allCategories ? 'Department' : 'Subcategory'}</legend>
          <select aria-label={allCategories ? 'Department' : 'Subcategory'} name="department" defaultValue={filters.department}>
            <option value="">{allCategories ? 'All departments' : 'All subcategories'}</option>
            {categories.map(category => <option key={category.id} value={category.slug}>{category.label || category.name}</option>)}
          </select></fieldset>}
        {stores.length > 0 && <fieldset><legend>Store</legend><select aria-label="Store" name="seller" defaultValue={filters.seller}>
          <option value="">All stores</option>{stores.map(store => <option key={store.id} value={store.slug}>{store.name}</option>)}
        </select></fieldset>}
        <fieldset><legend>Price</legend><div className="facet-prices">
          <label>Min (£)<input type="number" name="min" min="0" step="0.01" defaultValue={filters.min} placeholder="0"/></label>
          <label>Max (£)<input type="number" name="max" min="0" step="0.01" defaultValue={filters.max} placeholder="Any"/></label>
        </div><div className="price-shortcuts">{[['', '25', 'Under £25'], ['', '50', 'Under £50'], ['50', '100', '£50–£100']].map(([min, max, name]) =>
          <Link key={name} href={catalogHref(pathname, filters, { min, max })} aria-current={filters.min === min && filters.max === max ? 'true' : undefined}>{name}</Link>)}</div></fieldset>
        <fieldset><legend>Customer rating</legend>
          {[['', 'Any rating'], ['4', '4 stars & up'], ['4.5', '4.5 stars & up']].map(([value, label]) => <label className="facet-choice" key={label}>
            <input type="radio" name="rating" value={value} defaultChecked={filters.rating === value}/>{value && <span aria-hidden="true" className="rating-star">★</span>}{label}
          </label>)}
        </fieldset>
        <fieldset><legend>Availability & deals</legend>
          <label className="facet-choice"><input type="checkbox" name="stock" value="1" defaultChecked={filters.stock === '1'}/> In stock only</label>
          {mode !== 'deals' && <label className="facet-choice"><input type="checkbox" name="discount" value="1" defaultChecked={filters.discount === '1'}/> On sale</label>}
        </fieldset>
        <button className="primary-button">Apply filters</button>
      </form>
    </aside>
    <div className="catalog-content">
      <div className="catalog-toolbar surface">
        <label>Sort by <select name="sort" form="catalog-filters" key={catalogKey} defaultValue={filters.sort}>
          {sortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label><button className="secondary-button" form="catalog-filters" aria-label="Apply sorting and filters">Go</button>
        <div className="view-switch" aria-label="Product view">
          <Link aria-label="Grid view" aria-current={listing ? undefined : 'true'} href={catalogHref(pathname, filters, { view: '', page: page > 1 ? page : '' })}><Grid2X2 size={18}/></Link>
          <Link aria-label="List view" aria-current={listing ? 'true' : undefined} href={catalogHref(pathname, filters, { view: 'list', page: page > 1 ? page : '' })}><List size={19}/></Link>
        </div>
      </div>
      {activeFilters.length > 0 && <div aria-label="Active filters" className="active-filters">{activeFilters.map(([key, label]) => <Link key={key}
        aria-label={`Remove filter ${label}`} href={catalogHref(pathname, filters, { [key]: '' })}>{label} <X size={14}/></Link>)}</div>}
      <CatalogResults products={products} pathname={pathname} filters={filters} page={page} size={size} list={listing}/>
    </div>
  </div>;
}

function CatalogResults({ products, pathname, filters, page, size, list }) {
  const visible = products.slice(0, size);
  const hasNext = products.length > size;
  const target = number => catalogHref(pathname, filters, { page: number > 1 ? number : '' });
  const first = (page - 1) * size + 1;
  return <>
    <p className="result-count">{hasNext || page > 1 && visible.length ? `Showing ${first}–${first + visible.length - 1}` : `${visible.length} ${visible.length === 1 ? 'product' : 'products'}`}</p>
    <ProductGrid products={visible} list={list}/>
    {(page > 1 || hasNext) && <nav className="pagination" aria-label="Catalog pages">
      {page > 1 && <Link className="secondary-button" href={target(page - 1)}>Previous</Link>}
      <span aria-current="page">Page {page}</span>
      {hasNext && <Link className="secondary-button" href={target(page + 1)}>Next <ArrowRight size={15}/></Link>}
    </nav>}
  </>;
}
