'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, LineChart, Radar, Search, ShieldCheck } from 'lucide-react';
import { catalog, money, type Model } from '../lib/market';
import FilterBar from './filter-bar';
import SearchBox from './search-box';
import WatchPhoto from './watch-photo';
import { FavoriteButton } from './favorites';
import { cachedPrices, rememberPrices, type CardMarket } from './price-cache';
import { popularBrands, type BrandFacet, type Prefs, type Route } from './shared';
import { cn, ui } from './ui';

const tile =
  'relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-[#c0beb9] hover:shadow-[0_10px_28px_#3a383314]';
const scrollBtn =
  'absolute top-[105px] z-2 grid size-[38px] place-items-center rounded-full border border-line bg-white text-ink shadow-[0_4px_14px_#2524201f] hover:border-accent-strong max-[760px]:hidden';

type CatalogPage = { items: Model[]; total: number; totalCatalog: number; pages: number; brands: string[] };
type Props = {
  route: Route;
  brands: BrandFacet[];
  prefs: Prefs;
  onPrefs: (p: Prefs) => void;
  onNavigate: (r: Route) => void;
  priceFor: (id: string) => { value: number | null; count: number };
  ownedIds: Set<string>;
  recent: Model[];
  favoriteIds: string[];
  favoriteModels: Model[];
  ownedModels: Model[];
  onModels: (ms: Model[]) => void;
};

