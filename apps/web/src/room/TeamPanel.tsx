import { actingTeams, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { describeRight, killerName, rightsBlock } from './describe';
import { ClaimCaptain, MemberList } from './Members';
import { Portrait, TeamName, teamIdx } from './ui';

/** One side of the live draft: team, members, its bans and picks, rights it holds. */
export function TeamPanel({ slot, className = '' }: { slot: TeamSlot; className?: string }) {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  const team = view.teams[teamIdx(slot)];
  const draft = view.draft;
  const members = view.participants.filter((p) => p.role === 'member' && p.team === slot);
  const acting = actingTeams(draft?.pending ?? null).includes(slot) && view.status === 'drafting';
  const bans = draft?.bans.filter((b) => b.by === slot) ?? [];
  const picks = draft?.sets.filter((s) => s.killer && s.pickedBy === slot) ?? [];
  const held = draft
    ? Object.values(draft.rights).flatMap((r) => {
        const b = rightsBlock(view.ruleset, r.blockId);
        return b ? r.holders.flatMap((h, i) => (h === slot ? [describeRight(d, b.rights[i as 0 | 1])] : [])) : [];
      })
    : [];
  const color = slot === 'team1' ? 'border-team1' : 'border-team2';
  return (
    <section
      aria-label={team.name}
      className={`flex min-h-0 flex-col gap-2 overflow-y-auto rounded-lg border bg-surface p-2.5 ${acting ? `${color} shadow-[0_0_0_1px] ${slot === 'team1' ? 'shadow-team1' : 'shadow-team2'}` : 'border-border'} ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TeamName slot={slot} names={m.teamNames} className="min-w-0 max-w-full text-base" />
        {m.myTeam === slot && <span className="shrink-0 rounded bg-surface-3 px-1 text-[11px] text-muted">{t('room.yourTeam')}</span>}
        {acting && (
          <span className={`ml-auto shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold text-black ${slot === 'team1' ? 'bg-team1' : 'bg-team2'}`}>
            <span aria-hidden>▶ </span>
            {t('room.acting')}
          </span>
        )}
      </div>
      <MemberList members={members} captainId={team.captainId} compact />
      <ClaimCaptain slot={slot} />
      {held.length > 0 && (
        <div>
          <h3 className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t('room.rightsHeld')}</h3>
          <ul className="text-xs">
            {held.map((h, i) => (
              <li key={i}>★ {h}</li>
            ))}
          </ul>
        </div>
      )}
      {draft && (
        <>
          <div>
            <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-ban uppercase">
              <span aria-hidden>✕ </span>
              {t('room.bansCount', { n: bans.length })}
            </h3>
            {bans.length ? (
              <ul className="grid grid-cols-2 gap-1">
                {bans.map((b) => (
                  <li key={b.killer} className="flex min-w-0 items-center gap-1 rounded bg-surface-2 p-0.5 pr-1 text-xs">
                    <Portrait roster={m.roster} slug={b.killer} lang={d.lang} className="size-6 opacity-70 grayscale" />
                    <span className="truncate text-muted line-through decoration-ban/70">{killerName(d, b.killer)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-faint">—</p>
            )}
          </div>
          <div>
            <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-pick uppercase">
              <span aria-hidden>✓ </span>
              {t('room.picksCount', { n: picks.length })}
            </h3>
            {picks.length ? (
              <ul className="space-y-1">
                {picks.map((s) => (
                  <li key={s.index} className="flex min-w-0 items-center gap-1.5 rounded bg-surface-2 p-1 text-sm">
                    <Portrait roster={m.roster} slug={s.killer!} lang={d.lang} className="size-8" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{killerName(d, s.killer!)}</span>
                      <span className="block text-xs text-muted">{t('room.setN', { n: s.index + 1 })}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-faint">—</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
