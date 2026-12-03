'use client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './ui';

type TabButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  size?: 'md' | 'sm';
};

/** One tab-styled button; also used for links that only look like tabs, such as the main nav. */
export function TabButton({ active, size = 'md', className, ...rest }: TabButtonProps) {
  const cls = cn(
    'rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-ink-2 transition-[background-color,color,transform] duration-150',
    'hover:bg-line-2 hover:text-ink focus-visible:outline-offset-2 active:scale-[0.97] active:bg-line',
    size === 'sm' && 'rounded-[7px] px-3 py-1.5 text-[13px]',
    active &&
      'bg-accent-soft font-semibold text-accent-text hover:bg-[#ffefb8] hover:text-accent-text active:bg-[#ffe68f]',
    className,
  );
  return <button type="button" className={cls} {...rest} />;
}

type TabsProps<T extends string> = {
  label: string;
  items: readonly (readonly [T, ReactNode])[];
  value: T;
  onChange: (value: T) => void;
  size?: 'md' | 'sm';
  /** Draws a rule under the row. */
  divider?: boolean;
  className?: string;
};

/** A row of tabs that selects one value. */
export function Tabs<T extends string>({ label, items, value, onChange, size, divider, className }: TabsProps<T>) {
  const cls = cn('flex gap-1', divider && 'overflow-x-auto border-b border-line py-1.5', className);
  return (
    <div className={cls} role="tablist" aria-label={label}>
      {items.map(([v, l]) => (
        <TabButton
          key={v}
          role="tab"
          aria-selected={value === v}
          active={value === v}
          size={size}
          onClick={() => onChange(v)}
        >
          {l}
        </TabButton>
      ))}
    </div>
  );
}
