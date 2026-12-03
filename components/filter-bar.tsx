'use client';
import { ArrowLeftRight, SlidersHorizontal, Tag } from 'lucide-react';
import { statuses, type Prefs } from './shared';
import { cn } from './ui';

const pill = (on: boolean, icon = false) =>
  cn(
    'inline-flex items-center gap-1.5 rounded-full border border-line bg-white pr-1 text-muted hover:border-[#f1d77a] max-[760px]:shrink-0',
    'has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-3 has-[select:focus-visible]:outline-accent-strong',
    icon ? 'pl-3' : 'pl-1',
    on && 'border-[#e8b923] bg-accent-soft text-accent-text',
  );
const select = (icon = false) =>
  cn(
    'max-w-[190px] border-0 bg-transparent py-2 pr-2 text-[13px] text-ink-2 focus-visible:outline-none',
    icon ? 'pl-0' : 'pl-2',
  );

type Props = {
  prefs: Prefs;
  onPrefs: (p: Prefs) => void;
  brand?: string;
  brands?: string[];
  onBrand?: (brand: string) => void;
  extended?: boolean;
  className?: string;
};

/** Compact filters that sit directly under the search field instead of a sidebar. */
export default function FilterBar({ prefs, onPrefs, brand, brands, onBrand, extended, className }: Props) {
  const set = (k: keyof Prefs) => (e: React.ChangeEvent<HTMLSelectElement>) =>
    onPrefs({ ...prefs, [k]: e.target.value });
  const changed = (['basis', 'method', 'condition', 'seller'] as const).some(
    (k) =>
      prefs[k] !==
      ({ region: 'Global', currency: 'EUR', basis: 'all', method: 'median', condition: 'all', seller: 'all' } as Prefs)[
        k
      ],
  );
  return (
    <div
      className={cn(
        'mt-3.5 flex flex-wrap items-center gap-2',
        'max-[760px]:flex-nowrap max-[760px]:justify-start max-[760px]:overflow-x-auto max-[760px]:pb-1 max-[760px]:[scrollbar-width:none] max-[760px]:[&::-webkit-scrollbar]:hidden',
        className,
      )}
      role="group"
      aria-label="Filters"
    >
      <SlidersHorizontal size={15} className="mr-0.5 text-muted" aria-hidden />
      {onBrand && brands && (
        <label className={pill(Boolean(brand), true)}>
          <Tag size={13} aria-hidden />
          <select
            className={select(true)}
            aria-label="Brand"
            value={brand || ''}
            onChange={(e) => onBrand(e.target.value)}
          >
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
      )}
      <label className={pill(prefs.basis !== 'all')}>
        <select className={select()} aria-label="Price type" value={prefs.basis} onChange={set('basis')}>
          {Object.entries(statuses).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
          <option value="all">All price types</option>
        </select>
      </label>
      <label className={pill(prefs.method !== 'median')}>
        <select className={select()} aria-label="Statistic" value={prefs.method} onChange={set('method')}>
          <option value="median">Median</option>
          <option value="average">Average</option>
        </select>
      </label>
      <label
        className={pill(prefs.convert === 'off', true)}
        title="Convert prices in other currencies with ECB reference rates"
      >
        <ArrowLeftRight size={13} aria-hidden />
        <select
          className={select(true)}
          aria-label="Other currencies"
          value={prefs.convert || 'on'}
          onChange={set('convert')}
        >
          <option value="on">Convert currencies</option>
          <option value="off">Only {prefs.currency} prices</option>
        </select>
      </label>
      {extended && (
        <>
          <label className={pill(prefs.condition !== 'all')}>
            <select className={select()} aria-label="Condition" value={prefs.condition} onChange={set('condition')}>
              <option value="all">Any condition</option>
              <option value="used">Pre-owned</option>
              <option value="new">New / unworn</option>
            </select>
          </label>
          <label className={pill(prefs.seller !== 'all')}>
            <select className={select()} aria-label="Seller type" value={prefs.seller} onChange={set('seller')}>
              <option value="all">Any seller</option>
              <option value="private">Private seller</option>
              <option value="dealer">Dealer</option>
            </select>
          </label>
        </>
      )}
      {(changed || brand) && (
        <button
          type="button"
          className="px-1.5 py-1 text-[13px] text-accent-text underline"
          onClick={() => {
            onPrefs({ ...prefs, basis: 'all', method: 'median', condition: 'all', seller: 'all' });
            onBrand?.('');
          }}
        >
          Reset
        </button>
      )}
    </div>
  );
}
