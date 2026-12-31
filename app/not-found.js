import Link from 'next/link';

export default function NotFound() {
  return <main className="wrap page-content"><div className="empty-box"><h1>Page not found</h1><p>This page may have moved or been removed.</p><Link href="/" className="primary-button">Go to PoundsMarket</Link></div></main>;
}
