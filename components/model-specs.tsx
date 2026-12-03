'use client';
import { useEffect, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import type { Model } from '../lib/market';
import { cn, ui } from './ui';

type CatalogModel = Model & { family?: string; sourceUrl?: string };

/** Catalog facts for a reference and its dial/bracelet variants. Only fields the catalog actually has are shown. */
export default function ModelSpecs({
  model,
  onClose,
  onOpen,
}: {
  model: CatalogModel;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const [variants, setVariants] = useState<CatalogModel[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/catalog?${new URLSearchParams({ variants: model.id })}`, { signal: controller.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: CatalogModel[] }>) : null))
      .then((d) => setVariants(d?.items || []))
      .catch(() => {});
    return () => controller.abort();
  }, [model.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows: [string, React.ReactNode][] = [
    ['Brand', model.brand],
    ['Collection', model.family || '—'],
    [
      variants.length > 1 ? 'References' : 'Reference',
      variants.length > 1 ? (
        <span className="flex flex-wrap gap-x-2.5 gap-y-1">
          {variants.map((v) => (
            <button
              key={v.id}
              className={cn(
                'p-0 text-[14px] text-accent-text hover:underline',
                v.id === model.id && 'cursor-default font-semibold text-ink hover:no-underline',
              )}
              onClick={() => v.id !== model.id && onOpen(v.id)}
              title={v.label || v.name}
            >
              {v.reference}
            </button>
          ))}
        </span>
      ) : (
        model.reference
      ),
    ],
    ['Model', model.name],
    ['Case diameter', model.size || '—'],
  ];

  return (
    <div className={ui.modalBackdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className={cn(ui.modal, 'w-[560px]')} role="dialog" aria-modal="true" aria-labelledby="specs-title">
        <button className={ui.modalClose} aria-label="Close dialog" onClick={onClose}>
          <X size={21} />
        </button>
        <h2 id="specs-title" className="mb-[18px]">
          Model specifications
        </h2>
        <table className="w-full border-collapse text-[14px] [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-left [&_td]:align-top [&_th]:w-[34%] [&_th]:border [&_th]:border-line [&_th]:bg-surface-2 [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-left [&_th]:align-top [&_th]:font-semibold">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {model.sourceUrl && (
          <a className={cn(ui.textBtn, 'mt-3.5 inline-flex')} href={model.sourceUrl} target="_blank" rel="noreferrer">
            Full specifications on Timepiecepedia <ArrowUpRight size={13} />
          </a>
        )}
      </section>
    </div>
  );
}
