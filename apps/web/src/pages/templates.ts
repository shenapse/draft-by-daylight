// Shared by the pages that use room templates.
import type { NavigateFunction } from 'react-router';
import { LIMITS } from '@pb/core';
import type { EditorState } from '../editor/model';
import { listTemplates, rememberServerDoc, type SavedTemplate } from '../editor/storage';
import { ApiError, api } from '../lib/api';

/** Where to change a saved template. */
export const editPath = (id: string) => `/template/${encodeURIComponent(id)}`;
/** Where to make an independent copy of a built-in or saved template. */
export const forkPath = (id: string) => `/template/new?from=${encodeURIComponent(id)}`;

/** `name`, or `name (2)`, `name (3)`… if taken (shortened if too long). */
export function uniqueName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const next = name.slice(0, LIMITS.nameMax - suffix.length) + suffix;
    if (!taken.includes(next)) return next;
  }
}

/** Navigation state: an example of the organizer guide, to go on with in the editor. */
export interface GuideHandoff {
  fromGuide: EditorState;
}

/**
 * Opens an example of the organizer guide as a new template. Each one has an address, and so unsaved
 * work, of its own: it replaces neither a saved template nor another one that is being edited.
 */
export function openFromGuide(navigate: NavigateFunction, state: EditorState): void {
  const name = uniqueName((state.template?.name ?? '').slice(0, LIMITS.nameMax), listTemplates().map((x) => x.name));
  const handoff: GuideHandoff = { fromGuide: { ...state, template: { appendDate: true, ...state.template, name } } };
  navigate(`/template/new?guide=${Date.now().toString(36)}`, { state: handoff });
}

export interface LatestTemplate {
  entry: SavedTemplate;
  /** Error code if the server could not give the latest version: `entry` is then the copy kept here. */
  failure: string | null;
}

/** A saved template as it is now: a server-saved one may have changed since this browser last saw it. */
export async function latestTemplate(entry: SavedTemplate): Promise<LatestTemplate> {
  const { server } = entry;
  if (!server) return { entry, failure: null };
  try {
    const doc = await api.getSaved(server.id, server.token);
    if (doc.content.kind !== 'template') return { entry, failure: 'unknown' };
    const { template, editor } = doc.content;
    const kept = rememberServerDoc(doc, server.token);
    // Storage may be full: still use what the server sent.
    return { entry: kept && 'template' in kept ? kept : { ...entry, name: template.name, template, editor }, failure: null };
  } catch (e) {
    return { entry, failure: e instanceof ApiError ? e.code : 'unknown' };
  }
}
