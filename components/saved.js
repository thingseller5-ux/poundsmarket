'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Package, X } from 'lucide-react';
import { Empty, QuickAdd, useShop } from '@/components/shop-client';
import { ProductCard } from '@/components/product-card';
import { money } from '@/lib/format';

function useProductSelection(slugs, ready) {
  const key = slugs.join('|');
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!ready || !key) return;
    const controller = new AbortController();
    const requested = key.split('|');
    const groups = Array.from({ length: Math.ceil(requested.length / 100) }, (_, index) => requested.slice(index * 100, index * 100 + 100));
    Promise.all(groups.map(async slugs => {
      const response = await fetch('/api/saved', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs }), signal: controller.signal });
      if (!response.ok) throw new Error('Could not load products.');
      return (await response.json()).products;
    })).then(groups => {
      const products = new Map(groups.flat().map(product => [product.slug, product]));
      setState({ key, products: requested.map(slug => products.get(slug) || { slug, unavailable: true }) });
    }).catch(error => { if (error.name !== 'AbortError') setState({ key, failed: true }); });
    return () => controller.abort();
  }, [key, ready]);
  if (ready && !key) return { products: [] };
  return state?.key === key ? state : null;
}

export function SavedProducts() {
  const { saved, ready, toggleSaved } = useShop();
  const state = useProductSelection(saved, ready);
  if (!ready) return <p role="status">Loading saved products…</p>;
  if (!saved.length) return <Empty title="No saved items yet" description="Use the heart on a product to save it for later." icon="heart"/>;
  if (!state) return <p role="status">Loading saved products…</p>;
  if (state.failed) return <p className="alert" role="alert">Could not load saved products. Refresh the page to try again.</p>;
  return <div className="product-grid">{state.products.map(product => product.unavailable ?
    <article className="surface unavailable-card" key={product.slug}><Package size={28}/><strong>Product unavailable</strong>
      <button className="secondary-button" onClick={() => toggleSaved(product.slug)}>Remove</button></article> :
    <ProductCard key={product.slug} product={product}/>)}</div>;
}

export function RecentProducts({ compact = false, exclude }) {
  const { recent, ready, clearRecent } = useShop();
  const slugs = recent.filter(slug => slug !== exclude).slice(0, compact ? 5 : 12);
  const state = useProductSelection(slugs, ready);
  const products = (state?.products || []).filter(product => !product.unavailable);
  if (compact && !products.length) return null;
  if (!state) return <p role="status">Loading recently viewed products…</p>;
  if (state.failed) return <p className="alert" role="alert">Could not load recently viewed products.</p>;
  if (!products.length) return <Empty title="You haven’t viewed any available products yet" description="Products you open will appear here on this device."/>;
  return <section className="recent-section">
    <div className="section-heading">{compact ? <h2>Recently viewed</h2> : <span>{products.length} recently viewed</span>}
      {compact ? <Link className="section-link" href="/recent">View history <ArrowRight size={16}/></Link> :
        <button className="secondary-button" onClick={clearRecent}>Clear history</button>}
    </div>
    <div className="product-grid">{products.map(product => <ProductCard key={product.id} product={product}/>)}</div>
  </section>;
}

export function ProductComparison() {
  const { compared, ready, toggleCompare, clearCompare } = useShop();
  const state = useProductSelection(compared, ready);
  if (!state) return <p role="status">Loading comparison…</p>;
  if (state.failed) return <p className="alert" role="alert">Could not load your product comparison.</p>;
  if (!compared.length) return <Empty title="Choose products to compare" description="Use the compare button on any product card or product page to compare up to four items."/>;
  const rows = [
    ['Price', product => <strong>{money(product.price)}</strong>],
    ['Store', product => <Link href={`/store/${product.store_slug}`}>{product.store_name}</Link>],
    ['Rating', product => product.reviews ? `${product.rating.toFixed(1)}/5 · ${product.reviews} sample ratings` : 'No ratings'],
    ['Availability', product => product.stock ? 'In stock' : 'Out of stock'],
    ['Shown option', product => product.variant_name],
    ['Highlights', product => product.highlights ? <ul>{product.highlights.split('\n').slice(0, 6).map((line, index) => <li key={index}>{line}</li>)}</ul> : '—'],
    ['Basket', product => <QuickAdd product={product}/>],
  ];
  return <>
    <div className="section-heading"><span>{compared.length} of 4 products selected</span><div className="inline-actions">
      <Link className="secondary-button" href="/search">Keep browsing</Link><button className="secondary-button" onClick={clearCompare}>Clear comparison</button>
    </div></div>
    <div className="surface comparison-frame" tabIndex={0} aria-label="Product comparison table">
      <table className="comparison-table"><thead><tr><th scope="col">Details</th>
        {state.products.map(product => <th scope="col" key={product.slug}>
          <button className="icon-button" aria-label={`Remove ${product.name || 'unavailable product'} from comparison`} onClick={() => toggleCompare(product.slug)}><X size={16}/></button>
          {product.unavailable ? <span>Product unavailable</span> : <Link href={`/product/${product.slug}`}>
            {product.cover_image || product.variant_image || product.image ? <img src={product.cover_image || product.variant_image || product.image} alt=""/> : <Package size={32}/>}
            {product.name}
          </Link>}
        </th>)}</tr></thead><tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>
          {state.products.map(product => <td key={product.slug}>{product.unavailable ? '—' : value(product)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </>;
}
