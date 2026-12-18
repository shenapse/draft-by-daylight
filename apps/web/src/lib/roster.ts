// The full current roster, bundled with the app (editor). Rooms and results use their own snapshot.
import rosterJson from '@pb/core/roster.json';
import { indexRoster, type Roster } from '@pb/core';

export const roster = rosterJson as Roster;
export const rosterIndex = indexRoster(roster);
