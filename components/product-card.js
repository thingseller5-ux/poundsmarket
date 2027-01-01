import Link from 'next/link';
import { Package } from 'lucide-react';
import { money } from '@/lib/format';
import { CompareButton, QuickAdd, SaveButton } from '@/components/shop-client';

export function ProductCard({ product, list = false }) {
  const discount = product.compare_at > product.price ? Math.round((1 - product.price / product.compare_at) * 100) : 0;
  const image = product.cover_image || product.variant_image || product.image;
  return <article className="product-card">
    <div className="product-photo">
      <Link href={`/product/${product.slug}`} aria-label={product.name}>{image ? <img src={image} alt="" loading="lazy"/> : <Package size={48}/>}</Link>
      {discount > 0 && <span className="deal-badge">−{discount}%</span>}
      <SaveButton slug={product.slug}/>
    </div>
    <div className="card-copy">
      <Link className="card-store" href={`/store/${product.store_slug}`}>{product.store_name}</Link>
      <Link className="product-name" href={`/product/${product.slug}`}>{product.name}</Link>
      {product.reviews > 0 && <div className="card-rating" aria-label={`${product.rating.toFixed(1)} out of 5 based on ${product.reviews} sample ratings`}><span aria-hidden="true">★</span> {product.rating.toFixed(1)} <span>({product.reviews})</span></div>}
      {list && <p className="card-description">{product.description}</p>}
      <div className="card-bottom"><div><strong>{money(product.price)}</strong> {discount > 0 && <del>{money(product.compare_at)}</del>}</div>
        <div className="card-actions"><CompareButton slug={product.slug} compact/><QuickAdd product={product}/></div></div>
    </div>
  </article>;
}
