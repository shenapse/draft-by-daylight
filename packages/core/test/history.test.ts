import { describe, expect, it } from 'vitest';
import { finalDraftEntries, type DraftHistoryEntry, type RoomHistoryEntry } from '../src';

const ban = (at: number, killer: string): DraftHistoryEntry => ({
  at,
  byStaff: false,
  type: 'ban',
  killer,
  team: 'team1',
  random: false,
  phaseId: 'p1',
  stepIndex: at,
});
const draft = (e: DraftHistoryEntry): RoomHistoryEntry => ({ at: e.at, type: 'draft', entry: e });
const killers = (h: RoomHistoryEntry[]) => finalDraftEntries(h).map((e) => (e.type === 'ban' ? e.killer : e.type));

describe('finalDraftEntries', () => {
  it('drops entries an undo took back and keeps the ones made after it', () => {
    const h: RoomHistoryEntry[] = [
      draft(ban(1, 'nurse')),
      draft(ban(2, 'blight')),
      { at: 3, type: 'paused' },
      { at: 4, type: 'undo', requestedBy: 'team1', approvedBy: 'team2', byStaff: false, undone: [ban(2, 'blight')] },
      draft(ban(5, 'spirit')),
      { at: 6, type: 'finalized' },
    ];
    expect(killers(h)).toEqual(['nurse', 'spirit']);
  });

  it('starts over at a restart', () => {
    const h: RoomHistoryEntry[] = [draft(ban(1, 'nurse')), { at: 2, type: 'restarted' }, draft(ban(3, 'oni'))];
    expect(killers(h)).toEqual(['oni']);
  });
});
