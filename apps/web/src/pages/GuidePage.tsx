// /guide — quick reference guide for invited players.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass, Segmented } from '../components/ui';
import { useT, type MessageKey } from '../i18n';
import { PageShell } from './PageShell';

type RoleTab = 'captain' | 'member' | 'duel';

const FLOW_STEPS: readonly { title: MessageKey; body: MessageKey }[] = [
  { title: 'guide.flow.1.title', body: 'guide.flow.1.body' },
  { title: 'guide.flow.2.title', body: 'guide.flow.2.body' },
  { title: 'guide.flow.3.title', body: 'guide.flow.3.body' },
  { title: 'guide.flow.4.title', body: 'guide.flow.4.body' },
];

const ROLE_POINTS: Record<RoleTab, readonly MessageKey[]> = {
  captain: ['guide.roles.captain.1', 'guide.roles.captain.2', 'guide.roles.captain.3'],
  member: ['guide.roles.member.1', 'guide.roles.member.2', 'guide.roles.member.3'],
  duel: ['guide.roles.duel.1', 'guide.roles.duel.2', 'guide.roles.duel.3'],
};

const SPECIAL_TURNS: readonly { title: MessageKey; body: MessageKey }[] = [
  { title: 'guide.special.choice.title', body: 'guide.special.choice.body' },
  { title: 'guide.special.rights.title', body: 'guide.special.rights.body' },
  { title: 'guide.special.maps.title', body: 'guide.special.maps.body' },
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
  const [role, setRole] = useState<RoleTab>('captain');

  useEffect(() => {
    const prev = document.title;
    document.title = `${t('guide.pageTitle')} — ${t('app.name')}`;
    return () => {
      document.title = prev;
    };
  }, [t]);

  return (
    <PageShell>
      <article className="space-y-8">
        {/* Hero */}
        <section className="rounded-lg border border-border-strong bg-surface p-4 sm:p-6">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('guide.title')}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">{t('guide.summary')}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link to="/tutorial" className={buttonClass('primary', 'lg')} data-testid="guide-try-top">
              {t('guide.tryCta')}
            </Link>
            <span className="text-xs text-muted">{t('guide.tryHint')}</span>
          </div>
        </section>

        {/* 4-step flow */}
        <section aria-labelledby="guide-flow-h" className="space-y-3">
          <h2 id="guide-flow-h" className="text-lg font-semibold">
            {t('guide.flow.title')}
          </h2>
          <ol className="grid gap-3 sm:grid-cols-2">
            {FLOW_STEPS.map((s) => (
              <li key={s.title} className="rounded-lg border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold">{t(s.title)}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(s.body)}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Roles & room modes */}
        <section aria-labelledby="guide-roles-h" className="space-y-3">
          <h2 id="guide-roles-h" className="text-lg font-semibold">
            {t('guide.roles.title')}
          </h2>
          <div className="rounded-lg border border-border bg-surface p-4">
            <Segmented
              label={t('guide.roles.label')}
              value={role}
              onChange={setRole}
              options={[
                { value: 'captain', label: t('guide.roles.captain.tab') },
                { value: 'member', label: t('guide.roles.member.tab') },
                { value: 'duel', label: t('guide.roles.duel.tab') },
              ]}
            />
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted" data-testid={`guide-role-${role}`}>
              {ROLE_POINTS[role].map((k) => (
                <li key={k}>{t(k)}</li>
              ))}
            </ul>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-surface p-4">
              <h3 className="text-sm font-semibold">{t('guide.modes.staffed.title')}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{t('guide.modes.staffed.body')}</p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <h3 className="text-sm font-semibold">{t('guide.modes.selfService.title')}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{t('guide.modes.selfService.body')}</p>
            </div>
          </div>
        </section>

        {/* Special turns */}
        <section aria-labelledby="guide-special-h" className="space-y-3">
          <div>
            <h2 id="guide-special-h" className="text-lg font-semibold">
              {t('guide.special.title')}
            </h2>
            <p className="mt-1 text-sm text-muted">{t('guide.special.intro')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {SPECIAL_TURNS.map((item) => (
              <div key={item.title} className="rounded-lg border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold">{t(item.title)}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(item.body)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="guide-faq-h" className="space-y-3">
          <h2 id="guide-faq-h" className="text-lg font-semibold">
            {t('guide.faq.title')}
          </h2>
          <dl className="divide-y divide-border rounded-lg border border-border bg-surface">
            {FAQ_ITEMS.map((item) => (
              <div key={item.q} className="p-4">
                <dt className="text-sm font-semibold">{t(item.q)}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-muted">{t(item.a)}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Footer CTA */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-accent/50 bg-accent/10 p-4 sm:p-5">
          <div>
            <h2 className="text-base font-semibold">{t('guide.footer.title')}</h2>
            <p className="mt-0.5 text-sm text-muted">{t('guide.footer.body')}</p>
          </div>
          <Link to="/tutorial" className={buttonClass('primary', 'lg')} data-testid="guide-try-bottom">
            {t('guide.tryCta')}
          </Link>
        </section>
      </article>
    </PageShell>
  );
}
