'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronDown, CircleHelp, Clock3, GitCompareArrows, Heart, MapPin, Menu, Package, Search, ShoppingBag, Store, Truck, X } from 'lucide-react';
import { useShop } from '@/components/shop-client';
import { money } from '@/lib/format';

function SearchBox({ categories }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const initialQuery = pathname === '/search' ? params.get('q') || '' : '';
  const initialDepartment = pathname === '/search' ? params.get('department') || '' : '';
  const [query, setQuery] = useState(initialQuery);
  const [department, setDepartment] = useState(initialDepartment);
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [history, setHistory] = useState([]);
  const [suggestions, setSuggestions] = useState(null);
  const searchParams = new URLSearchParams({ q: query.trim(), department });
  const suggestionKey = searchParams.toString();
  const trimmed = query.trim();
  const results = suggestions?.key === suggestionKey ? suggestions : null;
  const options = trimmed.length < 2
    ? history.map(text => ({ name: text, href: '/search?q=' + encodeURIComponent(text), kind: 'history' }))
    : [
      ...(results?.departments || []).map(category => ({ name: category.name, href: '/category/' + category.slug, kind: 'category' })),
      ...(results?.products || []).map(product => ({ ...product, href: '/product/' + product.slug })),
    ];
  const show = focused && (options.length > 0 || trimmed.length >= 2);

  useEffect(() => {
    setQuery(initialQuery);
    setDepartment(initialDepartment);
    setFocused(false);
    setHighlight(-1);
  }, [pathname, initialQuery, initialDepartment]);

  useEffect(() => {
    try {
      const values = JSON.parse(localStorage.getItem('pm-searches'));
      if (Array.isArray(values)) setHistory(values.filter(value => typeof value === 'string').slice(0, 5));
    } catch {}
  }, []);

  useEffect(() => {
    if (!focused || trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/suggest?' + suggestionKey, { signal: controller.signal });
        if (response.ok) setSuggestions({ key: suggestionKey, ...await response.json() });
        else setSuggestions({ key: suggestionKey });
      } catch (error) {
        if (error.name !== 'AbortError') setSuggestions({ key: suggestionKey });
      }
    }, 140);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [focused, suggestionKey, trimmed.length]);

  function remember(text) {
    if (!text) return;
    const items = [text, ...history.filter(item => item.toLowerCase() !== text.toLowerCase())].slice(0, 5);
    setHistory(items);
    try { localStorage.setItem('pm-searches', JSON.stringify(items)); } catch {}
  }

  function open(href, text = trimmed) {
    remember(text);
    setFocused(false);
    setHighlight(-1);
    router.push(href);
  }

  function submit(event) {
    event.preventDefault();
    open('/search?' + suggestionKey);
  }

  function navigate(event) {
    if (event.key === 'Escape') {
      setFocused(false);
      setHighlight(-1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setFocused(true);
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setHighlight(index => index < 0 ? (direction === 1 ? 0 : options.length - 1) : (index + direction + options.length) % options.length);
    } else if (event.key === 'Enter' && show && options[highlight]) {
      event.preventDefault();
      open(options[highlight].href, options[highlight].kind === 'history' ? options[highlight].name : trimmed);
    }
  }

  return <form action="/search" className="global-search" role="search" onSubmit={submit}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) { setFocused(false); setHighlight(-1); } }}>
    <div className="search-select"><select aria-label="Search department" name="department" value={department} onChange={event => { setDepartment(event.target.value); setHighlight(-1); }}>
      <option value="">All departments</option>{categories.map(category => <option key={category.id} value={category.slug}>{category.name}</option>)}
    </select><ChevronDown size={14}/></div>
    <input type="search" name="q" role="combobox" aria-label="Search products" aria-autocomplete="list" aria-expanded={show}
      aria-controls={show ? 'search-suggestions' : undefined} aria-activedescendant={show && options[highlight] ? `search-option-${highlight}` : undefined}
      autoComplete="off" maxLength={120} value={query} placeholder="Search products"
      onFocus={() => setFocused(true)} onKeyDown={navigate} onChange={event => { setQuery(event.target.value); setFocused(true); setHighlight(-1); }}/>
    <button aria-label="Search"><Search size={22}/></button>
    {show && <div className="search-popover">
      <div className="search-popover-title">{trimmed.length < 2 ? 'Recent searches' : 'Suggestions'}</div>
      <div className="search-options" id="search-suggestions" role="listbox" aria-label="Search suggestions">
        {options.map((item, index) => <Link key={item.href} href={item.href} id={`search-option-${index}`} role="option" tabIndex={-1}
          aria-selected={highlight === index} onMouseEnter={() => setHighlight(index)} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            open(item.href, item.kind === 'history' ? item.name : trimmed);
          }}>
          {item.image ? <img src={item.image} alt=""/> : item.kind === 'history' ? <Clock3 size={18}/> : item.kind === 'category' ? <Store size={18}/> : <Package size={18}/>}
          <span><strong>{item.name}</strong>{item.store && <small>{item.store}</small>}{item.kind === 'category' && <small>Department</small>}</span>
          {item.price !== undefined && <b>{money(item.price)}</b>}
        </Link>)}
      </div>
      {trimmed.length >= 2 && <Link className="search-all" href={'/search?' + suggestionKey} onClick={() => { remember(trimmed); setFocused(false); }}>
        See all results for “{trimmed}” <ArrowRight size={16}/>
      </Link>}
    </div>}
  </form>;
}