export function WatchCard({
  model,
  price,
  owned,
  pricing,
  onOpen,
}: {
  model: Model;
  price?: { value: number | null; count: number; currency: string };
  owned?: boolean;
  pricing?: boolean;
  onOpen: () => void;
}) {
  return (
    <article
      className={cn(
        tile,
        'has-[>button:focus-visible]:outline-2 has-[>button:focus-visible]:outline-offset-3 has-[>button:focus-visible]:outline-accent-strong',
      )}
    >
      <button
        className="flex w-full flex-1 flex-col rounded-none p-0 text-left text-inherit focus-visible:outline-none"
        onClick={onOpen}
      >
        <div className="relative block h-[230px] self-stretch overflow-hidden bg-[#f3f2f1] max-[760px]:h-[170px]">
          <WatchPhoto
            key={model.imageUrl || model.id}
            model={model}
            className="absolute inset-0 m-auto h-[84%] w-[86%] max-w-none object-contain p-0"
            placeholderClassName="absolute inset-0 grid place-items-center"
            creditClassName="bottom-1.5"
          />
          {owned && (
            <span className={ui.ownedTag}>
              <Check size={11} />
              Owned
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col self-stretch px-4 pt-3.5 pb-4">
          <span className="truncate text-[11px] font-semibold tracking-[1.2px] text-muted uppercase">
            {model.brand}
          </span>
          <h3 className="mt-[5px] mb-1 line-clamp-2 min-h-[calc(2*1.35em)] text-[15px] leading-[1.35] font-semibold">
            {model.name}
          </h3>
          <p className="m-0 truncate text-xs text-muted">Ref. {model.reference}</p>
          {model.variants && model.variants > 1 ? (
            <span className="mt-1.5 inline-block self-start rounded-full border border-line-2 bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2">
              {model.variants} variants
            </span>
          ) : null}
          <div className="mt-auto flex items-baseline justify-between gap-2 pt-3 [&_small]:text-[11px] [&_small]:text-muted [&_strong]:text-[17px]">
            {pricing && !model.market ? (
              <>
                <span className={ui.skeletonLine} style={{ width: 92, height: 18 }} aria-label="Loading price" />
                <span className={cn(ui.skeletonLine, 'self-center')} style={{ width: 60, height: 10 }} />
              </>
            ) : model.market ? (
              <>
                <strong>{money(model.market.price, model.market.currency)}</strong>
                <small>
                  {model.market.count} market price{model.market.count === 1 ? '' : 's'}
                </small>
              </>
            ) : price && price.value !== null ? (
              <>
                <strong>{money(price.value, price.currency)}</strong>
                <small>{price.count} saved prices</small>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent-text">
                  See market price <ArrowRight size={13} />
                </span>
              </>
            )}
          </div>
        </div>
      </button>
      <FavoriteButton modelId={model.id} />
    </article>
  );
}

/** A horizontal row of cards with previous/next buttons (the row also scrolls by touch and trackpad). */
function ScrollRow({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const by = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="relative">
      <button className={cn(scrollBtn, '-left-3.5')} aria-label={`Scroll ${label} left`} onClick={() => by(-1)}>
        <ChevronLeft size={18} />
      </button>
      <div
        className={cn(
          ui.tileRow,
          'snap-x snap-mandatory auto-cols-[230px] scroll-smooth px-0.5 pt-0.5 pb-2.5 [scrollbar-width:thin] *:snap-start max-[760px]:auto-cols-[170px]',
        )}
        ref={ref}
        role="list"
        aria-label={label}
      >
        {children}
      </div>
      <button className={cn(scrollBtn, '-right-3.5')} aria-label={`Scroll ${label} right`} onClick={() => by(1)}>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export default function HomeView({
  route,
  brands,
  prefs,
  onPrefs,
  onNavigate,
  priceFor,
  ownedIds,
  recent,
  favoriteIds,
  favoriteModels,
  ownedModels,
  onModels,
}: Props) {
  const q = route.q || '';
  const brand = route.brand || '';
  const searching = Boolean(q || brand);
  const hero = cn(
    'mx-auto text-center',
    searching ? 'mt-2 mb-[26px] max-w-[900px]' : 'mt-9 mb-10 max-w-[760px] max-[760px]:mt-3',
  );
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CatalogPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tracked, setTracked] = useState<Model[]>([]);
  const [market, setMarket] = useState<Record<string, CardMarket | null>>({});
  const [trackedMore, setTrackedMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pendingPrices, setPendingPrices] = useState<Set<string>>(new Set());
  const [trackedLoading, setTrackedLoading] = useState(true);
  const totalCatalog = brands.reduce((n, b) => n + b.count, 0);

  useEffect(() => setPage(1), [q, brand]);
  // Prices for the favourites and recently viewed rows: saved ones show at once; only missing or stale ones
  // (older than 6 hours) are fetched, then saved for the next visit.
  const cardIds = [...new Set([...favoriteIds, ...recent.map((m) => m.id)])].slice(0, 200).join(',');
  useEffect(() => {
    if (searching || !cardIds) return;
    const { prices, stale } = cachedPrices(cardIds.split(','), prefs.currency);
    setMarket(prices);
    if (!stale.length) return;
    setPendingPrices(new Set(stale));
    const controller = new AbortController();
    fetch(`/api/catalog?${new URLSearchParams({ ids: stale.join(','), currency: prefs.currency })}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: Model[] }>) : null))
      .then((d) => {
        if (!d?.items) return;
        const fresh = Object.fromEntries(d.items.map((m) => [m.id, m.market ?? null]));
        rememberPrices(fresh, prefs.currency);
        setMarket((prev) => ({ ...prev, ...fresh }));
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setPendingPrices(new Set());
      });
    return () => controller.abort();
  }, [cardIds, searching, prefs.currency]);
  const withMarket = (m: Model): Model => (market[m.id] ? { ...m, market: market[m.id]! } : m);
  const favorites = favoriteModels.map(withMarket);
  // The watches with the most market prices found so far; the starter list shows until data exists.
  useEffect(() => {
    if (searching) return;
    const controller = new AbortController();
    fetch(`/api/catalog?${new URLSearchParams({ popular: '1', limit: '12', currency: prefs.currency })}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: Model[]; hasMore?: boolean }>) : null))
      .then((d) => {
        if (!d?.items?.length) return;
        setTracked(d.items);
        setTrackedMore(Boolean(d.hasMore));
        onModels(d.items);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setTrackedLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, prefs.currency]);
  async function loadMoreTracked() {
    setLoadingMore(true);
    try {
      const r = await fetch(
        `/api/catalog?${new URLSearchParams({ popular: '1', limit: '12', offset: String(tracked.length), currency: prefs.currency })}`,
      );
      const d = r.ok ? ((await r.json()) as { items?: Model[]; hasMore?: boolean }) : null;
      if (d?.items) {
        setTracked((prev) => [...prev, ...d.items!.filter((m) => !prev.some((p) => p.id === m.id))]);
        setTrackedMore(Boolean(d.hasMore));
        onModels(d.items);
      }
    } finally {
      setLoadingMore(false);
    }
  }
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetch(`/api/catalog?${new URLSearchParams({ q, brand, page: String(page), currency: prefs.currency })}`, {
      signal: controller.signal,
    })
      .then(async (r) => {
        const d: any = await r.json();
        if (!r.ok) throw new Error(d.error);
        setData(d);
        onModels(d.items);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setError('Could not load watches. Please retry.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, brand, page, searching, prefs.currency]);

  const open = (m: Model) => onNavigate({ view: 'watch', id: m.id });
  const brandNames = brands.map((b) => b.brand);
  const featuredBrands = popularBrands.map((b) => brands.find((x) => x.brand === b)).filter(Boolean) as BrandFacet[];
  const withCurrency = (id: string) => ({ ...priceFor(id), currency: prefs.currency });

  return (
    <div>
      <section className={hero}>
        {!searching && (
          <>
            <p className={ui.eyebrow}>WATCH PRICE SEARCH</p>
            <h1 className="mb-3 text-[46px] max-[760px]:text-[32px]">What is a watch worth today?</h1>
            <p className="mx-auto mt-0 mb-7 max-w-[600px] text-base leading-[1.6] text-ink-2 max-[760px]:text-sm">
              Search {totalCatalog ? totalCatalog.toLocaleString('en') : '40,000+'} references across{' '}
              {brands.length || 224} brands. See live marketplace asking prices and your own price history in one place.
            </p>
          </>
        )}
        <SearchBox
          variant="hero"
          initial={q}
          brands={brands}
          currency={prefs.currency}
          totalCatalog={totalCatalog}
          onSubmit={(next) => onNavigate({ view: 'home', q: next, brand })}
          onPickBrand={(b) => onNavigate({ view: 'home', brand: b })}
          onPickWatch={open}
          className={hero}
        />
        <FilterBar
          className="justify-center"
          prefs={prefs}
          onPrefs={onPrefs}
          brand={brand}
          brands={brandNames}
          onBrand={(b) => onNavigate({ view: 'home', q, brand: b })}
        />
      </section>

      {searching ? (
        <section aria-label="Search results">
          <div className="mb-4 flex min-h-10 items-center justify-between gap-4 max-[760px]:flex-col max-[760px]:items-start [&>p]:m-0 [&>p]:text-[14px] [&>p]:text-ink-2">
            <p aria-live="polite">
              {loading ? (
                'Searching…'
              ) : data ? (
                <>
                  <strong>{data.total.toLocaleString('en')}</strong> {data.total === 1 ? 'watch' : 'watches'}
                  {q && <> for “{q}”</>}
                  {brand && <> in {brand}</>}
                </>
              ) : null}
            </p>
            {data && data.pages > 1 && (
              <div className="flex items-center gap-2.5 text-[13px] text-muted">
                <button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <span>
                  {page} / {data.pages.toLocaleString('en')}
                </span>
                <button
                  className={ui.secondary}
                  disabled={page >= data.pages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          {error ? (
            <p className={cn(ui.notice, ui.noticeError)} role="alert">
              {error}
            </p>
          ) : loading && !data ? (
            <div className={ui.tileGrid}>
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className={cn(tile, ui.skeleton, 'h-[330px]')} />
              ))}
            </div>
          ) : data && data.items.length ? (
            <div className={cn(ui.tileGrid, loading && 'opacity-55')}>
              {data.items.map((m) => (
                <WatchCard
                  key={m.id}
                  model={m}
                  price={withCurrency(m.id)}
                  owned={ownedIds.has(m.id)}
                  onOpen={() => open(m)}
                />
              ))}
            </div>
          ) : (
            <div className={ui.empty}>
              <Search />
              <h3>No watches found</h3>
              <p>Try a reference number (like 126610LN), a model line, or another brand.</p>
            </div>
          )}
        </section>
      ) : (
        <>
          {favoriteIds.length > 0 && (
            <section className="mt-11">
              <div className={ui.sectionHead}>
                <h2>Favourites</h2>
                <p>
                  {favoriteIds.length} watch{favoriteIds.length === 1 ? '' : 'es'}
                </p>
              </div>
              <ScrollRow label="Favourites">
                {favoriteIds.map((id) => {
                  const m = favorites.find((f) => f.id === id);
                  return m ? (
                    <WatchCard
                      key={id}
                      model={m}
                      price={withCurrency(id)}
                      owned={ownedIds.has(id)}
                      pricing={pendingPrices.has(id)}
                      onOpen={() => open(m)}
                    />
                  ) : (
                    <div key={id} className={cn(tile, ui.skeleton, 'h-[330px]')} />
                  );
                })}
              </ScrollRow>
            </section>
          )}

          {recent.length > 0 && (
            <section className="mt-11">
              <div className={ui.sectionHead}>
                <h2>Recently viewed</h2>
              </div>
              <ScrollRow label="Recently viewed">
                {recent.slice(0, 12).map((m) => (
                  <WatchCard
                    key={m.id}
                    model={withMarket(m)}
                    price={withCurrency(m.id)}
                    owned={ownedIds.has(m.id)}
                    pricing={pendingPrices.has(m.id)}
                    onOpen={() => open(m)}
                  />
                ))}
              </ScrollRow>
            </section>
          )}

          <section className="mt-11">
            <div className={ui.sectionHead}>
              <h2>Popular brands</h2>
              <button className={cn(ui.textBtn, 'ml-auto')} onClick={() => onNavigate({ view: 'brands' })}>
                All {brands.length || ''} brands <ArrowRight size={14} />
              </button>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2.5">
              {featuredBrands.map((b) => (
                <button
                  key={b.brand}
                  className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 text-left text-[14px] font-semibold hover:border-[#e8b923] hover:shadow-[0_6px_18px_#3a38330d] [&_small]:mt-0.5 [&_small]:block [&_small]:text-xs [&_small]:font-normal [&_small]:text-muted"
                  onClick={() => onNavigate({ view: 'home', brand: b.brand })}
                >
                  <span className={ui.brandMono}>{b.brand.charAt(0)}</span>
                  <span>
                    {b.brand}
                    <small>{b.count.toLocaleString('en')} references</small>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="mt-11">
            <div className={ui.sectionHead}>
              <h2>{tracked.length ? 'Most tracked watches' : 'Popular references'}</h2>
              <p>{tracked.length ? 'Watches with the most market prices found' : 'Frequently searched watches'}</p>
            </div>
            <div className={ui.tileGrid}>
              {trackedLoading && !tracked.length
                ? Array.from({ length: 8 }, (_, i) => <div key={i} className={cn(tile, ui.skeleton, 'h-[330px]')} />)
                : (tracked.length ? tracked : catalog).map((m) => (
                    <WatchCard
                      key={m.id}
                      model={m}
                      price={withCurrency(m.id)}
                      owned={ownedIds.has(m.id)}
                      onOpen={() => open(m)}
                    />
                  ))}
            </div>
            {trackedMore && (
              <div className="mt-[18px] flex justify-center">
                <button className={ui.secondary} disabled={loadingMore} onClick={loadMoreTracked}>
                  {loadingMore ? 'Loading…' : 'Show more watches'}
                </button>
              </div>
            )}
          </section>

          {ownedModels.length > 0 && (
            <section className="mt-11">
              <div className={ui.sectionHead}>
                <h2>My watches</h2>
                <button className={cn(ui.textBtn, 'ml-auto')} onClick={() => onNavigate({ view: 'collection' })}>
                  Open collection <ArrowRight size={14} />
                </button>
              </div>
              <div className={ui.tileRow}>
                {ownedModels.slice(0, 6).map((m) => (
                  <WatchCard key={m.id} model={m} price={withCurrency(m.id)} owned onOpen={() => open(m)} />
                ))}
              </div>
            </section>
          )}

          <section className="mt-[52px] grid grid-cols-4 gap-3.5 max-[1000px]:grid-cols-2 max-[760px]:grid-cols-1 [&_article]:rounded-xl [&_article]:border [&_article]:border-line [&_article]:bg-white [&_article]:p-5 [&_article]:text-accent-text [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-[15px] [&_h3]:text-ink [&_p]:m-0 [&_p]:text-[13px] [&_p]:leading-[1.6] [&_p]:text-ink-2">
            <article>
              <Search size={20} />
              <h3>Search any reference</h3>
              <p>Find a watch by model, family, or exact reference. Suggestions appear as you type.</p>
            </article>
            <article>
              <Radar size={20} />
              <h3>See live asking prices</h3>
              <p>Each watch page checks marketplaces for current listings and links straight to them.</p>
            </article>
            <article>
              <LineChart size={20} />
              <h3>Build your price history</h3>
              <p>Save listings and sales you trust. Charts show only prices that were actually observed.</p>
            </article>
            <article>
              <ShieldCheck size={20} />
              <h3>Private by default</h3>
              <p>Your watches and price records are stored in your own workspace and can be exported.</p>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
