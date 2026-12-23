// /guide — quick reference guide for invited players. Made to be understood at a glance:
// pictures of the real controls, a few words each, and the practice draft as the main thing to do.
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { GuideNext, GuideSwitch } from '../components/GuideLink';
import { buttonClass, IconCheck, IconClose, IconCoin, IconDown, IconLink, IconLock, IconPlay, Portrait, StatusIcon } from '../components/ui';
import { useT, type MessageKey, type TFn } from '../i18n';
import { PageShell } from './PageShell';

type Mark = 'yes' | 'no' | 'note';

const ROLES: readonly { id: 'captain' | 'member' | 'duel'; title: MessageKey; points: readonly { mark: Mark; text: MessageKey }[] }[] = [
  {
    id: 'captain',
    title: 'guide.roles.captain.tab',
    points: [
      { mark: 'yes', text: 'guide.roles.captain.1' },
      { mark: 'yes', text: 'guide.roles.captain.3' },
      { mark: 'note', text: 'guide.roles.captain.2' },
    ],
  },
  {
    id: 'member',
    title: 'guide.roles.member.tab',
    points: [
      { mark: 'yes', text: 'guide.roles.member.1' },
      { mark: 'yes', text: 'guide.roles.member.3' },
      { mark: 'no', text: 'guide.roles.member.2' },
    ],
  },
  {
    id: 'duel',
    title: 'guide.roles.duel.tab',
    points: [
      { mark: 'yes', text: 'guide.roles.duel.1' },
      { mark: 'note', text: 'guide.roles.duel.2' },
      { mark: 'no', text: 'guide.roles.duel.3' },
    ],
  },
];

const MODES: readonly { title: MessageKey; body: MessageKey }[] = [
  { title: 'guide.modes.staffed.title', body: 'guide.modes.staffed.body' },
  { title: 'guide.modes.selfService.title', body: 'guide.modes.selfService.body' },
];

const FAQ_ITEMS: readonly { q: MessageKey; a: MessageKey }[] = [
  { q: 'guide.faq.1.q', a: 'guide.faq.1.a' },
  { q: 'guide.faq.2.q', a: 'guide.faq.2.a' },
  { q: 'guide.faq.3.q', a: 'guide.faq.3.a' },
  { q: 'guide.faq.4.q', a: 'guide.faq.4.a' },
  { q: 'guide.faq.5.q', a: 'guide.faq.5.a' },
  { q: 'guide.faq.6.q', a: 'guide.faq.6.a' },
];

