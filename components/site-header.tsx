'use client';
import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  ClipboardPaste,
  ChevronDown,
  Database,
  Download,
  Globe2,
  Layers3,
  ListChecks,
  LogIn,
  LogOut,
  Plus,
} from 'lucide-react';
import { currencies, type Model } from '../lib/market';
import SearchBox from './search-box';
import { TabButton } from './tabs';
import { regions, type BrandFacet, type Me, type ModalKind, type Prefs, type Route } from './shared';
import { cn } from './ui';
import { authPost } from './sign-in';

const picker = cn(
  'inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-white pr-1 pl-3 hover:border-[#f1d77a]',
  'has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-3 has-[select:focus-visible]:outline-accent-strong',
);
const pickerSymbol = 'text-sm font-bold text-accent-text';
const pickerSelect =
  'border-0 bg-transparent px-1.5 py-2 text-[13px] font-semibold text-ink-2 focus-visible:outline-none';
const avatar = 'grid size-[30px] place-items-center rounded-full bg-accent text-[13px] font-semibold text-on-accent';
const navCount =
  'ml-auto rounded-full bg-accent-soft px-[7px] py-px text-[11px] font-semibold text-accent-text max-[900px]:hidden';
const profileId = cn(
  'mb-1.5 flex items-center gap-3 border-b border-line-2 px-2.5 pt-2 pb-3',
  '[&_strong]:block [&_strong]:text-sm',
  '[&_small]:mt-0.5 [&_small]:block [&_small]:max-w-[190px] [&_small]:overflow-hidden [&_small]:text-ellipsis [&_small]:text-xs [&_small]:text-muted',
);

type Props = {
  route: Route;
  me: Me | null;
  brands: BrandFacet[];
  ownedCount: number;
  observationCount: number;
  onNavigate: (r: Route) => void;
  onModal: (k: ModalKind) => void;
  onExport: () => void;
  /** Opens the sign-in dialog; personal views need an account. */
  onSignIn: () => void;
  prefs: Prefs;
  onPrefs: (p: Prefs) => void;
};

