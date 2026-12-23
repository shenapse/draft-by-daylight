// A draft drawn stage by stage: who acts, in what order, and how many killers are left.
import { localName, type DraftPlanStep, type SimpleDraftPlan } from '@pb/core';
import { cx, IconCheck, IconClose, IconCoin, Portrait } from '../components/ui';
import { useI18n } from '../i18n';
import { rosterIndex } from '../lib/roster';
import type { OrganizerContent } from './content';

/** `killers`: an example of what each step takes, in order. */
export function DraftFlow({ plan, c, killers }: { plan: SimpleDraftPlan; c: OrganizerContent; killers?: readonly string[] }) {
  const f = c.flow;
  return (
    <div>
      <ol className="grid gap-2">
        <li className="flex items-center gap-3 rounded-md border border-border bg-bg/40 px-3 py-2">
          <IconCoin className="size-5 text-warn" />
          <p className="text-sm">
            <span className="font-semibold">{f.toss}</span> <span className="text-xs text-muted">{f.tossBody}</span>
          </p>
        </li>
        {plan.stages.map((s, i) => (
          <li key={i} className="rounded-md border border-border bg-bg/40 p-2.5 sm:px-3" data-testid={`flow-${s.kind}`}>
            <p className="mb-2 flex flex-wrap items-baseline gap-x-3 text-sm">
              <span className="font-semibold">{f.stage[s.kind]}</span>
              <span className="text-xs text-muted">{s.kind === 'last' ? f.auto : f.counts(s.first, s.second)}</span>
              {s.kind !== 'last' && <span className="ml-auto text-xs text-muted tabular-nums">{f.left(s.remainingBefore, s.remainingAfter)}</span>}
            </p>
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-1.5">
              {s.steps.map((x) => (
                <StepTile key={x.n} step={x} c={c} killer={killers?.[x.n - 1]} />
              ))}
            </ol>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-faint">{f.legend}</p>
    </div>
  );
}

function StepTile({ step: s, c, killer }: { step: DraftPlanStep; c: OrganizerContent; killer?: string }) {
  const { t, lang } = useI18n();
  const k = killer ? rosterIndex.killer(killer) : undefined;
  const ban = s.kind === 'ban';
  return (
    <li
      className={cx(
        'flex min-w-0 flex-col items-center gap-0.5 rounded border border-t-4 border-border bg-surface px-1 py-1.5 text-center',
        s.role === 'first' ? 'border-t-team1' : s.role === 'second' ? 'border-t-team2' : 'border-t-faint',
      )}
    >
      <span className="text-[11px] leading-4 text-muted tabular-nums">
        {s.n}
        {s.role && <span className={cx('ml-1 font-semibold', s.role === 'first' ? 'text-team1' : 'text-team2')}>{t(`editor.role.${s.role}`)}</span>}
      </span>
      {k && (
        <>
          <Portrait src={k.icon ?? k.portrait} name={k.name} className="size-10" dimmed={ban} />
          <span className="w-full truncate text-[11px] leading-4" title={localName(k, lang)}>
            {localName(k, lang)}
          </span>
        </>
      )}
      <span className={cx('inline-flex items-center gap-0.5 text-xs font-semibold', ban ? 'text-mark-ban' : 'text-mark-pick')}>
        {ban ? <IconClose className="size-3.5" /> : <IconCheck className="size-3.5" />}
        {s.setIndex !== undefined ? c.flow.set(s.setIndex + 1) : t('editor.pv.tagBan')}
      </span>
      {ban && <span className="text-[11px] leading-4 text-muted tabular-nums">{c.flow.leftShort(s.remainingAfter)}</span>}
    </li>
  );
}