export function GuidePage() {
  const t = useT();

  useEffect(() => {
    const prev = document.title;
    document.title = `${t('guide.pageTitle')} — ${t('app.name')}`;
    return () => {
      document.title = prev;
    };
  }, [t]);

  const steps: readonly { title: MessageKey; body: MessageKey; mock: ReactNode }[] = [
    { title: 'guide.flow.1.title', body: 'guide.flow.1.body', mock: <MockJoin t={t} /> },
    { title: 'guide.flow.2.title', body: 'guide.flow.2.body', mock: <MockReady t={t} /> },
    { title: 'guide.flow.3.title', body: 'guide.flow.3.body', mock: <MockBan t={t} /> },
    { title: 'guide.flow.4.title', body: 'guide.flow.4.body', mock: <MockResult t={t} /> },
  ];

  const special: readonly { title: MessageKey; body: MessageKey; icon: ReactNode }[] = [
    { title: 'guide.special.choice.title', body: 'guide.special.choice.body', icon: <IconCoin className="size-5" /> },
    { title: 'guide.special.rights.title', body: 'guide.special.rights.body', icon: <IconLock className="size-5" /> },
    {
      title: 'guide.special.maps.title',
      body: 'guide.special.maps.body',
      icon: (
        <svg viewBox="0 0 16 16" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1.5 4l4-1.5 5 1.5 4-1.5V12l-4 1.5-5-1.5-4 1.5zM5.5 2.5V12M10.5 4v9.5" />
        </svg>
      ),
    },
  ];

  return (
    <PageShell>
      <GuideSwitch current="player" />
      <article className="space-y-8 sm:space-y-10">
        {/* Hero: the practice draft is the main thing to do on this page. */}
        <section className="overflow-hidden rounded-xl border border-accent/60 bg-gradient-to-br from-accent/25 via-surface to-surface p-5 text-center sm:p-8">
          <h1 className="text-xs font-semibold tracking-wider text-muted uppercase">{t('guide.title')}</h1>
          <p className="mt-2 text-2xl font-bold tracking-tight text-balance sm:text-3xl">{t('guide.try.heading')}</p>
          <Link
            to="/tutorial"
            className={buttonClass('primary', 'lg', 'mt-5 !h-14 w-full !rounded-xl !px-6 !text-base !whitespace-normal sm:w-auto sm:!text-lg')}
            data-testid="guide-try-top"
          >
            <IconPlay className="size-5" />
            {t('guide.tryCta')}
          </Link>
          <ul className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-medium text-fg">
            {(['guide.try.time', 'guide.try.bot', 'guide.try.noRoom'] as const).map((k) => (
              <li key={k} className="inline-flex items-center gap-1 rounded-full border border-border bg-bg/60 px-2.5 py-1">
                <IconCheck className="size-3.5 text-pick-text" />
                {t(k)}
              </li>
            ))}
          </ul>
          <p className="mx-auto mt-4 max-w-xl text-sm text-balance text-muted">{t('guide.summary')}</p>
        </section>

        {/* 4-step flow */}
        <section aria-labelledby="guide-flow-h" className="space-y-3">
          <h2 id="guide-flow-h" className="text-lg font-semibold">
            {t('guide.flow.title')}
          </h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.title} className="flex flex-col rounded-lg border border-border bg-surface p-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="text-4xl leading-none font-black text-accent-hover tabular-nums">
                    {i + 1}
                  </span>
                  <h3 className="text-base leading-snug font-bold text-balance break-keep">
                    <span className="sr-only">{i + 1}. </span>
                    {t(s.title)}
                  </h3>
                </div>
                {/* A picture of the real control, not a control: out of the tab order and hidden from assistive tech. */}
                <div
                  aria-hidden
                  inert
                  className="pointer-events-none my-3 flex min-h-32 flex-1 flex-col justify-center rounded-md border border-border bg-bg p-3 select-none"
                >
                  {s.mock}
                </div>
                <p className="text-sm leading-snug text-muted">{t(s.body)}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Roles & room modes */}
        <section aria-labelledby="guide-roles-h" className="space-y-3">
          <h2 id="guide-roles-h" className="text-lg font-semibold">
            {t('guide.roles.title')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {ROLES.map((r) => (
              <div key={r.id} className="rounded-lg border border-border bg-surface p-4" data-testid={`guide-role-${r.id}`}>
                <h3 className="text-sm font-bold">{t(r.title)}</h3>
                <ul className="mt-2.5 space-y-2 text-sm leading-snug">
                  {r.points.map((p) => (
                    <li key={p.text} className="flex items-start gap-2">
                      <MarkIcon mark={p.mark} />
                      <span className={p.mark === 'no' ? 'text-muted' : ''}>{t(p.text)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {MODES.map((m) => (
              <div key={m.title} className="rounded-lg border border-border bg-surface px-4 py-3">
                <dt className="text-sm font-bold">{t(m.title)}</dt>
                <dd className="mt-0.5 text-sm leading-snug text-muted">{t(m.body)}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Special turns */}
        <section aria-labelledby="guide-special-h" className="space-y-3">
          <h2 id="guide-special-h" className="text-lg font-semibold">
            {t('guide.special.title')}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {special.map((item) => (
              <li key={item.title} className="flex items-start gap-3 rounded-lg border border-border bg-surface p-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-fg">{item.icon}</span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold">{t(item.title)}</h3>
                  <p className="mt-0.5 text-sm leading-snug text-muted">{t(item.body)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ: questions only until one is opened */}
        <section aria-labelledby="guide-faq-h" className="space-y-3">
          <h2 id="guide-faq-h" className="text-lg font-semibold">
            {t('guide.faq.title')}
          </h2>
          <div className="divide-y divide-border rounded-lg border border-border bg-surface">
            {FAQ_ITEMS.map((item) => (
              <details key={item.q} className="group" data-testid="guide-faq-item">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">{t(item.q)}</span>
                  <IconDown className="size-4 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-4 pb-3 text-sm leading-snug text-muted">{t(item.a)}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Footer CTA */}
        <section className="flex flex-col items-center gap-3 rounded-xl border border-accent/50 bg-accent/10 p-5 text-center">
          <h2 className="text-lg font-bold">{t('guide.footer.title')}</h2>
          <Link to="/tutorial" className={buttonClass('primary', 'lg', 'w-full !whitespace-normal sm:w-auto')} data-testid="guide-try-bottom">
            <IconPlay />
            {t('guide.tryCta')}
          </Link>
        </section>
        <GuideNext current="player" />
      </article>
    </PageShell>
  );
}

/** Can do / cannot do / worth knowing. The icon's shape differs as well as its color. */
function MarkIcon({ mark }: { mark: Mark }) {
  if (mark === 'yes')
    return (
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-pick/25 text-pick-text">
        <IconCheck className="size-3" />
      </span>
    );
  if (mark === 'no')
    return (
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-ban/25 text-ban">
        <IconClose className="size-3" />
      </span>
    );
  return <StatusIcon tone="info" className="mt-0.5" />;
}

// ----------------------------------------------------------------------------- step pictures
// Look-alikes of the real controls, drawn with spans so nothing in them can be pressed or focused.

const mockPrimary = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-white';
const mockSecondary = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-surface-3 px-3 text-xs font-semibold text-fg';

function MockJoin({ t }: { t: TFn }) {
  return (
    <div className="space-y-2">
      <div className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2 font-mono text-[11px] text-muted">
        <IconLink className="size-3.5 text-team1" />
        <span className="truncate">draft…/r/7Kq2/join#t=…</span>
      </div>
      <div className="flex gap-2">
        <span className="flex h-8 min-w-0 flex-1 items-center rounded-md border border-border-strong bg-bg px-2 text-xs text-faint">
          <span className="truncate">{t('guide.mock.name')}</span>
        </span>
        <span className={mockPrimary}>{t('room.join.submit')}</span>
      </div>
    </div>
  );
}

function MockReady({ t }: { t: TFn }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className={`${mockPrimary} w-full`}>{t('room.claim')}</span>
      <IconDown className="size-4 text-faint" />
      <span className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-pick/60 bg-pick/15 px-3 text-xs font-semibold text-pick-text">
        <IconCheck className="size-3.5" />
        {t('room.ready')}
      </span>
    </div>
  );
}

function MockBan({ t }: { t: TFn }) {
  const killer = t('guide.mock.killer');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2.5">
        <Portrait src={null} name="The Trapper" className="size-12 !border-2 !border-ban" />
        <span className="min-w-0 truncate text-sm font-semibold">{killer}</span>
      </div>
      <span className="inline-flex min-h-8 items-center justify-center rounded-lg bg-ban-strong px-2 py-1 text-center text-xs leading-tight font-semibold text-white">
        {t('room.confirm.ban', { killer })}
      </span>
    </div>
  );
}

function MockResult({ t }: { t: TFn }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {['NU', 'BL', 'SP'].map((m, i) => (
          <div key={m} className="overflow-hidden rounded-md border border-border bg-surface-2">
            <div className={`h-1 ${i === 1 ? 'bg-team2' : 'bg-team1'}`} />
            <div className="flex h-9 items-center justify-center text-xs font-bold text-muted">{m}</div>
            <div className="truncate bg-surface-3 px-1 py-0.5 text-center text-[10px] font-semibold text-muted">{t('room.seq.setTag', { n: i + 1 })}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={`${mockPrimary} min-w-0 flex-1 !px-2`}>
          <span className="truncate">{t('result.image.button')}</span>
        </span>
        <span className={`${mockSecondary} !px-2`}>
          <IconLink className="size-3.5" />
        </span>
      </div>
    </div>
  );
}
