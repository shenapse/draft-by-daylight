import { useRef } from 'react';
import { ROOM_LIMITS, sideNamesOf, type RoomConfig, type SideNames } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Checkbox, Field, IconLock, NumberInput, Notice, RadioCards, Section, Segmented, TextInput } from '../../components/ui';
import { useT } from '../../i18n';
import { fieldAnchor, sectionAnchor, useEditor } from '../context';
import { TitleExample } from '../TemplateSaveDialog';

export function RoomSection() {
  const t = useT();
  const { state, update, mode, roomIssues: issues, touch } = useEditor();
  const c = state.config;
  const set = (patch: Partial<RoomConfig>) => update((s) => ({ ...s, config: { ...s.config, ...patch } }));
  const has = (f: string) => issues.some((i) => i.field === f);
  const required = t('editor.room.required');
  const limit = c.maxTeamMembers ?? null;
  const names = sideNamesOf(c);
  const byPlayer = names === 'player';
  const appendDate = state.template?.appendDate ?? true;
  // Naming sides after players fixes the team size at 1: the previous size comes back with another choice.
  const sizeBefore = useRef<{ max: number | null } | null>(null);
  const setNames = (v: SideNames) => {
    if (v === 'player') {
      sizeBefore.current = { max: limit };
      set({ sideNames: v, maxTeamMembers: 1 });
    } else set({ sideNames: v, ...(byPlayer && sizeBefore.current ? { maxTeamMembers: sizeBefore.current.max } : {}) });
  };

  return (
    <Section id={sectionAnchor('room')} title={t('editor.sec.room')} description={<>{t('editor.room.desc')} <GuideLink to="room">{t('guide.link.room')}</GuideLink></>}>
      <div className="grid gap-3">
        <Field
          label={t(mode === 'template' ? 'editor.template.titleText' : 'editor.room.roomTitle')}
          hint={mode === 'template' ? t('editor.template.titleHint') : undefined}
          error={has('title') ? required : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={`${id}`}
              aria-describedby={describedBy}
              invalid={invalid}
              value={c.title}
              maxLength={ROOM_LIMITS.titleMax}
              placeholder={t('editor.room.roomTitlePh')}
              onChange={(e) => {
                touch('title');
                set({ title: e.target.value });
              }}
              onBlur={() => touch('title')}
              data-anchor={fieldAnchor('title')}
            />
          )}
        </Field>
        {mode === 'template' && (
          <div className="grid gap-1">
            <Checkbox
              label={t('editor.template.appendDate')}
              checked={appendDate}
              onChange={(v) => update((s) => ({ ...s, template: { name: s.template?.name ?? '', appendDate: v } }))}
            />
            <p className="text-xs text-muted" aria-live="polite">
              <TitleExample text={c.title} appendDate={appendDate} fallback={state.template?.name || t('editor.template.name')} />
            </p>
          </div>
        )}

        <RadioCards<SideNames>
          legend={t('editor.room.sideNames')}
          columns={1}
          value={names}
          onChange={setNames}
          options={[
            { value: 'fixed', label: t('editor.room.sideNames.fixed'), description: t('editor.room.sideNames.fixedDesc') },
            { value: 'captain', label: t('editor.room.sideNames.captain'), description: t('editor.room.sideNames.captainDesc') },
            { value: 'player', label: t('editor.room.sideNames.player'), description: t('editor.room.sideNames.playerDesc') },
          ]}
        />
        {!byPlayer && (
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
                hint={names === 'captain' ? t('editor.room.teamNameOptional') : undefined}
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
                      touch(i === 0 ? 'team1' : 'team2');
                      set({ teamNames: names });
                    }}
                    onBlur={() => touch(i === 0 ? 'team1' : 'team2')}
                    data-anchor={fieldAnchor(i === 0 ? 'team1' : 'team2')}
                  />
                )}
              </Field>
            ))}
          </div>
        )}
        {has('teamsSame') && <Notice tone="warn">{t('editor.room.teamsSame')}</Notice>}

        {mode !== 'edit' ? (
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
      </div>
    </Section>
  );
}

/** How people join and how the draft starts: the defaults suit a first room. */
export function RoomOptionsSection() {
  const t = useT();
  const { state, update } = useEditor();
  const c = state.config;
  const set = (patch: Partial<RoomConfig>) => update((s) => ({ ...s, config: { ...s.config, ...patch } }));
  const limit = c.maxTeamMembers ?? null;
  const byPlayer = sideNamesOf(c) === 'player';

  return (
    <Section id={sectionAnchor('options')} title={t('editor.sec.options')} description={<GuideLink to="join">{t('guide.link.join')}</GuideLink>}>
      <div className="grid gap-3">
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
            { value: 'perTeam', label: t('editor.room.joinPerTeam'), description: t(byPlayer ? 'editor.room.joinPerPlayerDesc' : 'editor.room.joinPerTeamDesc') },
            { value: 'open', label: t('editor.room.joinOpen'), description: t(byPlayer ? 'editor.room.joinOpenPlayerDesc' : 'editor.room.joinOpenDesc') },
          ]}
        />

        <div>
          <p className="mb-1 text-xs font-medium text-muted">{t('editor.room.teamSize')}</p>
          {byPlayer ? (
            <p className="flex items-start gap-2 rounded-md border border-border bg-surface-2 p-2.5 text-sm">
              <IconLock className="mt-0.5 size-4 text-muted" />
              <span>{t('editor.room.teamSizeLocked')}</span>
            </p>
          ) : (
            <>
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
            </>
          )}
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