export function ShopHeader({ categories }) {
  const { cart, saved, compared } = useShop();
  const [menu, setMenu] = useState(false);
  const panel = useRef(null);
  const trigger = useRef(null);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const roots = categories.filter(category => !category.parent_id);

  useEffect(() => {
    if (!menu) return;
    const dismiss = event => {
      if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setMenu(false);
    };
    const escape = event => {
      if (event.key === 'Escape') { setMenu(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  return <header className="shop-header" id="top">
    <div className="utility-bar"><div className="wrap utility-inner">
      <Link href="/delivery"><Truck size={14}/><span className="delivery-wide">Free UK delivery on orders £50 and over</span><span className="delivery-compact">Free UK delivery from £50</span></Link>
      <div><Link href="/orders">Track an order</Link><Link href="/help"><CircleHelp size={14}/> Help centre</Link></div>
    </div></div>
    <div className="header-main wrap">
      <Link href="/" className="brand" aria-label="PoundsMarket home"><span className="brand-icon">£</span><span>Pounds<span className="brand-market">Market</span></span></Link>
      <Link href="/delivery" className="deliver"><MapPin size={18}/><span><small>Delivering to</small><strong>United Kingdom</strong></span></Link>
      <SearchBox categories={roots}/>
      <nav className="top-actions" aria-label="Shopping tools">
        <Link href="/saved" aria-label={`Saved products, ${saved.length} items`}><Heart size={21}/><span>Saved</span></Link>
        <Link href="/compare" aria-label={`Compare products, ${compared.length} selected`}><GitCompareArrows size={21}/><span>Compare</span>{compared.length > 0 && <b>{compared.length}</b>}</Link>
        <Link href="/cart" aria-label={`Basket, ${count} items`} className="basket-link"><ShoppingBag size={21}/><span>Basket</span><b>{count}</b></Link>
      </nav>
    </div>
    <div className="nav-bar"><nav className="wrap nav-row" aria-label="Departments">
      <button ref={trigger} className="department-menu" aria-controls="departments-menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={18}/> : <Menu size={18}/>} Departments <ChevronDown size={14}/></button>
      <div className="nav-scroll">
        <Link className="deal-link" href="/deals">Today’s Deals</Link><Link className="nav-new-link" href="/new">New arrivals</Link>
        {roots.map(category => <Link className="nav-category" key={category.id} href={`/category/${category.slug}`}>{category.name}</Link>)}
        <Link className="nav-store-link" href="/stores">Shop by store</Link>
      </div>
      {menu && <div ref={panel} id="departments-menu" className="department-mega">
        <div className="mega-links"><Link href="/departments" onClick={() => setMenu(false)}>All departments <ArrowRight size={16}/></Link>
          <Link href="/new" onClick={() => setMenu(false)}>New arrivals <ArrowRight size={16}/></Link>
          <Link href="/stores" onClick={() => setMenu(false)}>Store directory <ArrowRight size={16}/></Link></div>
        <div className="mega-grid">{roots.map(category => <div key={category.id}>
          <Link href={`/category/${category.slug}`} onClick={() => setMenu(false)}>{category.name}</Link>
          {categories.filter(child => child.parent_id === category.id).map(child => <Link key={child.id} href={`/category/${child.slug}`} onClick={() => setMenu(false)}>{child.name}</Link>)}
        </div>)}</div>
      </div>}
    </nav></div>
  </header>;
}
