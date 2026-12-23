// Draft engine API. Signatures are the contract used by the worker and the web app.
// Implementation is split into modules: validate, preview, run (replay and actions), presets.
import type { DraftAction } from '../draft';
import type { RulesetIssue } from './types';

export type {
  RulesetIssueCode,
  RulesetIssue,
  PreviewActor,
  PreviewItem,
  RulesetPreview,
  ApplyResult,
  SimpleOptions,
} from './types';

// ----------------------------------------------------------------------------- validation

/**
 * All problems with a ruleset. Errors block room creation and the draft start; warnings don't.
 * With `roster`, unknown killer/map slugs are errors. Also runs the Zod schema first
 * (code invalid_schema with params.path/message) so it accepts untrusted input.
 */
export { validateRuleset } from './validate';

export const hasErrors = (issues: RulesetIssue[]): boolean => issues.some((i) => i.severity === 'error');

// ----------------------------------------------------------------------------- preview

/** Who acts when, without running a draft. Works on invalid rulesets as far as it can (never throws on a schema-valid ruleset). */
export { previewRuleset } from './preview';

// ----------------------------------------------------------------------------- running a draft

/**
 * - drawRandomPlan: draw every toss and random ban order the ruleset could need. `rng` returns [0, 1).
 * - replay: replay the log. Automatic items (tosses, random bans, last killer, fixed sides, distinct
 *   or resolved rights) are applied as soon as they are reached. Stops at the first log record that
 *   does not fit (actionsApplied tells how many fit); never throws on a schema-valid ruleset.
 *   Timestamps of automatic history entries are those of the record (or submission) that triggered
 *   them; at start, `startedAt`.
 * - applyAction: validate and append one action (select / chooseFirst / chooseSide / override).
 *   Pure: returns a new log.
 * - applySubmission: validate and store one private rights request for the pending rights round.
 * - applyTossConfirm: store one team's confirmation of the pending coin toss result. After each toss
 *   the draft waits (no timer) until both teams have confirmed it, when the log has tossConfirms.
 * - undoLast: remove the last action (undo). Submissions and toss confirmations are never removed. null if nothing to undo.
 * - draftViewFor: strip hidden information for a viewer (their team, or null for staff/organizer/result).
 * - timerFor: per-action timer (seconds) for the pending item, or null if none.
 */
export { drawRandomPlan, replay, applyAction, applySubmission, applyTossConfirm, undoLast, draftViewFor, timerFor } from './run';

export type { DraftAction };

// ----------------------------------------------------------------------------- presets

/**
 * - buildSimpleRuleset: one phase whose First is decided by a coin toss. Bans (bansPerTeam each),
 *   then picks, following one continuous pattern (alternating F S F S…, snake F S S F F S…). For an
 *   odd set count the last set is the killer left after extra bans (continuing the pattern),
 *   credited to the last banner. Sides: picker starts on killer.
 * - simpleExtraBans: extra bans needed for an odd set count (0 for even). Negative means the pool is
 *   too small.
 * - manyExtraBansIssue: the warning for a Simple preset that needs many extra bans, or null.
 * - emptyRuleset: blank Custom ruleset: empty pool, one set, one empty phase with a toss.
 */
export { buildSimpleRuleset, simpleExtraBans, manyExtraBansIssue, emptyRuleset } from './presets';
