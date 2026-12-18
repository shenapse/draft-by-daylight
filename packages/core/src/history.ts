// Reading the room history that results keep.
import type { DraftHistoryEntry } from './draft';
import type { RoomHistoryEntry } from './protocol';

/**
 * The draft entries that stand at the end, in order. The room history keeps every entry ever
 * revealed: an undo records the entries it took back (always the newest ones), and a restart begins
 * the draft again. Both are applied here, so a ban that was undone and replaced appears once.
 */
export function finalDraftEntries(history: readonly RoomHistoryEntry[]): DraftHistoryEntry[] {
  const out: DraftHistoryEntry[] = [];
  for (const h of history) {
    if (h.type === 'draft') out.push(h.entry);
    else if (h.type === 'undo') out.length = Math.max(0, out.length - h.undone.length);
    else if (h.type === 'restarted') out.length = 0;
  }
  return out;
}
