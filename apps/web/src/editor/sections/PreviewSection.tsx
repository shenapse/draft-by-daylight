import { Fragment, useMemo } from 'react';
import { stepSource, type Block, type PreviewItem, type TeamSlot } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Notice, Section, StatusIcon, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { sectionAnchor, useEditor } from '../context';
import { actorTeam, actorText, previewActionText, rightText, type DescribeCtx } from '../describe';
import { staticFirstTeam } from '../model';

function kindTone(k: PreviewItem['kind']): string {
  if (k === 'ban' || k === 'randomBan' || k === 'mapBan') return 'border-l-ban';
  if (k === 'pick' || k === 'lastKiller' || k === 'mapPick') return 'border-l-pick';
  return 'border-l-border-strong';
}

/** A goSecond right makes its holder Second: say so instead of "is First". */
function secondByRight(it: PreviewItem, blocks: readonly Block[]): boolean {
  if (it.kind !== 'firstFixed' || it.actor.type !== 'dynamic' || it.actor.desc !== 'rightHolder' || !it.blockId) return false;
  for (const b of blocks) if (b.type === 'rights') for (const r of b.rights) if (r.phaseId === it.blockId) return r.kind === 'goSecond';
  return false;
}

function KindTag({ kind }: { kind: PreviewItem['kind'] }) {
  const { t } = useI18n();
  const ban = kind === 'ban' || kind === 'randomBan' || kind === 'mapBan';
  const pick = kind === 'pick' || kind === 'lastKiller' || kind === 'mapPick';
  if (!ban && !pick) return null;
  return (
    <span className={cx('rounded px-1 py-px text-[10px] font-bold tracking-wide uppercase', ban ? 'bg-ban/15 text-ban' : 'bg-pick/15 text-pick')}>
      {t(ban ? 'editor.pv.tagBan' : 'editor.pv.tagPick')}
    </span>
  );
}

export function PreviewSection() {
  const { t, lang } = useI18n();
  const { ruleset, preview, teamName, blockName } = useEditor();
  const c: DescribeCtx = { t, lang, teamName, blockName };
  const firstTeamOf = useMemo(() => (id: string) => staticFirstTeam(ruleset.blocks, id), [ruleset.blocks]);

  if (!preview.ok)
    return (
      <Section id={sectionAnchor('preview')} title={t('editor.sec.preview')}>
        <Notice tone="error">{t('editor.engineUnavailable')}</Notice>
      </Section>
    );

  const p = preview.value;
  const setsOk = p.setsProduced === ruleset.setCount;
  let lastBlock: string | undefined;

  return (
    <Section
      id={sectionAnchor('preview')}
      title={t('editor.sec.preview')}
      description={<>{t('editor.pv.desc')} <GuideLink to="check-preview">{t('guide.link.preview')}</GuideLink></>}
    >
      <dl className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className={cx('rounded-md border bg-bg/40 px-3 py-2', setsOk ? 'border-border' : 'border-ban/60')}>
          <dt className="text-xs text-muted">{t('editor.pv.sets')}</dt>
          <dd className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
            <StatusIcon tone={setsOk ? 'ok' : 'error'} />
            {t('editor.pv.setsValue', { produced: p.setsProduced, expected: ruleset.setCount })}
          </dd>
        </div>
        <div className="rounded-md border border-border bg-bg/40 px-3 py-2">
          <dt className="text-xs text-muted">{t('editor.pv.left')}</dt>
          <dd className="text-lg font-semibold tabular-nums">{p.remainingAtEnd}</dd>
        </div>
        <div className="rounded-md border border-border bg-bg/40 px-3 py-2">
          <dt className="text-xs text-muted">{t('editor.pv.items')}</dt>
          <dd className="text-lg font-semibold tabular-nums">{p.items.length}</dd>
        </div>
      </dl>

      {p.items.length === 0 ? (
        <p className="text-sm text-muted">{t('editor.pv.empty')}</p>
      ) : (
        <ol className="grid gap-px overflow-hidden rounded-md border border-border bg-border text-sm">
          <li className="hidden grid-cols-[2.5rem_minmax(0,14rem)_1fr_5rem] gap-2 bg-surface-2 px-2 py-1 text-xs font-medium text-muted sm:grid" aria-hidden="true">
            <span>#</span>
            <span>{t('editor.pv.who')}</span>
            <span>{t('editor.pv.action')}</span>
            <span className="text-right">{t('editor.pv.remaining')}</span>
          </li>
          {p.items.map((it, i) => {
            const isMap = it.kind === 'mapBan' || it.kind === 'mapPick';
            const group = it.blockId ?? (isMap ? ':maps' : ':sides');
            const header =
              group !== lastBlock ? (
                <li className="bg-surface-3 px-2 py-1 text-xs font-semibold">
                  {it.blockId ? blockName(it.blockId) : t(isMap ? 'editor.sec.maps' : 'editor.pv.sides')}
                </li>
              ) : null;
            lastBlock = group;
            const phase = ruleset.blocks.find((b) => b.id === it.blockId);
            const at = phase?.type === 'phase' && phase.repeat && phase.repeat.times > 1 && it.stepIndex !== undefined ? stepSource(phase, it.stepIndex) : null;
            const round =
              phase?.type === 'phase' && at?.step === 0 ? (
                <li className="bg-surface-2 px-2 py-0.5 text-xs text-muted">{t('editor.pv.round', { n: at.run + 1, of: phase.repeat!.times })}</li>
              ) : null;
            const team: TeamSlot | null = actorTeam(it.actor, firstTeamOf);
            const rights =
              it.kind === 'rights' && it.blockId ? ruleset.blocks.find((b) => b.id === it.blockId && b.type === 'rights') : undefined;
            return (
              <Fragment key={i}>
                {header}
                {round}
                <li className={cx('grid grid-cols-[2.5rem_1fr_auto] gap-x-2 gap-y-0.5 border-l-4 bg-surface px-2 py-1.5 sm:grid-cols-[2.5rem_minmax(0,14rem)_1fr_5rem]', kindTone(it.kind))}>
                  <span className="row-span-2 text-xs text-faint tabular-nums sm:row-span-1">{i + 1}</span>
                  <span className="flex min-w-0 items-center gap-1.5 font-medium">
                    <span
                      aria-hidden="true"
                      className={cx('inline-block size-2 shrink-0 rounded-full', team === 'team1' ? 'bg-team1' : team === 'team2' ? 'bg-team2' : 'bg-faint')}
                    />
                    <span className="truncate" title={actorText(it.actor, c, firstTeamOf)}>
                      {actorText(it.actor, c, firstTeamOf)}
                    </span>
                  </span>
                  <span className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-1.5 sm:col-start-auto sm:row-start-auto">
                    <KindTag kind={it.kind} />
                    {secondByRight(it, ruleset.blocks) ? t('editor.pv.secondFixed', { phase: blockName(it.blockId!) }) : previewActionText(it, c)}
                    {it.conditional && it.mapCounts && (
                      <span className="text-xs text-muted">{t('editor.pv.mapCounts', { counts: it.mapCounts.join(t('room.list.sep')) })}</span>
                    )}
                    {rights?.type === 'rights' && (
                      <span className="text-xs text-muted">
                        ({rightText(rights.rights[0], c)} / {rightText(rights.rights[1], c)})
                      </span>
                    )}
                  </span>
                  <span className="row-span-2 text-right text-xs text-muted tabular-nums sm:row-span-1">
                    {t('editor.pv.leftN', { n: it.remainingAfter })}
                  </span>
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
    </Section>
  );
}