export default function SiteHeader({
  route,
  me,
  brands,
  ownedCount,
  observationCount,
  onNavigate,
  onModal,
  onExport,
  onSignIn,
  prefs,
  onPrefs,
}: Props) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node))
        setMenu(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menu]);

  const user = me?.user;
  const initial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase();
  const go = (r: Route) => {
    setMenu(false);
    if (!user && ['collection', 'records', 'clip', 'import'].includes(r.view)) onSignIn();
    else onNavigate(r);
  };
  const act = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };
  const nav: [string, Route, boolean][] = [
    ['Watches', { view: 'home' }, route.view === 'home' || route.view === 'watch'],
    ['Brands', { view: 'brands' }, route.view === 'brands'],
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/88 backdrop-blur-[10px]">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-7 px-8 max-[1000px]:gap-3.5 max-[760px]:gap-2.5 max-[760px]:px-4 max-[480px]:gap-2">
        <a
          className="flex shrink-0 items-center gap-2 text-[19px] font-[650] tracking-[-0.8px]"
          aria-label="DuckWatch home"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            go({ view: 'home' });
          }}
        >
          <img src="/logo.svg" width={30} height={30} alt="" />
          <span className="text-ink max-[480px]:hidden">
            Duck<span className="text-accent-text">Watch</span>
          </span>
        </a>

        <nav className="flex gap-1 max-[480px]:hidden" aria-label="Main">
          {nav.map(([label, r, active]) => (
            <TabButton key={label} active={active} aria-current={active ? 'page' : undefined} onClick={() => go(r)}>
              {label}
            </TabButton>
          ))}
          <TabButton className="max-[1000px]:hidden" onClick={() => onModal('about')}>
            How prices work
          </TabButton>
        </nav>

        {route.view !== 'home' && (
          <div className="ml-auto max-w-[420px] min-w-0 flex-1 max-[760px]:hidden">
            <SearchBox
              variant="compact"
              brands={brands}
              initial=""
              onSubmit={(q) => go({ view: 'home', q })}
              onPickBrand={(brand) => go({ view: 'home', brand })}
              onPickWatch={(m: Model) => go({ view: 'watch', id: m.id })}
            />
          </div>
        )}

        <label
          className={cn(picker, 'pl-2.5', route.view !== 'home' ? 'ml-0 max-[760px]:ml-auto' : 'ml-auto')}
          title="Seller region for all prices"
        >
          <Globe2 size={14} className={pickerSymbol} aria-hidden />
          <select
            className={pickerSelect}
            aria-label="Region"
            value={prefs.region}
            onChange={(e) => onPrefs({ ...prefs, region: e.target.value })}
          >
            {regions.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>

        <label className={picker} title="Currency for all prices">
          <span className={pickerSymbol} aria-hidden>
            {
              new Intl.NumberFormat('en', {
                style: 'currency',
                currency: prefs.currency,
                currencyDisplay: 'narrowSymbol',
              })
                .formatToParts(0)
                .find((p) => p.type === 'currency')?.value
            }
          </span>
          <select
            className={pickerSelect}
            aria-label="Currency"
            value={prefs.currency}
            onChange={(e) => onPrefs({ ...prefs, currency: e.target.value })}
          >
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            className="flex items-center gap-2 rounded-full border border-line bg-white py-[5px] pr-2.5 pl-[5px] text-[13px] font-[550] text-ink-2 hover:border-[#f1d77a] hover:bg-surface-2 aria-expanded:border-[#f1d77a] aria-expanded:bg-surface-2"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
            <span className={avatar}>{initial}</span>
            <span className="flex items-center gap-1.5 max-[1000px]:hidden">
              {user ? 'My watches' : 'Sign in'}
              {ownedCount > 0 && <span className={navCount}>{ownedCount}</span>}
            </span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <div
              className="absolute top-[calc(100%+8px)] right-0 z-50 w-[280px] rounded-xl border border-line bg-white p-2 shadow-[0_18px_50px_#25242026] max-[480px]:w-[min(300px,calc(100vw-32px))] [&>a,&>button]:flex [&>a,&>button]:w-full [&>a,&>button]:items-center [&>a,&>button]:gap-2.5 [&>a,&>button]:rounded-lg [&>a,&>button]:p-2.5 [&>a,&>button]:text-left [&>a,&>button]:text-sm [&>a,&>button]:text-ink-2 [&>a:hover,&>button:hover]:bg-accent-soft [&>a:hover,&>button:hover]:text-accent-text [&>hr]:my-1.5 [&>hr]:border-line-2"
              role="menu"
            >
              {user ? (
                <div className={profileId}>
                  <span className={cn(avatar, 'size-10 text-base')}>{initial}</span>
                  <div>
                    <strong>{user.name || user.displayName}</strong>
                    <small>{user.email}</small>
                  </div>
                </div>
              ) : (
                <div className={profileId}>
                  <span className={cn(avatar, 'size-10 text-base')}>?</span>
                  <div>
                    <strong>Not signed in</strong>
                    <small>Sign in to save watches and prices</small>
                  </div>
                </div>
              )}
              <button role="menuitem" onClick={() => go({ view: 'collection' })}>
                <Layers3 size={16} />
                My watches<span className={navCount}>{ownedCount}</span>
              </button>
              <button role="menuitem" onClick={() => go({ view: 'records' })}>
                <ListChecks size={16} />
                Price records<span className={navCount}>{observationCount}</span>
              </button>
              <button role="menuitem" onClick={() => go({ view: 'sources' })}>
                <Database size={16} />
                Marketplace sources
              </button>
              <button role="menuitem" onClick={() => go({ view: 'clip' })}>
                <BookmarkPlus size={16} />
                Save from any website
              </button>
              <button role="menuitem" onClick={() => go({ view: 'import' })}>
                <ClipboardPaste size={16} />
                Import group posts
              </button>
              <hr />
              <button role="menuitem" onClick={act(() => onModal('owned'))}>
                <Plus size={16} />
                Add a watch I own
              </button>
              <button role="menuitem" onClick={act(onExport)}>
                <Download size={16} />
                Export my data
              </button>
              <button role="menuitem" onClick={act(() => onModal('about'))}>
                <BookOpen size={16} />
                About the data
              </button>
              <hr />
              {user ? (
                <button role="menuitem" onClick={act(() => authPost('/api/auth/signout', { callbackUrl: '/' }))}>
                  <LogOut size={16} />
                  Sign out
                </button>
              ) : (
                <button role="menuitem" onClick={act(onSignIn)}>
                  <LogIn size={16} />
                  Sign in or create account
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
