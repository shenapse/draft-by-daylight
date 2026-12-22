import { describe, expect, it } from 'vitest';
import rosterJson from '../src/roster.json';
import {
  BUILT_IN_TEMPLATES,
  CreateRoomRequestSchema,
  LIFETIME_MS,
  ROOM_LIMITS,
  RoomConfigSchema,
  RoomTemplateSchema,
  currentTeamNames,
  instantiateTemplate,
  localIsoDate,
  previewRuleset,
  savedLifetimeMs,
  templateRoomTitle,
  validateRuleset,
  type RoomConfig,
  type Roster,
} from '../src';

const roster = rosterJson as unknown as Roster;
const DATE = '2026-12-19';
const base: RoomConfig = { title: 'Cup', teamNames: ['Alpha', 'Bravo'], mode: 'staffed', startMode: 'auto', joinMode: 'perTeam', captainGraceSec: 60 };
const ok = (c: unknown) => RoomConfigSchema.safeParse(c).success;

describe('side names', () => {
  it('keeps rooms from before the setting valid, with fixed names required', () => {
    expect(ok(base)).toBe(true);
    expect(ok({ ...base, teamNames: ['Alpha', ' '] })).toBe(false);
    expect(ok({ ...base, sideNames: 'fixed', teamNames: ['', 'Bravo'] })).toBe(false);
  });

  it('lets captains name teams later', () => {
    expect(ok({ ...base, sideNames: 'captain', teamNames: ['', ''] })).toBe(true);
  });

  it('names sides after players only with one member per side', () => {
    const c = { ...base, sideNames: 'player', teamNames: ['', ''] };
    expect(ok(c)).toBe(false);
    expect(ok({ ...c, maxTeamMembers: 4 })).toBe(false);
    expect(ok({ ...c, maxTeamMembers: 1 })).toBe(true);
  });

  it('resolves the current names', () => {
    expect(currentTeamNames(base, ['Ann', 'Bob'])).toEqual(['Alpha', 'Bravo']);
    expect(currentTeamNames({ ...base, sideNames: 'captain', teamNames: ['', 'Owls'] }, ['Ann', 'Bob'])).toEqual(['', 'Owls']);
    expect(currentTeamNames({ ...base, sideNames: 'player' }, ['Ann', null])).toEqual(['Ann', '']);
  });
});

describe('room templates', () => {
  it.each(BUILT_IN_TEMPLATES)('built-in $id is valid and gives a complete best of 3', ({ template }) => {
    expect(RoomTemplateSchema.safeParse(template).success).toBe(true);
    expect(validateRuleset(template.ruleset, roster)).toEqual([]);
    const p = previewRuleset(template.ruleset);
    expect(p).toMatchObject({ setsProduced: 3, remainingAtEnd: 0 });
    const steps = template.ruleset.blocks.flatMap((b) => (b.type === 'phase' ? b.steps.map((s) => s.type) : []));
    const [bansEach, lateBansEach] = template.name === '1v1' ? [3, 1] : [5, 6];
    expect(steps).toEqual([...Array(2 * bansEach).fill('ban'), 'pick', 'pick', ...Array(2 * lateBansEach).fill('ban'), 'lastKiller']);
    expect(CreateRoomRequestSchema.safeParse({ ...instantiateTemplate(template, DATE), turnstileToken: 'x' }).success).toBe(true);
  });

  it('builds the title, shortening it to fit the date', () => {
    expect(templateRoomTitle({ text: 'Scrim', appendDate: false }, DATE)).toBe('Scrim');
    expect(templateRoomTitle({ text: 'Scrim', appendDate: true }, DATE)).toBe('Scrim · 2026-12-19');
    for (const text of ['x'.repeat(ROOM_LIMITS.titleMax), '🔪'.repeat(ROOM_LIMITS.titleMax / 2)]) {
      const t = templateRoomTitle({ text, appendDate: true }, DATE);
      expect(t.length).toBeLessThanOrEqual(ROOM_LIMITS.titleMax);
      expect(t.endsWith(' · 2026-12-19')).toBe(true);
      expect(encodeURIComponent(t)).toContain('2026-12-19'); // throws on half an emoji
    }
  });

  it('titles built-in rooms', () => {
    expect(BUILT_IN_TEMPLATES.map(({ template }) => instantiateTemplate(template, DATE).config.title)).toEqual([
      '1v1 Draft · 2026-12-19',
      'Team vs Team · 2026-12-19',
    ]);
  });

  it('gives rooms their own copy', () => {
    const { template } = BUILT_IN_TEMPLATES[0]!;
    const room = instantiateTemplate(template, DATE);
    room.ruleset.pool.pop();
    room.config.teamNames[0] = 'changed';
    expect(template.ruleset.pool).toHaveLength(11);
    expect(template.config.teamNames[0]).toBe('');
  });

  it('formats the local date', () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('keeps templates longer than other saved items', () => {
    expect(savedLifetimeMs('template')).toBe(30 * 24 * 3600_000);
    expect(savedLifetimeMs('ruleset')).toBe(LIFETIME_MS.savedConfig);
  });
});
