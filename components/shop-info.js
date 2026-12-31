import Link from 'next/link';
import { ArrowRight, CircleHelp, ClipboardList, GitCompareArrows, Heart, LockKeyhole, Mail, Package, RotateCcw, ShoppingBag, Store, Truck } from 'lucide-react';
import { Breadcrumbs } from '@/components/shop';
import { SupportForm } from '@/components/support-form';

const pages = {
  delivery: {
    title: 'Delivery information', description: 'Check delivery costs and follow your order.',
    sections: [
      ['Where we deliver', 'Checkout is set up for addresses in the United Kingdom. The local shop uses test orders and does not dispatch parcels.'],
      ['Delivery charges', 'Standard UK delivery is £3.95 for baskets under £50 and free from £50. The checkout summary shows the delivery charge before you place your order.'],
      ['Track progress', 'After checkout, use your order reference and checkout email to see the latest status.'],
    ], action: ['Track an order', '/orders'],
  },
  returns: {
    title: 'Returns and cancellations', description: 'Find the right next step for a PoundsMarket order.',
    sections: [
      ['Cancel an unpaid checkout', 'Use the back link in Stripe Checkout, then close the payment session to release any reserved items. For help with a paid test order, include the reference in a support request.'],
      ['Orders marked as shipped or delivered', 'Send a support request with the item and order details. The local demo records requests for review and does not issue returns labels or payment refunds.'],
      ['Check your order', 'Use the tracking page to confirm the current status before submitting a request.'],
    ], action: ['Contact support', '/contact'],
  },
  privacy: {
    title: 'Privacy and local data', description: 'See what this local marketplace stores and where.',
    sections: [
      ['On this device', 'Your basket, saved items, comparison list, search history, recently viewed items and recent order references are stored in your browser. Use Clear history on the recently viewed page or clear this site’s browser data to remove local preferences.'],
      ['In the local database', 'Test checkout stores the name, email address, delivery address, basket contents and order status you submit. Support requests store your name, email address and message. Use sample details when trying the demo.'],
      ['Access to orders', 'The order tracking page uses the order reference and checkout email together. Admin access requires the private local key.'],
    ], action: ['Manage browsing history', '/recent'],
  },
  accessibility: {
    title: 'Accessibility', description: 'Ways to navigate and shop on PoundsMarket.',
    sections: [
      ['Keyboard navigation', 'Use Tab to move between links and controls. Search suggestions support the arrow keys, Enter to choose, and Escape to close.'],
      ['Reading the catalog', 'Use list view for a single-column catalog with product descriptions. Product comparison shows prices and details in a side-by-side table.'],
      ['Report an issue', 'If something is difficult to use, send the page name and what you were trying to do through the support form.'],
    ], action: ['Send feedback', '/contact'],
  },
  terms: {
    title: 'Marketplace terms', description: 'How shopping works in the local PoundsMarket demo.',
    sections: [
      ['Sample catalog', 'The seeded products, stores and ratings are for demonstration. Store operators can replace the catalog and edit stock and prices in the admin.'],
      ['Test orders', 'Checkout uses either a local test order or Stripe sandbox payment. Neither collects real funds or dispatches a shipment.'],
      ['Price and availability', 'The storefront shows the available options and prices. Checkout checks the current variant price and stock before placing a test order.'],
    ], action: ['Read about delivery', '/delivery'],
  },
  about: {
    title: 'About PoundsMarket', description: 'One marketplace for independent stores and everyday finds.',
    sections: [
      ['Shop by department or store', 'Follow a department into its subcategories, browse an individual storefront, or search across the entire marketplace.'],
      ['Choose the right option', 'Check available variants, compare product details, and save items for later from any product card.'],
    ], action: ['Find a store', '/stores'],
  },
};

const helpTopics = [
  [ClipboardList, 'Track an order', 'Find the current status using your order number and checkout email.', '/orders'],
  [Truck, 'Delivery information', 'Check UK delivery charges and the free delivery threshold.', '/delivery'],
  [RotateCcw, 'Returns and cancellations', 'Find out how to ask about a test order or request a cancellation.', '/returns'],
  [Heart, 'Saved products', 'Return to the items you saved on this device.', '/saved'],
  [GitCompareArrows, 'Compare products', 'Compare up to four products side by side.', '/compare'],
  [Mail, 'Contact support', 'Send the local marketplace team a question about your order, a listing or the website.', '/contact'],
];

