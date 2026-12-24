// Symbolic preview: who acts when, without running a draft.
import { killersByMapCount, mapRuleOf, mapSteps, mapTiming, phaseSteps, type Ruleset } from '../ruleset';
import type { PreviewItem, RulesetPreview } from './types';
import { findRightFor } from './util';

export function previewRuleset(r: Ruleset): RulesetPreview {
  const items: PreviewItem[] = [];
  const setSources: RulesetPreview['setSources'] = [];
  let remaining = r.pool.length;
  const take = () => {
    remaining = Math.max(0, remaining - 1);
  };

  const counts = killersByMapCount(r).map((x) => x.count);
  /**
   * The map draft of a set. Its killer is not known, so every number of maps in the pool is covered:
   * steps are shared as long as the rules agree, then each group of numbers goes its own way.
   */
  const pushMaps = (setIndex: number, blockId: string | null) => {
    const paths = counts.filter((n) => n > 1).map((n) => ({ n, steps: mapSteps(mapRuleOf(r, setIndex, n), n) }));
    const walk = (group: typeof paths, done: number) => {
      for (const kind of ['ban', 'pick'] as const) {
        for (const by of ['picker', 'opponent'] as const) {
          const same = group.filter(({ steps }) => steps[done]?.kind === kind && steps[done]?.by === by);
          if (!same.length) continue;
          items.push({
            blockId,
            setIndex,
            mapStep: done,
            mapCounts: same.map((x) => x.n),
            kind: kind === 'ban' ? 'mapBan' : 'mapPick',
            actor: { type: 'dynamic', desc: by },
            remainingAfter: remaining,
            ...(same.length === counts.length ? {} : { conditional: true as const }),
          });
          walk(same, done + 1);
        }
      }
    };
    walk(paths, 0);
  };
  const mapsNow = mapTiming(r) === 'afterPick';

  r.blocks.forEach((b, bi) => {
    if (b.type === 'rights') {
      items.push({ blockId: b.id, kind: 'rights', actor: { type: 'both' }, remainingAfter: remaining });
      return;
    }
    const f = b.first;
    const push = (kind: PreviewItem['kind'], actor: PreviewItem['actor']) =>
      items.push({ blockId: b.id, kind, actor, remainingAfter: remaining });
    switch (f.type) {
      case 'team':
        push('firstFixed', { type: 'team', team: f.team });
        break;
      case 'toss':
        push('firstToss', { type: 'auto' });
        break;
      case 'choice':
        if (f.chooser.type === 'team') push('firstChoice', { type: 'team', team: f.chooser.team });
        else {
          push('firstToss', { type: 'auto' });
          push('firstChoice', { type: 'dynamic', desc: 'tossWinner' });
        }
        break;
      case 'right': {
        const found = findRightFor(r, b.id, bi);
        push(found?.right.kind === 'chooseFirst' ? 'firstChoice' : 'firstFixed', { type: 'dynamic', desc: 'rightHolder' });
        break;
      }
      case 'samePhase':
      case 'oppositePhase':
        push('firstFixed', { type: 'role', phaseId: f.phaseId, role: f.type === 'samePhase' ? 'first' : 'second' });
        break;
    }

    phaseSteps(b).forEach((s, stepIndex) => {
      switch (s.type) {
        case 'ban':
          take();
          items.push({ blockId: b.id, stepIndex, kind: 'ban', actor: { type: 'role', phaseId: b.id, role: s.actor }, remainingAfter: remaining });
          break;
        case 'pick': {
          take();
          const setIndex = setSources.length;
          setSources.push({ setIndex, blockId: b.id, stepIndex, kind: 'pick' });
          items.push({ blockId: b.id, stepIndex, setIndex, kind: 'pick', actor: { type: 'role', phaseId: b.id, role: s.actor }, remainingAfter: remaining });
          if (mapsNow) pushMaps(setIndex, b.id);
          break;
        }
        case 'randomBan':
          take();
          items.push({ blockId: b.id, stepIndex, kind: 'randomBan', actor: { type: 'auto' }, remainingAfter: remaining });
          break;
        case 'lastKiller': {
          remaining = 0;
          const setIndex = setSources.length;
          setSources.push({ setIndex, blockId: b.id, stepIndex, kind: 'lastKiller' });
          items.push({ blockId: b.id, stepIndex, setIndex, kind: 'lastKiller', actor: { type: 'auto' }, remainingAfter: remaining });
          if (mapsNow) pushMaps(setIndex, b.id);
          break;
        }
      }
    });
  });

  if (!mapsNow) setSources.forEach(({ setIndex }) => pushMaps(setIndex, null));
  setSources.forEach(({ setIndex }) => {
    const rule = r.sides[setIndex] ?? { type: 'picker' as const };
    const push = (kind: PreviewItem['kind'], actor: PreviewItem['actor']) =>
      items.push({ blockId: null, setIndex, kind, actor, remainingAfter: remaining });
    switch (rule.type) {
      case 'picker':
      case 'opponent':
        push('sideFixed', { type: 'dynamic', desc: rule.type });
        break;
      case 'toss':
        push('sideToss', { type: 'auto' });
        break;
      case 'choice':
        push(
          'sideChoice',
          rule.chooser === 'picker' || rule.chooser === 'opponent'
            ? { type: 'dynamic', desc: rule.chooser }
            : { type: 'team', team: rule.chooser },
        );
        break;
      case 'none':
        break;
    }
  });

  return { items, setsProduced: setSources.length, remainingAtEnd: remaining, setSources };
}
