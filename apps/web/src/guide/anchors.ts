// The organizer guide's chapters and the places inside them that other pages link to.
export const CHAPTERS = [
  { id: 'example', parts: ['example-1v1', 'example-team'] },
  { id: 'design', parts: ['design-presets', 'design-pool', 'design-ban', 'design-order', 'design-first', 'design-last', 'design-timer'] },
  { id: 'recipes', parts: ['recipes-parts', 'recipes-limits'] },
  { id: 'check', parts: ['check-preview', 'check-errors', 'check-save'] },
  { id: 'run', parts: ['run-setup', 'run-invite', 'run-staff', 'run-start', 'run-live', 'run-fix', 'run-result', 'run-next'] },
  { id: 'sides', parts: [] },
  { id: 'faq', parts: [] },
] as const;

export type ChapterId = (typeof CHAPTERS)[number]['id'];
export type PartId = (typeof CHAPTERS)[number]['parts'][number];
export type GuideAnchor = ChapterId | PartId;

export const ORGANIZER_GUIDE = '/guide/organizer';
export const guidePath = (anchor?: GuideAnchor) => (anchor ? `${ORGANIZER_GUIDE}#${anchor}` : ORGANIZER_GUIDE);
