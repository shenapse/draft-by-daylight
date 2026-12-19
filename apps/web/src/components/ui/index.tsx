// Shared UI primitives (dark theme tokens from styles.css). Keep them small and unopinionated:
// pages compose them. Status is never shown by color alone; pair with text or an icon.
import {
  Component,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ErrorInfo,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';

export * from './icons';
export * from './Portrait';

const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
/** Full width unless the caller sets a width class. */
const width = (className?: string) => (/(^|\s)w-/.test(className ?? '') ? false : 'w-full');
export { cx };

// ----------------------------------------------------------------------------- Button

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-fg text-bg hover:bg-white disabled:bg-surface-3 disabled:text-faint',
  secondary: 'border border-border-strong bg-surface-2 text-fg hover:bg-surface-3 disabled:text-faint disabled:hover:bg-surface-2',
  ghost: 'text-muted hover:bg-surface-2 hover:text-fg disabled:text-faint disabled:hover:bg-transparent',
  danger: 'border border-ban/60 text-ban hover:bg-ban/10 disabled:opacity-50',
};
const SIZE: Record<ButtonSize, string> = {
  sm: 'h-7 px-2 text-xs gap-1',
  md: 'h-9 px-3 text-sm gap-1.5',
  lg: 'h-11 px-5 text-base gap-2',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed',
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    />
  );
}

/** Square icon-only button. `label` is required: it becomes the accessible name and tooltip. */
export function IconButton({
  label,
  className,
  children,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-3 hover:text-fg disabled:cursor-not-allowed disabled:text-faint/50 disabled:hover:bg-transparent',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

// ----------------------------------------------------------------------------- form controls

const CONTROL =
  'h-9 rounded-md border border-border bg-bg px-2.5 text-sm text-fg placeholder:text-faint hover:border-border-strong focus:border-focus focus:outline-none disabled:opacity-60';

/** A labelled form row. Pass a render function to receive the input id and description ids. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (p: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted">
        {label}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {hint && (
        <p id={hintId} className="text-xs text-faint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="flex items-center gap-1 text-xs text-ban">
          <IconErrorInline />
          {error}
        </p>
      )}
    </div>
  );
}

function IconErrorInline() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5v4.2M8 10.8v.7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function TextInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input type="text" aria-invalid={invalid || undefined} className={cx(CONTROL, width(className), invalid && 'border-ban', className)} {...rest} />;
}

export function Select({ className, invalid, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return <select aria-invalid={invalid || undefined} className={cx(CONTROL, width(className), 'pr-7', invalid && 'border-ban', className)} {...rest} />;
}

/**
 * Integer input that keeps the text the user types and reports only valid values. Out-of-range
 * values are clamped when the field loses focus.
 */
export function NumberInput({
  value,
  onValue,
  min,
  max,
  className,
  invalid,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max' | 'type'> & {
  value: number;
  onValue: (n: number) => void;
  min: number;
  max: number;
  invalid?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      value={text}
      aria-invalid={invalid || undefined}
      className={cx(CONTROL, width(className), 'tabular-nums', invalid && 'border-ban', className)}
      onFocus={() => (focused.current = true)}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max) onValue(n);
      }}
      onBlur={() => {
        focused.current = false;
        const n = Number(text);
        const next = text === '' || !Number.isFinite(n) ? value : clamp(Math.round(n));
        setText(String(next));
        if (next !== value) onValue(next);
      }}
      {...rest}
    />
  );
}

/** Segmented single choice (native radios, so arrow keys work). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  size = 'md',
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  onChange: (v: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex max-w-full flex-wrap rounded-md border border-border bg-bg p-0.5', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label
            key={o.value}
            className={cx(
              'relative flex cursor-pointer items-center gap-1 rounded px-2.5 font-medium select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus',
              size === 'sm' ? 'h-6 text-xs' : 'h-8 text-sm',
              on ? 'bg-surface-3 text-fg' : 'text-muted hover:text-fg',
              o.disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={on}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {on && <IconCheckSmall />}
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

function IconCheckSmall() {
  return (
    <svg viewBox="0 0 16 16" className="size-3" aria-hidden="true">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Larger radio cards with a description under each label. */
