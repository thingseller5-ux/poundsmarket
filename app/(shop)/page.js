import Link from 'next/link';
import { ArrowRight, ChevronRight, PackageCheck, RotateCcw, Store, Truck, Zap } from 'lucide-react';
import { all, catalog, storefrontSettings, storesInCategory } from '@/lib/db';
import { DepartmentCards, ProductGrid, SectionHeading, StoreCards } from '@/components/shop';
import { RecentProducts } from '@/components/saved';

export default async function Home() {
  const [categories, deals, rated, sellers, hero] = await Promise.all([
    all('SELECT * FROM categories WHERE parent_id IS NULL ORDER BY id'),
    catalog({ deals: true, limit: 5 }),
    catalog({ sort: 'rating', limit: 12 }),
    storesInCategory(),
    storefrontSettings(),
  ]);
  const picks = rated.filter(product => !deals.some(deal => deal.id === product.id)).slice(0, 5);
  const stores = sellers.filter(store => store.product_count > 0).slice(0, 3);
  const home = categories.find(category => category.slug === 'home-kitchen') || categories[1];
  const outdoors = categories.find(category => category.slug === 'sports-outdoors') || categories[2];
  const featuredDepartments = [
    { heading: home?.name, image: home?.image, href: home && `/category/${home.slug}` },
    { heading: outdoors?.name, image: outdoors?.image, href: outdoors && `/category/${outdoors.slug}` },
  ].filter(item => item.href);
  const secondaryLink = hero.secondary_link || (categories.length ? '/category/' + categories[0].slug : '/search');
  return <>
    <div className={`wrap home-lead ${featuredDepartments.length ? '' : 'hero-only'}`}>
    <section className="hero" style={{ '--hero-image': hero.image ? `url(${JSON.stringify(hero.image)})` : 'none' }}>
      <div className="hero-inner"><div className="hero-content">
        {hero.eyebrow && <Link href={hero.primary_link} className="hero-tag"><Zap size={14} fill="currentColor"/> {hero.eyebrow}</Link>}
        <h1>{hero.headline}</h1>
        {hero.description && <p>{hero.description}</p>}
        <div className="hero-actions"><Link href={hero.primary_link} className="primary-button">{hero.primary_label} <ArrowRight size={18}/></Link>
          {hero.secondary_label && <Link href={secondaryLink} className="hero-secondary">{hero.secondary_label} <ChevronRight size={17}/></Link>}</div>
      </div></div>
    </section>
      {featuredDepartments.length > 0 && <aside className="hero-shortcuts" aria-label="Featured departments">{featuredDepartments.map((item, index) => <Link href={item.href} key={item.href} className={`hero-shortcut shortcut-${index}`}>
        <div><h2>{item.heading}</h2><span>Shop department <ArrowRight size={14}/></span></div>{item.image && <img src={item.image} alt=""/>}
      </Link>)}</aside>}
    </div>
    <div className="wrap benefits benefit-grid">
      <Link href="/delivery"><Truck size={22}/><span><strong>Free UK delivery</strong><small>On orders £50 and over</small></span></Link>
      <Link href="/stores"><Store size={22}/><span><strong>Independent stores</strong><small>Browse stores by department</small></span></Link>
      <Link href="/orders"><PackageCheck size={22}/><span><strong>Order tracking</strong><small>Check an order’s progress</small></span></Link>
      <Link href="/returns"><RotateCcw size={22}/><span><strong>Returns & cancellations</strong><small>Get help with an order</small></span></Link>
    </div>
    <div className="wrap home-content">
      <section><SectionHeading title="Shop by department" href="/departments" link="View departments"/><DepartmentCards categories={categories}/></section>
      {deals.length > 0 && <section><SectionHeading title="Today’s deals" caption="Save on selected products across the marketplace." href="/deals" link="See all deals"/><ProductGrid products={deals}/></section>}
      <section><SectionHeading title="Shop by price" href="/search" link="Browse all products"/>
        <div className="budget-grid">{[['Under £25', '/search?max=25'], ['£25 to £50', '/search?min=25&max=50'],
          ['£50 to £100', '/search?min=50&max=100'], ['£100 and over', '/search?min=100']].map(([label, href]) =>
          <Link key={href} className="surface budget-card" href={href}>{label}<ArrowRight size={17}/></Link>)}</div></section>
      {picks.length > 0 && <section><SectionHeading title="Top-rated picks" href="/search?sort=rating" link="Browse top rated"/><ProductGrid products={picks}/></section>}
      {stores.length > 0 && <section><SectionHeading title="Discover stores" href="/stores" link="View store directory"/><StoreCards stores={stores}/></section>}
      <RecentProducts compact/>
    </div>
  </>;
}
