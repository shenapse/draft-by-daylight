// The look of every button, shared by both Button components and by links that act as buttons.

export type ButtonVariant = 'primary' | 'primaryOutline' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft' | 'team1' | 'team2';
export type ButtonSize = 'sm' | 'nav' | 'md' | 'lg';

/** A faint light along the top edge of filled buttons. */
const EDGE = 'shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]';
const OFF = 'disabled:bg-surface-2 disabled:text-faint disabled:shadow-none';

const VARIANT: Record<ButtonVariant, string> = {
  primary: `bg-accent text-white hover:bg-accent-hover ${EDGE} ${OFF}`,
  // Stands out, but leaves the filled look to the main button nearby.
  primaryOutline: 'border-2 border-accent bg-accent/10 text-fg hover:bg-accent/25 disabled:opacity-50',
  secondary: `bg-surface-3 text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.09)] hover:bg-surface-4 ${OFF}`,
  ghost: 'text-muted hover:bg-surface-2 hover:text-fg disabled:text-faint disabled:hover:bg-transparent',
  danger: `bg-ban-strong text-white hover:bg-ban-hover ${EDGE} ${OFF}`,
  // For removing things in lists and forms, where a filled red button would shout.
  dangerSoft: 'border border-ban/60 text-ban hover:bg-ban/10 disabled:opacity-50',
  team1: `bg-team1 text-black hover:brightness-110 ${EDGE} ${OFF}`,
  team2: `bg-team2 text-black hover:brightness-110 ${EDGE} ${OFF}`,
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-7 gap-1 rounded-lg px-2.5 text-xs',
  // Page header links.
  nav: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  md: 'h-9 gap-1.5 rounded-[10px] px-3.5 text-sm',
  lg: 'h-11 gap-2 rounded-[11px] px-5 text-base',
};

export const buttonClass = (variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', className = ''): string =>
  `inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition-[background-color,color,filter] disabled:cursor-not-allowed ${SIZE[size]} ${VARIANT[variant]} ${className}`;
