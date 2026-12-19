// Shared by the pages that use room templates.
import { rememberServerDoc, type SavedTemplate } from '../editor/storage';
import { ApiError, api } from '../lib/api';

/** Where to change a saved template. */
export const editPath = (id: string) => `/template/${encodeURIComponent(id)}`;
/** Where to make an independent copy of a built-in or saved template. */
export const forkPath = (id: string) => `/template/new?from=${encodeURIComponent(id)}`;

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
