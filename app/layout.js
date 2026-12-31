import './globals.css';
import './storefront.css';

export const metadata = {
  title: { default: 'PoundsMarket | Shop departments, stores and deals', template: '%s | PoundsMarket' },
  description: 'Shop independent stores, everyday essentials and selected deals across PoundsMarket.',
};

export default function RootLayout({ children }) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
