// What to call the two sides while a room (or an old result) has no name for one of them.
import type { SideNames, TeamSlot } from '@pb/core';
import type { TFn } from '../i18n';

/** Translated placeholder: "Player n" where sides are named after their players, else "Team n". */
export const sidePlaceholder = (slot: TeamSlot, source: SideNames | undefined, t: TFn): string =>
  source === 'player' ? t(slot === 'team1' ? 'side.player1' : 'side.player2') : t(slot === 'team1' ? 'side.team1' : 'side.team2');

/** Both names as shown to the viewer, with a placeholder for a side whose name is ''. */
export const shownTeamNames = (names: readonly [string, string], source: SideNames | undefined, t: TFn): [string, string] => [
  names[0] || sidePlaceholder('team1', source, t),
  names[1] || sidePlaceholder('team2', source, t),
];
