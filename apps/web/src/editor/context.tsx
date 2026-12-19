import { createContext, useContext } from 'react';
import type { RulesetIssue, RulesetPreview, Ruleset, TeamSlot } from '@pb/core';
import type { ConfigIssue, EditorState, EngineResult } from './model';

export type SectionId = 'room' | 'pool' | 'sequence' | 'sets' | 'timer' | 'preview' | 'issues' | 'review';
export const SECTION_IDS: readonly SectionId[] = ['room', 'pool', 'sequence', 'sets', 'timer', 'preview', 'issues', 'review'];
export const sectionAnchor = (s: SectionId) => `ed-sec-${s}`;
export const blockAnchor = (blockId: string) => `ed-block-${blockId}`;
export const stepAnchor = (blockId: string, stepIndex: number) => `ed-step-${blockId}-${stepIndex}`;
export const setAnchor = (setIndex: number) => `ed-set-${setIndex}`;

/** create: a new room. edit: an existing room's lobby. template: a room template. */
export type EditorMode = 'create' | 'edit' | 'template';

export interface EditorCtx {
  mode: EditorMode;
  state: EditorState;
  update: (f: (s: EditorState) => EditorState) => void;
  updateRuleset: (f: (r: Ruleset) => Ruleset) => void;
  /** The ruleset as it would be submitted. */
  ruleset: Ruleset;
  /** False when the Simple preset could not be built. */
  built: boolean;
  validation: EngineResult<RulesetIssue[]>;
  preview: EngineResult<RulesetPreview>;
  /** Problems of the room settings (a template may leave its title blank). */
  roomIssues: ConfigIssue[];
  /** Rooms could be created from this as it is, apart from a blank title. */
  canSaveTemplate: boolean;
  /** Display name of a team (falls back to "Team 1"/"Player 1"). */
  teamName: (t: TeamSlot) => string;
  /** Display name of a block of the effective ruleset. */
  blockName: (id: string) => string;
  /** Issues located at a block (stepIndex undefined) or a step. */
  issuesAt: (blockId: string, stepIndex?: number) => RulesetIssue[];
  issuesAtSet: (setIndex: number) => RulesetIssue[];
  /** Scroll to and briefly highlight an element (falls back to a section). */
  reveal: (anchor: string, fallback: SectionId) => void;
}

export const EditorContext = createContext<EditorCtx | null>(null);

export function useEditor(): EditorCtx {
  const c = useContext(EditorContext);
  if (!c) throw new Error('EditorContext missing');
  return c;
}
