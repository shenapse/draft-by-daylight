// Small helpers shared by engine modules.
import type { Right, Ruleset, RightsBlock } from '../ruleset';

/** Own-property lookup (slugs such as "constructor" must not hit Object.prototype). */
export function own<V>(rec: Record<string, V> | undefined, key: string): V | undefined {
  return rec && Object.prototype.hasOwnProperty.call(rec, key) ? rec[key] : undefined;
}

export const phaseFirstKey = (phaseId: string) => `phase:${phaseId}:first`;
export const phaseChooserKey = (phaseId: string) => `phase:${phaseId}:chooser`;
export const rightsClashKey = (blockId: string) => `rights:${blockId}:clash`;
export const sideKey = (setIndex: number) => `side:${setIndex}`;
export const banOrderKey = (phaseId: string, stepIndex: number) => `phase:${phaseId}:step:${stepIndex}`;
export const submissionKey = (blockId: string, round: 1 | 2) => `${blockId}:${round}`;

/**
 * The right (in a rights block before `beforeIndex`) that targets `phaseId`. When several do
 * (an invalid ruleset), the first one wins.
 */
export function findRightFor(
  r: Ruleset,
  phaseId: string,
  beforeIndex: number,
): { block: RightsBlock; index: 0 | 1; right: Right } | null {
  for (let i = 0; i < beforeIndex && i < r.blocks.length; i++) {
    const b = r.blocks[i]!;
    if (b.type !== 'rights') continue;
    for (const idx of [0, 1] as const) {
      if (b.rights[idx].phaseId === phaseId) return { block: b, index: idx, right: b.rights[idx] };
    }
  }
  return null;
}
