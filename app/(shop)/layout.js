import { all } from '@/lib/db';
import { ShopProvider } from '@/components/shop-client';
import { ShopHeader } from '@/components/shop-header';
import { ShopFooter } from '@/components/shop-info';

export const dynamic = 'force-dynamic';
export default async function ShopLayout({ children }) {
  const categories = await all('SELECT id,slug,name,parent_id FROM categories ORDER BY id');
  return <ShopProvider>
    <a className="skip-link" href="#content">Skip to content</a>
    <ShopHeader categories={categories}/>
    <main id="content">{children}</main>
    <ShopFooter departments={categories.filter(category => !category.parent_id)}/>
  </ShopProvider>;
}
