'use client';
import { useEffect, useState } from 'react';
import { Watch } from 'lucide-react';
import { watchPhotos, type Model } from '../lib/market';
import { watchCutout } from './watch-cutout';
import { cn } from './ui';

/**
 * cutout: show the watch as a transparent, cropped PNG (large photos on the watch page), styled by cutClassName.
 * className / placeholderClassName / creditClassName adjust the photo to its frame.
 */
export default function WatchPhoto({
  model,
  credit = true,
  iconSize = 40,
  cutout = false,
  className,
  cutClassName,
  placeholderClassName,
  creditClassName,
}: {
  model: Model;
  credit?: boolean;
  iconSize?: number;
  cutout?: boolean;
  className?: string;
  cutClassName?: string;
  placeholderClassName?: string;
  creditClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const photo = watchPhotos[model.id];
  const src = photo?.url || model.imageUrl;
  const [cut, setCut] = useState<{ src: string; url: string } | null>(null);
  useEffect(() => {
    if (!cutout || !src) return;
    let live = true;
    watchCutout(src).then((url) => live && url && setCut({ src, url }));
    return () => {
      live = false;
    };
  }, [cutout, src]);
  const cutUrl = cut && cut.src === src ? cut.url : null;
  if (!src || failed)
    return (
      <span
        className={cn('flex flex-col items-center gap-2.5 text-muted', placeholderClassName)}
        role="img"
        aria-label="No watch photo available"
      >
        <Watch size={iconSize} strokeWidth={1} />
      </span>
    );
  return (
    <>
      <img
        className={cn(
          'size-full object-contain px-[26px] py-[17px] mix-blend-multiply',
          className,
          cutUrl && cutClassName,
        )}
        src={cutUrl || src}
        alt={`${model.brand} ${model.name} ${model.reference}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      {credit && (
        <span className={cn('absolute bottom-1 left-2 text-[7px] text-muted', creditClassName)}>
          Photo: {photo?.source || model.imageSource || 'Your source'}
        </span>
      )}
    </>
  );
}
