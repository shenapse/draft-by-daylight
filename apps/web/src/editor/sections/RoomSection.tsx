import { ROOM_LIMITS, type RoomConfig } from '@pb/core';
import { Field, IconLock, NumberInput, Notice, RadioCards, Section, Segmented, TextInput } from '../../components/ui';
import { useT } from '../../i18n';
import { sectionAnchor, useEditor } from '../context';
import { configIssues } from '../model';

export function RoomSection() {
  const t = useT();
  const { state, update, mode } = useEditor();
  const c = state.config;
  const set = (patch: Partial<RoomConfig>) => update((s) => ({ ...s, config: { ...s.config, ...patch } }));
  const issues = configIssues(c);
  const has = (f: string) => issues.some((i) => i.field === f);
  const required = t('editor.room.required');
  const limit = c.maxTeamMembers ?? null;

  return (
    <Section id={sectionAnchor('room')} title={t('editor.sec.room')} description={t('editor.room.desc')}>
      <div className="grid gap-3">
        <Field label={t('editor.room.roomTitle')} error={has('title') ? required : undefined}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={`${id}`}
              aria-describedby={describedBy}
              invalid={invalid}
              value={c.title}
              maxLength={ROOM_LIMITS.titleMax}
              placeholder={t('editor.room.roomTitlePh')}
              onChange={(e) => set({ title: e.target.value })}
              data-anchor="title"
            />
          )}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {([0, 1] as const).map((i) => (
            <Field
              key={i}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`inline-block h-3 w-1 rounded-sm ${i === 0 ? 'bg-team1' : 'bg-team2'}`} />
                  {t(i === 0 ? 'editor.room.team1' : 'editor.room.team2')}
                </span>
              }
              error={has(i === 0 ? 'team1' : 'team2') ? required : undefined}
            >
              {({ id, describedBy, invalid }) => (
                <TextInput
                  id={id}
                  aria-describedby={describedBy}
                  invalid={invalid}
                  value={c.teamNames[i]}
                  maxLength={ROOM_LIMITS.teamNameMax}
                  placeholder={t(i === 0 ? 'editor.team1' : 'editor.team2')}
                  onChange={(e) => {
                    const names: [string, string] = [...c.teamNames];
                    names[i] = e.target.value;
                    set({ teamNames: names });
                  }}
                />
              )}
            </Field>
          ))}
        </div>
        {has('teamsSame') && <Notice tone="warn">{t('editor.room.teamsSame')}</Notice>}

        {mode === 'create' ? (
          <RadioCards
            legend={t('editor.room.mode')}
            value={c.mode}
            onChange={(v) => set({ mode: v, startMode: v === 'selfService' ? 'auto' : c.startMode })}
            options={[
              { value: 'staffed', label: t('editor.room.staffed'), description: t('editor.room.staffedDesc') },
              { value: 'selfService', label: t('editor.room.selfService'), description: t('editor.room.selfServiceDesc') },
            ]}
          />
        ) : (
          <div>
            <p className="mb-1 text-xs font-medium text-muted">{t('editor.room.mode')}</p>
            <p className="flex items-start gap-2 rounded-md border border-border bg-surface-2 p-2.5 text-sm">
              <IconLock className="mt-0.5 size-4 text-muted" />
              <span>
                <span className="font-medium">{t(c.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService')}</span>
                <span className="block text-xs text-muted">{t('editor.room.modeFixed')}</span>
              </span>
            </p>
          </div>
        )}

        {c.mode === 'staffed' ? (
          <RadioCards
            legend={t('editor.room.startMode')}
            value={c.startMode}
            onChange={(v) => set({ startMode: v })}
            options={[
              { value: 'auto', label: t('editor.room.startAuto'), description: t('editor.room.startAutoDesc') },
              { value: 'staff', label: t('editor.room.startStaff'), description: t('editor.room.startStaffDesc') },
            ]}
          />
        ) : (
          <div>
            <p className="mb-1 text-xs font-medium text-muted">{t('editor.room.startMode')}</p>
            <p className="text-sm text-muted">{t('editor.room.startSelf')}</p>
          </div>
        )}

        <RadioCards
          legend={t('editor.room.joinMode')}
          value={c.joinMode}
          onChange={(v) => set({ joinMode: v })}
          options={[
            { value: 'perTeam', label: t('editor.room.joinPerTeam'), description: t('editor.room.joinPerTeamDesc') },
            { value: 'open', label: t('editor.room.joinOpen'), description: t('editor.room.joinOpenDesc') },
          ]}
        />

        <div>
          <p className="mb-1 text-xs font-medium text-muted">{t('editor.room.teamSize')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented<'off' | 'on'>
              label={t('editor.room.teamSize')}
              value={limit === null ? 'off' : 'on'}
              onChange={(v) => set({ maxTeamMembers: v === 'off' ? null : 1 })}
              options={[
                { value: 'off', label: t('editor.room.teamSizeOff') },
                { value: 'on', label: t('editor.room.teamSizeOn') },
              ]}
            />
            {limit !== null && (
              <label className="flex items-center gap-2 text-sm">
                <NumberInput
                  aria-label={t('editor.room.teamSizeMax')}
                  className="w-20"
                  value={limit}
                  min={1}
                  max={ROOM_LIMITS.maxMembers}
                  onValue={(n) => set({ maxTeamMembers: n })}
                />
                <span className="text-muted">{t('editor.unit.membersPerTeam')}</span>
              </label>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            {limit === 1 ? t('editor.room.teamSizeSolo') : t('editor.room.teamSizeHint', { max: ROOM_LIMITS.maxMembers })}
          </p>
        </div>

        <Field
          label={t('editor.room.grace')}
          hint={t('editor.room.graceHint', { min: ROOM_LIMITS.captainGraceMinSec, max: ROOM_LIMITS.captainGraceMaxSec })}
          className="max-w-xs"
        >
          {({ id, describedBy }) => (
            <div className="flex items-center gap-2">
              <NumberInput
                id={id}
                aria-describedby={describedBy}
                className="w-24"
                value={c.captainGraceSec}
                min={ROOM_LIMITS.captainGraceMinSec}
                max={ROOM_LIMITS.captainGraceMaxSec}
                onValue={(n) => set({ captainGraceSec: n })}
              />
              <span className="text-sm text-muted">{t('editor.unit.sec')}</span>
            </div>
          )}
        </Field>
      </div>
    </Section>
  );
}
