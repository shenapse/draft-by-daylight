import type { CreateRoomRequest, CreateRoomResponse, ErrorCode, JoinRequest, JoinResponse, LinkInfo, ResultDoc } from '@pb/core';

/** An API failure with the server's error code ('network' when the request never completed). */
export class ApiError extends Error {
  constructor(
    public readonly code: ErrorCode | 'network' | 'unknown',
    public readonly status: number,
  ) {
    super(code);
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError('network', 0);
  }
  const body = (await res.json().catch(() => null)) as { error?: ErrorCode } | null;
  if (!res.ok) throw new ApiError(body?.error ?? 'unknown', res.status);
  return body as T;
}

// HTTP API (all JSON). Errors: { error: ErrorCode } with a 4xx/5xx status.
export const api = {
  /** POST /api/rooms */
  createRoom: (req: CreateRoomRequest) =>
    call<CreateRoomResponse>('/api/rooms', { method: 'POST', body: JSON.stringify(req) }),
  /** GET /api/rooms/:id/link — what an invitation/manage token is, before joining. */
  linkInfo: (roomId: string, token: string) =>
    call<LinkInfo>(`/api/rooms/${encodeURIComponent(roomId)}/link`, { token }),
  /** POST /api/rooms/:id/join */
  join: (roomId: string, req: JoinRequest) =>
    call<JoinResponse>(`/api/rooms/${encodeURIComponent(roomId)}/join`, { method: 'POST', body: JSON.stringify(req) }),
  /** GET /api/results/:id */
  result: (resultId: string) => call<ResultDoc>(`/api/results/${encodeURIComponent(resultId)}`),
  /** GET /api/config — public client config. */
  config: () => call<{ turnstileSiteKey: string }>('/api/config'),
};

/** WebSocket URL of a room: /api/rooms/:id/ws (authenticate with the first message). */
export function roomWsUrl(roomId: string): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/api/rooms/${encodeURIComponent(roomId)}/ws`;
}
