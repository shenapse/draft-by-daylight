// Everything the room UI derives from one RoomView, shared through context.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { indexRoster, pendingKey, sideNamesOf, type RosterIndex, type RoomView, type TeamSlot } from '@pb/core';
import { useI18n } from '../i18n';
import { shownTeamNames } from '../lib/sideNames';
import type { DescribeCtx } from './describe';
import type { ConnStatus, SendFn } from './useRoom';

/** The side panels opened from the room header. */
export type RoomPanel = 'members' | 'history' | 'rules';

export interface RoomModel {
  view: RoomView;
  send: SendFn;
  status: ConnStatus;
  clockOffset: number;
  roster: RosterIndex;
  d: DescribeCtx;
  /** As shown: a placeholder stands in for a side without a name. */
  teamNames: [string, string];
  /** Each side is one player and is called by their name. */
  playerSides: boolean;
  isStaff: boolean;
  isOrganizer: boolean;
  /** Staff or organizer with powers right now (organizer only in the lobby). */
  canManage: boolean;
  myTeam: TeamSlot | null;
  isCaptain: boolean;
  /** Staff: the team they act for (explicit toggle). */
  actingFor: TeamSlot | null;
  setActingFor: (t: TeamSlot | null) => void;
  /** The team this viewer can act for on the pending item right now, or null. */
  actorTeam: TeamSlot | null;
  /** onBehalfOf to attach to act/submitRight (staff only). */
  onBehalfOf: TeamSlot | undefined;
  pKey: string;
  /** The side panel on screen (RoomHeader), or null. */
  panel: RoomPanel | null;
  setPanel: (p: RoomPanel | null) => void;
  /** Practice mode: open an in-page result preview instead of a server /result/:id URL. */
  onViewResult?: () => void;
}

const Ctx = createContext<RoomModel | null>(null);

export function RoomProvider({
  view,
  send,
  status,
  clockOffset,
  onViewResult,
  children,
}: {
  view: RoomView;
  send: SendFn;
  status: ConnStatus;
  clockOffset: number;
  onViewResult?: () => void;
  children: ReactNode;
}) {
  const { t, lang } = useI18n();
  const [actingFor, setActingFor] = useState<TeamSlot | null>(null);
  const [panel, setPanel] = useState<RoomPanel | null>(null);
  const roster = useMemo(() => indexRoster(view.roster), [view.roster]);
  const sideNames = sideNamesOf(view.config);
  const teamNames = useMemo(() => shownTeamNames([view.teams[0].name, view.teams[1].name], sideNames, t), [view.teams, sideNames, t]);
  const model = useMemo<RoomModel>(() => {
    const me = view.me;
    const isStaff = me.role === 'staff';
    const isOrganizer = me.role === 'organizer';
    const p = view.draft?.pending ?? null;
    let actorTeam: TeamSlot | null = null;
    if (view.status === 'drafting' && p && !view.paused) {
      if (p.type === 'rights' || p.type === 'confirmToss') {
        const done = p.type === 'rights' ? p.submitted : p.confirmed;
        if (me.isCaptain && me.team && !done[me.team]) actorTeam = me.team;
        else if (isStaff && actingFor && !done[actingFor]) actorTeam = actingFor;
      } else if (me.isCaptain && me.team === p.team) actorTeam = me.team;
      else if (isStaff && actingFor === p.team) actorTeam = actingFor;
    }
    return {
      view,
      send,
      status,
      clockOffset,
      roster,
      teamNames,
      playerSides: sideNames === 'player',
      d: { t, lang, ruleset: view.ruleset, roster, teamNames, sideNames, includeNames: true },
      isStaff,
      isOrganizer,
      canManage: isStaff || (isOrganizer && view.status === 'lobby'),
      myTeam: me.team,
      isCaptain: me.isCaptain,
      actingFor: isStaff ? actingFor : null,
      setActingFor,
      actorTeam,
      onBehalfOf: isStaff && actorTeam ? actorTeam : undefined,
      pKey: pendingKey(p),
      panel,
      setPanel,
      onViewResult,
    };
  }, [view, send, status, clockOffset, roster, teamNames, sideNames, t, lang, actingFor, panel, onViewResult]);
  return <Ctx.Provider value={model}>{children}</Ctx.Provider>;
}

export function useRoomModel(): RoomModel {
  const c = useContext(Ctx);
  if (!c) throw new Error('RoomProvider missing');
  return c;
}

/** Server time now (re-rendered by the caller's clock). */
export const serverTime = (m: Pick<RoomModel, 'clockOffset'>, now: number) => now + m.clockOffset;
