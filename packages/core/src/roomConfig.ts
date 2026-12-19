// Room settings: everything about a room except its draft rules.
import { z } from 'zod';

export const ROOM_LIMITS = {
  maxMembers: 16,
  maxStaff: 4,
  displayNameMax: 32,
  titleMax: 80,
  teamNameMax: 40,
  captainGraceMinSec: 15,
  captainGraceMaxSec: 300,
  captainGraceDefaultSec: 60,
} as const;

/**
 * Where the two sides' names come from.
 * - fixed: `teamNames`, set by whoever sets up the room.
 * - captain: `teamNames`, which start empty; each captain may name their own team in the lobby.
 * - player: the player on that side (one member per side). `teamNames` is ignored.
 */
export const SideNamesSchema = z.enum(['fixed', 'captain', 'player']);
export type SideNames = z.infer<typeof SideNamesSchema>;

/** Room settings before the cross-field rules of `checkSideNames` (a template omits the title). */
export const RoomConfigFieldsSchema = z.object({
  title: z.string().trim().min(1).max(ROOM_LIMITS.titleMax),
  /** A name may be '' unless `sideNames` is `fixed`. */
  teamNames: z.tuple([z.string().trim().max(ROOM_LIMITS.teamNameMax), z.string().trim().max(ROOM_LIMITS.teamNameMax)]),
  /** Absent = `fixed` (rooms created before the setting). Read it with `sideNamesOf`. */
  sideNames: SideNamesSchema.optional(),
  /** staffed: the private link is a staff link with live powers. selfService: the private link only sets up the room before the start. */
  mode: z.enum(['staffed', 'selfService']),
  /** auto: starts when both captains are ready. staff: staff start it (staffed rooms only). */
  startMode: z.enum(['auto', 'staff']),
  /** perTeam: one invitation per team. open: one participant link; entrants choose a team. */
  joinMode: z.enum(['perTeam', 'open']),
  captainGraceSec: z.number().int().min(ROOM_LIMITS.captainGraceMinSec).max(ROOM_LIMITS.captainGraceMaxSec),
  /**
   * Most members a team may have; null or absent = no limit beyond the room's. Applies to entering a
   * team, never removes anyone already in it. A team limited to one member makes that member its
   * captain automatically, and a newcomer may take that member's place once they have been
   * disconnected for longer than `captainGraceSec`.
   */
  maxTeamMembers: z.number().int().min(1).max(ROOM_LIMITS.maxMembers).nullable().optional(),
});

type SideNameFields = Pick<z.infer<typeof RoomConfigFieldsSchema>, 'teamNames' | 'sideNames' | 'maxTeamMembers'>;

/** Fixed names must be given; naming sides after players needs one member per side. */
export function checkSideNames(c: SideNameFields, ctx: z.RefinementCtx): void {
  const source = c.sideNames ?? 'fixed';
  if (source === 'fixed') {
    c.teamNames.forEach((n, i) => {
      if (!n) ctx.addIssue({ code: 'custom', path: ['teamNames', i], message: 'a fixed team name is required' });
    });
  }
  if (source === 'player' && c.maxTeamMembers !== 1) {
    ctx.addIssue({ code: 'custom', path: ['maxTeamMembers'], message: 'player names need one member per side' });
  }
}

export const RoomConfigSchema = RoomConfigFieldsSchema.superRefine(checkSideNames);
export type RoomConfig = z.infer<typeof RoomConfigSchema>;

/** The per-team member limit, or null when only the room limit applies (rooms created before the setting have none). */
export const teamMemberLimit = (c: Pick<RoomConfig, 'maxTeamMembers'>): number | null => c.maxTeamMembers ?? null;

export const sideNamesOf = (c: Pick<RoomConfig, 'sideNames'>): SideNames => c.sideNames ?? 'fixed';

/**
 * The sides' current names, given each side's captain (who is its only member when sides are named
 * after players). '' for a side without a name yet.
 */
export function currentTeamNames(c: Pick<RoomConfig, 'sideNames' | 'teamNames'>, captains: readonly [string | null, string | null]): [string, string] {
  return sideNamesOf(c) === 'player' ? [captains[0] ?? '', captains[1] ?? ''] : [c.teamNames[0], c.teamNames[1]];
}