export const infoTitles = { ...Object.fromEntries(Object.entries(pages).map(([key, value]) => [key, value.title])), help: 'Help centre', contact: 'Contact support' };

export function ShopInfoPage({ page }) {
  const content = Object.hasOwn(pages, page) ? pages[page] : null;
  return <div className="wrap page-content">
    <Breadcrumbs entries={[...(page === 'help' || page === 'about' ? [] : [{ name: 'Help centre', href: '/help' }]), { name: infoTitles[page] }]}/>
    <header className="info-banner"><div>
      <h1>{infoTitles[page]}</h1>
      <p>{content?.description || (page === 'help' ? 'Find help with orders, delivery and shopping on PoundsMarket.' : 'Send a request to the local marketplace admin team.')}</p>
    </div>{page === 'contact' ? <Mail size={55}/> : page === 'about' ? <Store size={55}/> : <CircleHelp size={55}/>}</header>
    {page === 'help' && <>
      <div className="help-grid">{helpTopics.map(([Icon, title, summary, href]) => <Link className="surface help-card" href={href} key={href}>
        <div className="store-icon"><Icon size={23}/></div><div><h2>{title}</h2><p>{summary}</p></div><ArrowRight size={17}/>
      </Link>)}</div>
      <section className="surface info-copy"><h2>Common questions</h2>
        <details><summary>Where can I find my order number?</summary><p>It appears after checkout. You can also revisit your test order from the order history on this device.</p></details>
        <details><summary>Why did an item disappear from the basket?</summary><p>A product or option can become unavailable after it was added. Open your basket to review current stock and adjust quantities.</p></details>
        <details><summary>Do I pay at checkout?</summary><p>Stripe Checkout runs in test mode when configured. Use Stripe test payment details for the sandbox.</p></details>
      </section>
    </>}
    {content && <div className="info-layout"><article className="surface info-copy">
      {content.sections.map(([title, text]) => <section key={title}><h2>{title}</h2><p>{text}</p></section>)}
      <Link className="primary-button" href={content.action[1]}>{content.action[0]} <ArrowRight size={17}/></Link>
    </article><aside className="surface info-aside"><h2>More help</h2><Link href="/orders"><Package size={17}/> Track an order</Link>
      <Link href="/cart"><ShoppingBag size={17}/> Open your basket</Link><Link href="/privacy"><LockKeyhole size={17}/> Privacy and local data</Link></aside></div>}
    {page === 'contact' && <div className="info-layout"><SupportForm/><aside className="surface info-aside"><h2>Before you send</h2>
      <p>For help with an order, include its reference. Leave personal or payment details out of your message.</p>
      <Link href="/orders"><Package size={17}/> Track an order</Link><Link href="/help"><CircleHelp size={17}/> Browse help topics</Link>
    </aside></div>}
  </div>;
}

export function ShopFooter({ departments }) {
  const groups = [
    ['Shop', [['All products', '/search'], ['Today’s deals', '/deals'], ['New arrivals', '/new'], ['Top rated', '/search?sort=rating'], ['Store directory', '/stores']]],
    ['Departments', [...departments.slice(0, 5).map(category => [category.name, `/category/${category.slug}`]), ['All departments', '/departments']]],
    ['Your shopping', [['Your basket', '/cart'], ['Saved products', '/saved'], ['Compare products', '/compare'], ['Recently viewed', '/recent'], ['Track an order', '/orders']]],
    ['Customer support', [['Help centre', '/help'], ['Delivery information', '/delivery'], ['Returns and cancellations', '/returns'], ['Contact support', '/contact']]],
    ['PoundsMarket', [['About the marketplace', '/about'], ['Accessibility', '/accessibility'], ['Marketplace terms', '/terms'], ['Privacy and local data', '/privacy'], ['Admin dashboard', '/admin']]],
  ];
  return <footer className="shop-footer">
    <a className="back-top" href="#top">Back to top <ArrowRight size={15}/></a>
    <div className="wrap footer-main footer-expanded">{groups.map(([title, links]) => <div key={title}>
      <h2>{title}</h2>{links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
    </div>)}</div>
    <div className="wrap footer-bottom"><Link href="/" className="brand"><span className="brand-icon">£</span><span>Pounds<span className="brand-market">Market</span></span></Link>
      <span>© {new Date().getFullYear()} PoundsMarket</span><Link href="/delivery">United Kingdom · GBP £</Link></div>
  </footer>;
}