export function RadioCards<T extends string>({
  legend,
  value,
  options,
  onChange,
  disabled,
  columns = 2,
}: {
  legend: ReactNode;
  value: T;
  options: readonly { value: T; label: ReactNode; description?: ReactNode; disabled?: boolean }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  columns?: 1 | 2;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="mb-1 text-xs font-medium text-muted">{legend}</legend>
      <div className={cx('grid gap-2', columns === 2 && 'sm:grid-cols-2')}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <label
              key={o.value}
              className={cx(
                'flex cursor-pointer gap-2 rounded-md border p-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus',
                on ? 'border-fg/70 bg-surface-2' : 'border-border hover:border-border-strong',
                (o.disabled || disabled) && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={on}
                disabled={o.disabled}
                onChange={() => onChange(o.value)}
                className="mt-0.5 accent-fg"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{o.label}</span>
                {o.description && <span className="mt-0.5 block text-xs text-muted">{o.description}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-fg" />
      {label}
    </label>
  );
}

// ----------------------------------------------------------------------------- layout

/** A page section with an anchor id, heading and optional actions on the right. */
export function Section({
  id,
  title,
  description,
  actions,
  status,
  children,
  className,
}: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Small status after the title (e.g. an issue count). */
  status?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className={cx('scroll-mt-16 rounded-lg border border-border bg-surface p-3 sm:p-4', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={headingId} className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {title}
            {status}
          </h2>
          {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Inline notice. `tone` adds an icon and a matching border; the text carries the meaning. */
export function Notice({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; className?: string }) {
  const TONE = {
    info: 'border-border text-muted',
    warn: 'border-warn/50 text-fg',
    error: 'border-ban/60 text-fg',
    ok: 'border-pick/60 text-fg',
  } as const;
  return (
    <div className={cx('flex gap-2 rounded-md border bg-surface-2 px-3 py-2 text-sm', TONE[tone], className)}>
      <StatusIcon tone={tone} className="mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function StatusIcon({ tone, className }: { tone: 'info' | 'warn' | 'error' | 'ok'; className?: string }) {
  const c = cx('size-4 shrink-0', className);
  if (tone === 'error')
    return (
      <svg viewBox="0 0 16 16" className={cx(c, 'text-ban')} aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="#0f1115" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  if (tone === 'warn')
    return (
      <svg viewBox="0 0 16 16" className={cx(c, 'text-warn')} aria-hidden="true">
        <path d="M8 1.5L15 14H1z" fill="currentColor" />
        <path d="M8 6v3.6M8 11.4v.6" stroke="#0f1115" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  if (tone === 'ok')
    return (
      <svg viewBox="0 0 16 16" className={cx(c, 'text-pick')} aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path d="M4.8 8.3l2.2 2.2 4.2-4.6" fill="none" stroke="#0f1115" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg viewBox="0 0 16 16" className={cx(c, 'text-muted')} aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 7v4.5M8 4.6v.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

// ----------------------------------------------------------------------------- copy

/** Copy text to the clipboard, with a textarea fallback for non-secure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** A copy button that shows `copiedLabel` for a moment after copying. */
export function CopyButton({
  text,
  label,
  copiedLabel,
  size = 'md',
  variant = 'secondary',
}: {
  text: string;
  label: string;
  copiedLabel: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <Button size={size} variant={variant} onClick={async () => setCopied(await copyText(text))} aria-live="polite">
      {copied ? <IconCheckSmall /> : <IconCopySmall />}
      {copied ? copiedLabel : label}
    </Button>
  );
}

function IconCopySmall() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
      <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10.5 3V2.8A1.3 1.3 0 009.2 1.5H3A1.5 1.5 0 001.5 3v6.2a1.3 1.3 0 001.3 1.3H3" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

/** A read-only value (e.g. a link) with a label, explanation and copy button. */
export function CopyField({
  label,
  description,
  value,
  copyLabel,
  copiedLabel,
  accent,
}: {
  label: ReactNode;
  description?: ReactNode;
  value: string;
  copyLabel: string;
  copiedLabel: string;
  /** Left border color class, e.g. 'border-l-team1'. */
  accent?: string;
}) {
  const id = useId();
  return (
    <div className={cx('rounded-md border border-border bg-surface-2 p-3', accent && `border-l-4 ${accent}`)}>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      {description && <p className="mt-0.5 mb-2 text-xs text-muted">{description}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          className={cx(CONTROL, 'w-full font-mono text-xs')}
        />
        <CopyButton text={value} label={copyLabel} copiedLabel={copiedLabel} />
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------- dialog

/** Modal dialog on the native <dialog> element (focus trap, Escape to close). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  locked,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Escape does not close it (while something that cannot be cancelled is under way). */
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Only this dialog's own events: React propagates `close`/`cancel` from nested dialogs.
      onClose={(e) => {
        if (e.target !== e.currentTarget) return;
        // Browsers let a second Escape close the dialog whatever `cancel` says: open it again.
        if (locked && open) e.currentTarget.showModal();
        else onClose();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!locked) onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-border-strong bg-surface p-0 text-fg backdrop:bg-black/60"
    >
      {open && (
        <div className="flex flex-col gap-3 p-4">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <div className="text-sm">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

// ----------------------------------------------------------------------------- error boundary

/** Catches render errors in a subtree and shows `fallback` instead of a blank page. */
export class ErrorBoundary extends Component<
  { fallback: (error: Error, reset: () => void) => ReactNode; children: ReactNode; resetKey?: unknown },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  componentDidUpdate(prev: { resetKey?: unknown }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    if (this.state.error) return this.props.fallback(this.state.error, () => this.setState({ error: null }));
    return this.props.children;
  }
}

// ----------------------------------------------------------------------------- files

/** Download text as a file. */
export function downloadText(filename: string, text: string, type = 'application/json') {
  downloadBlob(filename, new Blob([text], { type }));
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A button that opens a file picker and passes the chosen file's text. */
export function FileButton({
  accept = 'application/json,.json',
  onText,
  children,
  size = 'md',
  variant = 'secondary',
}: {
  accept?: string;
  onText: (text: string, name: string) => void;
  children: ReactNode;
  size?: ButtonSize;
  variant?: ButtonVariant;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button size={size} variant={variant} onClick={() => ref.current?.click()}>
        {children}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onText(await f.text(), f.name);
        }}
      />
    </>
  );
}

/** A filename-safe slug of a display name. */
export function fileSlug(s: string, fallback: string): string {
  const x = s
    .normalize('NFKC')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return x || fallback;
}
