// Per-room participant sessions in localStorage, so a reload restores the same identity.
const key = (roomId: string) => `pb.session.${roomId}`;

export interface StoredSession {
  participantId: string;
  session: string;
}

export function loadSession(roomId: string): StoredSession | null {
  try {
    const raw = localStorage.getItem(key(roomId));
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    return typeof s?.session === 'string' && typeof s?.participantId === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(roomId: string, s: StoredSession): void {
  try {
    localStorage.setItem(key(roomId), JSON.stringify(s));
  } catch {
    /* storage unavailable: the session lasts for this page only */
  }
}

export function clearSession(roomId: string): void {
  try {
    localStorage.removeItem(key(roomId));
  } catch {
    /* ignore */
  }
}
