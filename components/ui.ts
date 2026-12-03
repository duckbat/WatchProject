// Shared Tailwind class sets for elements that look the same across views. Extend one at the use site with cn():
// later classes win over earlier ones (tailwind-merge), so `cn(ui.secondary, 'px-2.5')` only changes the padding.
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-[13px] font-[550] whitespace-nowrap';

export const ui = {
  primary: cn(button, 'bg-accent text-on-accent shadow-[0_2px_3px_#8a6a0020] hover:bg-accent-hover'),
  secondary: cn(button, 'border border-line bg-white text-ink-2 hover:bg-surface-2'),
  iconBtn:
    'inline-grid min-h-8 min-w-8 place-items-center rounded-lg p-1.5 text-muted hover:bg-line-2 hover:text-ink-2',
  textBtn: 'inline-flex items-center gap-[5px] py-[3px] text-[13px] font-[550] text-accent-text hover:underline',
  eyebrow: 'mb-2 text-[11px] font-[650] tracking-[1.6px] text-muted',
  tag: 'inline-block rounded border border-line bg-line-2 px-[7px] py-[3px] text-[11px] text-muted',
  countPill: 'ml-1.5 rounded border border-line bg-line-2 px-[7px] py-[2px] align-[2px] text-xs font-normal text-muted',
  fine: 'text-xs leading-[1.6] text-muted',
  mutedLine: 'm-0 px-[22px] pt-1 pb-[22px] text-[13px] text-muted',
  errorText: 'text-xs text-danger',
  panel: 'mb-5 overflow-hidden rounded-xl border border-line bg-white',
  notice: cn(
    'mb-[23px] flex items-center gap-2 rounded-md border border-line bg-surface-2 px-3.5 py-3 text-[13px] leading-[1.6] text-muted',
    'max-[1200px]:flex-wrap max-[600px]:gap-[5px] max-[600px]:p-2.5',
    '[&_a]:font-semibold [&_a]:underline [&_button]:ml-auto [&_button]:underline [&_strong]:font-[550] [&_strong]:text-ink-2',
  ),
  noticeError: 'bg-danger-soft text-danger',
  sectionHead:
    'mb-4 flex items-baseline gap-3 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-normal [&_h2]:tracking-[-0.5px] [&_p]:m-0 [&_p]:text-[13px] [&_p]:text-muted',
  accountHead: 'mt-3 mb-[18px] flex items-end justify-between gap-5 max-[760px]:flex-col max-[760px]:items-stretch',
  subtitle: 'm-0 text-xs text-muted max-[600px]:text-[11px] max-[600px]:leading-[1.8]',
  headSubtitle: 'm-0 text-[14px] text-ink-2 max-[600px]:leading-[1.8]',
  /** Title row at the top of a panel; its paragraph is the muted description. */
  panelHead:
    'flex items-start justify-between gap-4 px-[22px] pt-[22px] pb-3.5 [&_p]:mt-[5px] [&_p]:mb-0 [&_p]:text-[13px] [&_p]:text-muted',
  tableModel: 'p-0 text-left text-[13px] font-[550] hover:underline',
  clipPanel:
    'mb-5 overflow-hidden rounded-xl border border-line bg-white p-[22px] [&>h2]:mb-3 [&>h2]:flex [&>h2]:items-center [&>h2]:gap-2',
  /** Stacked label above a full-width field, for every label inside the element. */
  formLabels: cn(
    '[&_label]:mb-3 [&_label]:flex [&_label]:flex-col [&_label]:gap-1.5 [&_label]:text-xs [&_label]:text-muted',
    '[&_input]:w-full [&_input]:text-[14px] [&_select]:w-full [&_select]:text-[14px]',
  ),
  feeLive:
    '-mt-1.5 mb-3.5 rounded-lg bg-accent-soft px-3 py-2.5 text-xs leading-[1.6] text-ink-2 [&_strong]:text-accent-text',
  formGrid: 'grid grid-cols-2 gap-[13px] max-[600px]:gap-2.5',
  formActions: 'mt-[15px] flex justify-end gap-[9px] border-t border-line pt-[17px]',
  optional: 'text-[9px] text-muted',
  get clipForm() {
    return cn(this.clipPanel, this.formLabels);
  },
  modalBackdrop:
    'fixed inset-0 z-50 flex items-center justify-center bg-[#23221f60] p-[25px] backdrop-blur-[4px] max-[600px]:p-3',
  modal: cn(
    'relative max-h-[90vh] w-[510px] max-w-full overflow-y-auto rounded-xl border border-line bg-page p-[30px] shadow-[0_20px_60px_#1c1b1935]',
    'max-[600px]:max-h-[92vh] max-[600px]:px-5 max-[600px]:py-6',
    '[&_h2]:font-serif',
    '[&_input]:w-full [&_input]:p-[11px] [&_input]:text-xs [&_select]:w-full [&_select]:p-[11px] [&_select]:text-xs',
    '[&_form_label]:mb-[15px] [&_form_label]:flex [&_form_label]:flex-col [&_form_label]:gap-[7px] [&_form_label]:text-xs [&_form_label]:text-ink-2',
  ),
  modalClose:
    'absolute top-[17px] right-[17px] inline-grid min-h-8 min-w-8 place-items-center rounded-lg p-1.5 text-muted hover:bg-line-2 hover:text-ink-2',
  /** Hover card on charts, placed right of the point; add chartTipLeft near the right edge. */
  chartTip: cn(
    'absolute z-5 w-[250px] translate-x-3.5 -translate-y-1/2 rounded-[10px] border border-line bg-white px-3.5 py-3 shadow-[0_14px_40px_#25242030] max-[760px]:w-[200px]',
    '[&_strong]:my-[3px] [&_strong]:block [&_strong]:text-xl [&_small]:block [&_small]:text-xs [&_small]:text-muted',
    '[&_p]:mt-0 [&_p]:mb-1 [&_p]:text-[13px] [&_p]:leading-[1.4] [&_p]:text-ink',
    '[&_a]:mt-2 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1 [&_a]:text-[13px] [&_a]:font-semibold [&_a]:text-accent-text',
  ),
  chartTipLeft: '-translate-x-[calc(100%+14px)]',
  tipKind: 'inline-flex items-center gap-[5px] text-xs font-bold',
  axis: 'fill-muted text-xs',
  legend: 'mt-2.5 mb-1 flex flex-wrap gap-1.5',
  legendButton:
    'inline-flex items-center gap-[7px] rounded-full border border-line bg-white px-2.5 py-[5px] text-xs text-ink-2 [&_small]:text-muted',
  legendOff: 'line-through opacity-45',
  legendLabel: 'min-w-[52px] self-center text-[11px] font-semibold tracking-[0.6px] text-muted uppercase',
  /** A thin moving bar along the top edge while newer data loads. */
  refreshing:
    "relative before:absolute before:inset-x-0 before:top-0 before:z-2 before:h-[3px] before:animate-loading-bar before:rounded-t-xl before:bg-[linear-gradient(90deg,transparent,var(--color-accent-strong),transparent)] before:bg-[length:40%_100%] before:bg-no-repeat before:content-[''] motion-reduce:before:animate-none",
  tileGrid:
    'grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] items-stretch gap-4 transition-opacity duration-200 max-[760px]:grid-cols-2 max-[760px]:gap-2.5',
  tileRow: 'grid auto-cols-[minmax(210px,1fr)] grid-flow-col items-stretch gap-4 overflow-x-auto pb-1.5',
  ownedTag:
    'absolute right-2.5 bottom-2.5 flex items-center gap-[3px] rounded bg-[#e5e4e0] px-[7px] py-[3px] text-[11px] text-[#726f68]',
  brandMono:
    'grid size-9 shrink-0 place-items-center rounded-[10px] bg-accent-soft font-serif text-lg text-accent-text',
  /** Loading placeholder: a light shimmer moving across the shape. */
  skeleton:
    'animate-shimmer bg-[linear-gradient(90deg,#f1f0ef,#f8f7f6,#f1f0ef)] bg-[length:200%_100%] motion-reduce:animate-none',
  skeletonLine:
    'inline-block h-3.5 w-full max-w-full animate-shimmer rounded-md bg-[linear-gradient(90deg,#ebebea,#f8f7f6,#ebebea)] bg-[length:200%_100%] align-middle motion-reduce:animate-none',
  empty: cn(
    'flex flex-col items-center px-5 py-11 text-center text-muted [&_svg]:size-[30px]',
    '[&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:font-serif [&_h3]:text-xl [&_h3]:font-normal [&_h3]:text-ink',
    '[&_p]:mb-[15px] [&_p]:text-[13px] [&_p]:leading-[1.7]',
  ),
};
