// Room templates: everything needed to create the same kind of room again and again. A template holds
// its own copy of the draft rules and the room settings, plus how to fill in what differs per room
// (the title and, through `config.sideNames`, the sides' names). Instantiating one gives an ordinary
// room request, so a room never depends on the template it came from.
import { z } from 'zod';
import { buildSimpleRuleset } from './engine/presets';
import { ROOM_LIMITS, RoomConfigFieldsSchema, checkSideNames, type RoomConfig } from './roomConfig';
import { LIMITS, RulesetSchema, type Ruleset } from './ruleset';

export const ROOM_TEMPLATE_SCHEMA_VERSION = 1 as const;

/** Also the JSON export format of a template. */
export const RoomTemplateSchema = z.object({
  kind: z.literal('roomTemplate'),
  schemaVersion: z.literal(ROOM_TEMPLATE_SCHEMA_VERSION),
  name: z.string().trim().min(1).max(LIMITS.nameMax),
  /** The title of rooms created from it: `text`, or `text · YYYY-MM-DD`. */
  title: z.object({ text: z.string().trim().min(1).max(ROOM_LIMITS.titleMax), appendDate: z.boolean() }),
  config: RoomConfigFieldsSchema.omit({ title: true }).superRefine(checkSideNames),
  ruleset: RulesetSchema,
});
export type RoomTemplate = z.infer<typeof RoomTemplateSchema>;

/** A local calendar date as YYYY-MM-DD. */
export function localIsoDate(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The room title for `date` (YYYY-MM-DD). The text is shortened if the date would not fit. */
export function templateRoomTitle(title: RoomTemplate['title'], date: string): string {
  if (!title.appendDate) return title.text;
  const suffix = ` · ${date}`;
  const chars = [...title.text];
  while (chars.join('').length + suffix.length > ROOM_LIMITS.titleMax) chars.pop();
  return chars.join('').trimEnd() + suffix;
}

/** The settings and rules of a new room. Copies: changing them never affects the template. */
export function instantiateTemplate(t: RoomTemplate, date: string): { config: RoomConfig; ruleset: Ruleset } {
  return {
    config: { ...structuredClone(t.config), title: templateRoomTitle(t.title, date) },
    ruleset: structuredClone(t.ruleset),
  };
}

// ----------------------------------------------------------------------------- built-in templates

const DUEL_POOL = [
  'the-blight',
  'the-cannibal',
  'the-clown',
  'the-demogorgon',
  'the-doctor',
  'the-hillbilly',
  'the-mastermind',
  'the-nightmare',
  'the-pig',
  'the-trapper',
  'the-wraith',
];

const TEAM_POOL = [
  'the-artist',
  'the-blight',
  'the-cannibal',
  'the-cenobite',
  'the-clown',
  'the-dark-lord',
  'the-demogorgon',
  'the-doctor',
  'the-dredge',
  'the-ghost-face',
  'the-ghoul',
  'the-good-guy',
  'the-hillbilly',
  'the-krasue',
  'the-lich',
  'the-mastermind',
  'the-nightmare',
  'the-nurse',
  'the-oni',
  'the-pig',
  'the-slasher',
  'the-spirit',
  'the-twins',
  'the-unknown',
  'the-wraith',
];

/**
 * Best of 3: a coin toss, alternating bans, 1 pick each, then bans until one killer is left for set 3.
 * No maps, starting sides or timer.
 */
function builtInRuleset(name: string, pool: string[], bansPerTeam: number): Ruleset {
  const r = buildSimpleRuleset({ name, pool, bansPerTeam, setCount: 3, order: 'alternating' });
  return { ...r, sides: r.sides.map(() => ({ type: 'none' as const })) };
}

function builtIn(
  name: string,
  rules: { pool: string[]; bansPerTeam: number },
  config: Pick<RoomTemplate['config'], 'sideNames' | 'joinMode' | 'maxTeamMembers'>,
  titleText = name,
): RoomTemplate {
  return {
    kind: 'roomTemplate',
    schemaVersion: ROOM_TEMPLATE_SCHEMA_VERSION,
    name,
    title: { text: titleText, appendDate: true },
    config: {
      teamNames: ['', ''],
      mode: 'selfService',
      startMode: 'auto',
      captainGraceSec: ROOM_LIMITS.captainGraceDefaultSec,
      ...config,
    },
    ruleset: builtInRuleset(name, rules.pool, rules.bansPerTeam),
  };
}

/** Offered to everyone on the home page. Ids never collide with saved entries' ids. */
export const BUILT_IN_TEMPLATES: readonly { id: string; template: RoomTemplate }[] = [
  {
    id: 'builtin-1v1',
    template: builtIn(
      '1v1',
      { pool: DUEL_POOL, bansPerTeam: 3 },
      { sideNames: 'player', joinMode: 'open', maxTeamMembers: 1 },
      '1v1 Draft',
    ),
  },
  {
    id: 'builtin-team',
    template: builtIn('Team vs Team', { pool: TEAM_POOL, bansPerTeam: 5 }, { sideNames: 'captain', joinMode: 'perTeam', maxTeamMembers: 8 }),
  },
];
