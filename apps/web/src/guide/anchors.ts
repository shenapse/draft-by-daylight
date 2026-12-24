// The guides by purpose, their chapters, and the places inside them that other pages link to.
// The player guide (/guide) is one short page without chapters.
export type GuideId = 'player' | 'room' | 'organizer';

/** Creating and setting up a room: one chapter per part of the screens, whatever the room is for. */
export const ROOM_CHAPTERS = [
  { id: 'overview', parts: ['overview-model', 'overview-life'] },
  { id: 'create', parts: ['create-template', 'create-custom', 'create-direct'] },
  { id: 'room', parts: ['room-type', 'room-title', 'room-names'] },
  { id: 'join', parts: ['join-start', 'join-invite', 'join-size', 'join-grace'] },
  { id: 'pool', parts: ['pool-killers', 'pool-maps', 'pool-map-draft'] },
  { id: 'simple', parts: ['simple-settings', 'simple-math', 'simple-order', 'simple-try'] },
  { id: 'custom', parts: ['custom-blocks', 'custom-first', 'custom-steps', 'custom-repeat', 'custom-rights'] },
  { id: 'sides', parts: ['sides-sets', 'sides-rules'] },
  { id: 'timer', parts: ['timer-default', 'timer-zero'] },
  { id: 'check', parts: ['check-preview', 'check-errors'] },
  { id: 'save', parts: ['save-units', 'save-places', 'save-json'] },
  { id: 'live', parts: ['live-invite', 'live-lobby', 'live-powers', 'live-staff', 'live-fix', 'live-result'] },
] as const;

/** Running an event: what to decide, finished setups, and the day itself. */
export const ORGANIZER_CHAPTERS = [
  { id: 'plan', parts: ['plan-tool', 'plan-order'] },
  { id: 'example', parts: ['example-1v1', 'example-quick', 'example-groups', 'example-final', 'example-stream'] },
  { id: 'design', parts: ['design-presets', 'design-pool', 'design-ban', 'design-order', 'design-first', 'design-last', 'design-timer'] },
  { id: 'recipes', parts: ['recipes-list', 'recipes-limits'] },
  { id: 'prepare', parts: ['prepare-rules', 'prepare-rehearsal', 'run-staff'] },
  { id: 'run', parts: ['run-setup', 'run-invite', 'run-start', 'run-live', 'run-result', 'run-next'] },
  { id: 'trouble', parts: [] },
] as const;

export type RoomChapterId = (typeof ROOM_CHAPTERS)[number]['id'];
export type RoomPartId = (typeof ROOM_CHAPTERS)[number]['parts'][number];
export type OrganizerChapterId = (typeof ORGANIZER_CHAPTERS)[number]['id'];
export type OrganizerPartId = (typeof ORGANIZER_CHAPTERS)[number]['parts'][number];

export type ChapterId = RoomChapterId | OrganizerChapterId;
export type PartId = RoomPartId | OrganizerPartId;
export type GuideAnchor = ChapterId | PartId;

export const GUIDE_PATHS: Record<GuideId, string> = { player: '/guide', room: '/guide/room', organizer: '/guide/organizer' };

const inRoomGuide = new Set<string>(ROOM_CHAPTERS.flatMap((c) => [c.id, ...c.parts]));

export const guideOf = (anchor: GuideAnchor): GuideId => (inRoomGuide.has(anchor) ? 'room' : 'organizer');

const chapters: ReadonlyMap<string, ChapterId> = new Map(
  [...ROOM_CHAPTERS, ...ORGANIZER_CHAPTERS].flatMap((c) => [c.id, ...c.parts].map((anchor) => [anchor, c.id] as const)),
);
const isAnchor = (id: string): id is GuideAnchor => chapters.has(id);

/** The chapter a place is in: a chapter is in itself. */
export const chapterOf = (anchor: GuideAnchor): ChapterId => chapters.get(anchor)!;

/** Every chapter is a page of its own, and its parts are places on that page. */
export const guidePath = (anchor: GuideAnchor): string => {
  const chapter = chapterOf(anchor);
  return `${GUIDE_PATHS[guideOf(anchor)]}/${chapter}${anchor === chapter ? '' : `#${anchor}`}`;
};

/** Places the organizer guide used to have, for links made before the guides were split by purpose. */
const MOVED: Record<string, GuideAnchor> = {
  'example-team': 'simple-try',
  'recipes-parts': 'custom',
  check: 'check',
  'check-preview': 'check-preview',
  'check-errors': 'check-errors',
  'check-save': 'save',
  'run-fix': 'trouble',
  sides: 'sides',
  faq: 'trouble',
};

/** Where an old address of the organizer guide (`#…`) leads now, if its place has moved. */
export const movedTo = (hash: string): string | null => {
  const id = hash.slice(1);
  return Object.hasOwn(MOVED, id) ? guidePath(MOVED[id]!) : null;
};

/** Where an address from before each chapter had a page (`/guide/room#…`) leads now, if it named a place. */
export const oldAddress = (guide: GuideId, hash: string): string | null => {
  const id = hash.slice(1);
  return (guide === 'organizer' ? movedTo(hash) : null) ?? (isAnchor(id) ? guidePath(id) : null);
};
