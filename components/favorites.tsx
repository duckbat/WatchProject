'use client';
import { createContext, useContext } from 'react';
import { Heart } from 'lucide-react';
import { cn } from './ui';

/** Favourite watch models (catalog IDs) and a toggle. Provided once by the page; any card can show the heart. */
export const FavoritesContext = createContext<{ ids: Set<string>; toggle: (modelId: string) => void } | null>(null);

export const useFavorites = () => useContext(FavoritesContext);

export function FavoriteButton({
  modelId,
  label = false,
  className,
}: {
  modelId: string;
  label?: boolean;
  className?: string;
}) {
  const favorites = useFavorites();
  if (!favorites) return null;
  const on = favorites.ids.has(modelId);
  const text = on ? 'Remove from favourites' : 'Add to favourites';
  return (
    <button
      type="button"
      className={cn(
        'absolute top-2.5 right-2.5 grid size-[34px] place-items-center rounded-full border border-line bg-white/85 text-ink-2 shadow-[0_2px_8px_#25242014] hover:border-[#e6b5ad] hover:text-[#c0392b]',
        on && 'text-[#c0392b]',
        label &&
          'static inline-flex size-auto min-h-10 items-center gap-1.5 bg-white px-4 text-[13px] font-[550] shadow-none',
        className,
      )}
      aria-pressed={on}
      aria-label={text}
      title={text}
      onClick={(e) => {
        e.stopPropagation();
        favorites.toggle(modelId);
      }}
    >
      <Heart size={label ? 15 : 17} fill={on ? 'currentColor' : 'none'} />
      {label && (on ? 'Favourited' : 'Favourite')}
    </button>
  );
}
