// Capture every message each role receives and assert that no hidden value appears.
import { describe, expect, it } from 'vitest';
import { communityCupFinalsAdvance, type RoomView, type Ruleset, type ServerMessage } from '@pb/core';
import { Client, connect, dump, enter, join, playOut, readyBoth, settle, setupTeams, simpleRuleset, syncAll, type Teams } from './helpers';

const states = (c: Client) => c.messages.filter((m): m is Extract<ServerMessage, { type: 'state' }> => m.type === 'state').map((m) => m.view);

/** Strings that must never reach anyone (session hashes, the random plan) or non-staff (tokens). */
async function secrets(t: Teams, sessions: string[]) {
  const d = await dump(t.room.roomId);
  const room = d.room!;
  const plan = room.plan!;
  const never = [
    ...d.participants.map((p: any) => p.session_hash as string),
    ...sessions,
    // Every shuffled ban order as a whole (a revealed random ban only shows its first killer).
    ...Object.values(plan.banOrders).map((o) => JSON.stringify(o)),
    '"banOrders"',
    '"tosses"',
    '"hiddenSubmissions"',
    '"plan"',
    'session_hash',
  ];
  const tokens = d.invites.map((i: any) => i.token as string);
  return { never, tokens, plan };
}

function assertClean(c: Client, never: string[], tokens: string[], staffLike: boolean) {
  const json = JSON.stringify(c.messages);
  for (const s of never) expect(json, `${c.label} received ${s}`).not.toContain(s);
  if (!staffLike) for (const s of tokens) expect(json, `${c.label} received an invitation token`).not.toContain(s);
}

