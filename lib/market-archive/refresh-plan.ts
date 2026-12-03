import { allModels, type CatalogModel } from '../catalog';
import { baseReference } from '../collectors/matching/reference';

/**
 * Widely traded references (base references, all dials) refreshed once a day even if nobody opens them.
 * Every other watch is collected when someone first opens it and refreshed on later visits (watch-market.ts).
 */
export const POPULAR_REFERENCES: Record<string, string[]> = {
  Rolex: [
    '124060',
    '126610ln',
    '126610lv',
    '126613lb',
    '126613ln',
    '126618ln',
    '114060',
    '116610ln',
    '116610lv',
    '126710blnr',
    '126710blro',
    '126710grnr',
    '126720vtnr',
    '126711chnr',
    '116710ln',
    '126500ln',
    '116500ln',
    '126515ln',
    '126505',
    '116508',
    '126200',
    '126234',
    '126300',
    '126334',
    '126331',
    '124270',
    '224270',
    '214270',
    '226570',
    '124300',
    '126000',
    '277200',
    '134300',
    '126600',
    '136660',
    '126622',
    '226659',
    '126900',
    '116900',
    '116400gv',
    '336934',
    '326934',
    '228235',
    '228238',
    '128238',
  ],
  Omega: [
    '310.30.42.50.01.001',
    '311.30.42.30.01.005',
    '210.30.42.20.03.001',
    '210.30.42.20.01.001',
    '220.10.41.21.01.001',
  ],
  Tudor: ['79030n', '79230n', '79230r', '7941a1a0ru', '25600tn'],
  Cartier: ['wssa0029'],
  Seiko: ['spb143', 'srpd55k1'],
  'Grand Seiko': ['sbga211'],
  'Audemars Piguet': ['15500st.oo.1220st.01'],
  'Patek Philippe': ['5711/1a'],
  Tissot: ['t137.407.11.041.00'],
  Hamilton: ['h70455533'],
  Breitling: ['ab0138211b1a1'],
  'TAG Heuer': ['cbn2a1b.ba0643'],
  Longines: ['l3.781.4.56.6'],
};

export const POPULAR_COUNT = Object.values(POPULAR_REFERENCES).flat().length;

/** A popular watch is refreshed when its archive is older than this. */
export const REFRESH_AFTER_MS = 24 * 3_600_000;

export type ArchiveAge = { modelId: string; fetchedAt: string };
export type RefreshJob = { model: CatalogModel };

let dialsByReference: Map<string, CatalogModel[]> | null = null;
const referenceKey = (brand: string, reference: string) => `${brand}|${baseReference(reference).toLowerCase()}`;

/**
 * One catalog model per popular reference: the dial already collected (its archive keeps growing), otherwise the
 * first dial. Collection searches the base reference, so any dial's archive holds the reference's listings.
 */
export function popularModels(archived: Set<string>): CatalogModel[] {
  dialsByReference ??= allModels.reduce((m, x) => {
    if (!(x.brand in POPULAR_REFERENCES)) return m;
    const key = referenceKey(x.brand, x.reference);
    m.set(key, [...(m.get(key) || []), x]);
    return m;
  }, new Map<string, CatalogModel[]>());
  return Object.entries(POPULAR_REFERENCES).flatMap(([brand, refs]) =>
    refs.flatMap((ref) => {
      const dials = [...(dialsByReference!.get(referenceKey(brand, ref)) || [])].sort((a, b) =>
        a.reference.localeCompare(b.reference),
      );
      const pick = dials.find((d) => archived.has(d.id)) || dials[0];
      return pick ? [pick] : [];
    }),
  );
}

/** Which popular watches one scheduled run refreshes, most overdue first; never-collected ones count as most overdue. */
export function planRefresh(
  archives: ArchiveAge[],
  limit: number,
  now = Date.now(),
  failures: ArchiveAge[] = [],
): { jobs: RefreshJob[]; due: number } {
  const fetched = new Map(archives.map((a) => [a.modelId, +new Date(a.fetchedAt) || 0]));
  // A failed refresh waits like a successful one, so a persistent failure cannot take every run (and eBay call).
  for (const f of failures) fetched.set(f.modelId, Math.max(fetched.get(f.modelId) ?? 0, +new Date(f.fetchedAt) || 0));
  const age = (id: string) => (fetched.has(id) ? now - fetched.get(id)! : Infinity);
  const due = popularModels(new Set(archives.map((a) => a.modelId)))
    .filter((m) => age(m.id) >= REFRESH_AFTER_MS)
    .sort((a, b) => age(b.id) - age(a.id));
  return { jobs: due.slice(0, Math.max(0, limit)).map((model) => ({ model })), due: due.length };
}