describe('secrecy', () => {
  it('tentative selections, rights requests, tosses and ban orders reach only those entitled, across reconnect and undo', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' }, communityCupFinalsAdvance);
    const a2 = await enter(t.room.roomId, t.room.tokens.team1!, 'A2');
    const b2 = await enter(t.room.roomId, t.room.tokens.team2!, 'B2');
    const staff = t.staff!;
    t.all.push(a2, b2);
    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
    await t.b.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.draft!.pending).toMatchObject({ type: 'rights', blockId: 'rights', round: 1 });

    // --- Rights: team1 submits privately.
    await t.a.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 });
    await syncAll(t.all, t.a.view.revision);
    for (const c of [t.a, a2]) expect(c.view.draft!.mySubmission).toBe(1);
    for (const c of [t.b, b2, staff]) {
      expect(c.view.draft!.mySubmission).toBeNull();
      expect(c.view.draft!.pending).toMatchObject({ type: 'rights', submitted: { team1: true, team2: false } });
      expect(JSON.stringify(c.view)).not.toContain('rightsRevealed');
      expect(c.view.draft!.rights).toEqual({});
    }
    // Staff may not submit what is already submitted, nor learn it from the error.
    expect(await staff.cmd({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0, onBehalfOf: 'team1' })).toMatchObject({ ok: false });

    // --- Reconnect of the other team while a request is hidden.
    t.b.close();
    const bRe = await connect(t.room.roomId, t.b.session, 'B1-re');
    expect(bRe.view.draft!.mySubmission).toBeNull();
    expect(JSON.stringify(bRe.view)).not.toContain('rightsRevealed');
    t.all.splice(t.all.indexOf(t.b), 1, bRe);
    const tb = t.b;
    t.b = bRe;

    // Same request → clash → toss: revealed for everyone only now.
    await t.b.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 });
    await syncAll(t.all, t.b.view.revision);
    for (const c of t.all) {
      expect(c.view.draft!.history.find((h) => h.type === 'rightsRevealed')).toMatchObject({ requests: { team1: 1, team2: 1 } });
    }

    // Play to the first select; then the tentative selection.
    while (t.a.view.draft!.pending!.type !== 'select') {
      const p = t.a.view.draft!.pending!;
      if (p.type === 'confirmToss') {
        const c = p.confirmed.team1 ? t.b : t.a;
        await c.ok({ type: 'confirmToss', key: p.key });
        await syncAll(t.all, c.view.revision);
        continue;
      }
      const c = p.type === 'chooseFirst' && p.team === 'team1' ? t.a : t.b;
      await c.ok({ type: 'act', action: { kind: 'chooseFirst', team: p.type === 'chooseFirst' ? p.team : 'team1' } });
      await syncAll(t.all, c.view.revision);
    }
    const p = t.a.view.draft!.pending!;
    if (p.type !== 'select') throw new Error('unreachable');
    const actor = p.team === 'team1' ? [t.a, a2] : [t.b, b2];
    const others = p.team === 'team1' ? [t.b, b2, staff] : [t.a, a2, staff];
    const killer = t.a.view.draft!.available[3]!;
    const counts = others.map((c) => c.messages.length);
    expect(await others[0]!.cmd({ type: 'tentative', killer }, { rev: null })).toMatchObject({ ok: false });
    await actor[0]!.ok({ type: 'tentative', killer }, { rev: null });
    await actor[1]!.waitState((v) => v.tentative === killer);
    await settle();
    // The other team and staff receive nothing at all (not even a revision bump).
    others.forEach((c, i) => {
      const extra = c.messages.slice(counts[i]! + (i === 0 ? 1 : 0)); // others[0] got its own error ack
      expect(extra.filter((m) => m.type === 'state')).toEqual([]);
      expect(states(c).every((v) => v.tentative === null)).toBe(true);
    });

    // Commit; tentative cleared for the next turn.
    await actor[0]!.ok({ type: 'act', action: { kind: 'select', killer } });
    await syncAll(t.all, actor[0]!.view.revision);
    expect(actor[1]!.view.tentative).toBeNull();

    // --- Undo across the reveal: revealed requests stay revealed; nothing hidden reappears.
    await staff.ok({ type: 'undo' });
    await syncAll(t.all, staff.view.revision);
    await staff.ok({ type: 'undo' });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.draft!.history.some((h) => h.type === 'rightsRevealed')).toBe(true);

    // --- Finish (exercise random bans / tosses), then check every captured message.
    t.all = [t.a, t.b, staff, a2, b2];
    await playOut(t);
    await staff.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, staff.view.revision);

    const { never, tokens } = await secrets(t, [t.a.session, tb.session, a2.session, b2.session, staff.session]);
    for (const c of [t.a, a2, tb, t.b, b2]) assertClean(c, never, tokens, false);
    assertClean(staff, never, tokens, true);
    // Staff never see a tentative selection or a hidden own-submission.
    expect(states(staff).every((v) => v.tentative === null && (v.draft === null || v.draft.mySubmission === null))).toBe(true);
    // Non-staff never get links; links only for staff.
    for (const c of [t.a, a2, tb, t.b, b2]) expect(states(c).every((v) => v.links === null)).toBe(true);
    expect(states(staff).every((v) => v.links !== null)).toBe(true);
  });

  it('pending coin tosses are not revealed before the draft reaches them', async () => {
    const t = await setupTeams({}, communityCupFinalsAdvance);
    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
    await t.b.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    const view: RoomView = t.a.view;
    // The secondary phase's chooser toss is drawn at the start but not yet shown.
    expect(JSON.stringify(view)).not.toContain('phase:secondary:chooser');
    expect(view.draft!.history.filter((h) => h.type === 'toss')).toEqual([]);
    const { plan } = await secrets(t, []);
    expect(Object.keys(plan.tosses)).toContain('phase:secondary:chooser');
  });

  it('organizers see links only in the lobby and never hidden requests', async () => {
    const t = await setupTeams({}, communityCupFinalsAdvance);
    const org = await enter(t.room.roomId, t.room.tokens.manage, 'Org');
    t.all.push(org);
    expect(org.view.links).not.toBeNull();
    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
    await t.b.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    expect(org.view.links).toBeNull();
    await t.a.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0 });
    await syncAll(t.all, t.a.view.revision);
    expect(org.view.draft!.mySubmission).toBeNull();
    // The organizer cannot act on behalf of a team in a self-service room.
    expect(await org.cmd({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0, onBehalfOf: 'team2' })).toMatchObject({ ok: false, error: 'forbidden' });
    const j = await join(t.room.roomId, t.room.tokens.manage, 'Org2');
    const org2 = await connect(t.room.roomId, j.session, 'Org2');
    expect(org2.view.links).toBeNull();
    expect(org2.view.draft!.mySubmission).toBeNull();
  });

  it('random ban orders never leave the room, only the banned killer is revealed', async () => {
    const random: Ruleset = {
      ...simpleRuleset,
      pool: [...simpleRuleset.pool, 'the-hillbilly', 'the-ghoul'],
      blocks: [
        {
          type: 'phase',
          id: 'p',
          first: { type: 'team', team: 'team1' },
          steps: [{ type: 'randomBan' }, { type: 'ban', actor: 'first' }, { type: 'randomBan' }, { type: 'pick', actor: 'second' }, { type: 'pick', actor: 'first' }],
        },
      ],
    };
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' }, random);
    await readyBoth(t);
    expect(t.a.view.draft!.bans).toEqual([expect.objectContaining({ by: null })]);
    await playOut(t);
    const { never, tokens, plan } = await secrets(t, [t.a.session, t.b.session, t.staff!.session]);
    expect(Object.keys(plan.banOrders).length).toBe(2);
    for (const c of [t.a, t.b]) assertClean(c, never, tokens, false);
    assertClean(t.staff!, never, tokens, true);
    expect(t.a.view.draft!.history.filter((h) => h.type === 'ban' && h.random)).toHaveLength(2);
  });
});
