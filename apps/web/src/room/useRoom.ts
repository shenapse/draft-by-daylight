// Live room connection: one WebSocket, authenticated with the stored session. The server is
// authoritative; this hook only renders its RoomView and sends commands.
//
// - Reconnects with exponential backoff + jitter (and immediately when the browser comes online or
//   the tab becomes visible). Rate-limit closes push the next attempt out.
// - Commands carry a client commandId and the revision they were made against. Unacked commands are
//   resent with the same commandId after a reconnect, so the server applies each at most once.
//   A command unacked for ACK_TIMEOUT_MS on an open socket forces a reconnect (and so a resend).
// - Clock offset from view.serverNow, smoothed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { WS_CLOSE, type ClientMessage, type Command, type ErrorCode, type RoomLinks, type RoomView, type ServerMessage } from '@pb/core';
import { translateError, useLang } from '../i18n';
import { roomWsUrl } from '../lib/api';
import { clearSession, loadSession } from '../lib/session';
import { useToast } from './toast';

export type ConnStatus =
  /** First connection attempt. */
  | 'connecting'
  | 'open'
  /** Lost the connection; retrying. */
  | 'reconnecting'
  /** No stored session for this room on this device. */
  | 'noSession'
  /** Session not valid (room gone, link reissued…). Session cleared. */
  | 'unauthorized'
  /** Removed by staff. Session cleared. */
  | 'removed'
  | 'expired'
  /** The service administrator closed the room. */
  | 'closed';

type Terminal = 'unauthorized' | 'removed' | 'expired' | 'closed';

export type CmdResult = { ok: true; data?: { links?: RoomLinks } } | { ok: false; error: ErrorCode | 'network' };

export interface SendOptions {
  /** Don't toast a failure (e.g. tentative selections). */
  quiet?: boolean;
}

export type SendFn = (cmd: Command, opts?: SendOptions) => Promise<CmdResult>;

export interface RoomConn {
  view: RoomView | null;
  status: ConnStatus;
  /** serverNow − Date.now() (ms). */
  clockOffset: number;
  send: SendFn;
}

const PING_MS = 25_000;
const ACK_TIMEOUT_MS = 10_000;
const RATE_LIMIT_WAIT_MS = 10_000;

interface PendingCmd {
  msg: Extract<ClientMessage, { type: 'cmd' }>;
  resolve: (r: CmdResult) => void;
  quiet: boolean;
  sentAt: number | null;
}

function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function useRoom(roomId: string): RoomConn {
  const toast = useToast();
  const lang = useLang();
  const toastRef = useRef({ toast, lang });
  toastRef.current = { toast, lang };
  const showError = useCallback((code: string) => {
    const { toast: tt, lang: l } = toastRef.current;
    tt.push('error', translateError(l, code));
  }, []);

  const [view, setView] = useState<RoomView | null>(null);
  const viewRef = useRef<RoomView | null>(null);
  const [status, setStatus] = useState<ConnStatus>(() => (loadSession(roomId) ? 'connecting' : 'noSession'));
  const [clockOffset, setClockOffset] = useState(0);
  const offsetRef = useRef<number | null>(null);
  const pendingRef = useRef(new Map<string, PendingCmd>());
  /** Set once the room ended for this client (unauthorized, removed, expired, closed). */
  const terminalRef = useRef<Terminal | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const authedRef = useRef(false);

  const transmit = useCallback((p: PendingCmd) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !authedRef.current) return;
    ws.send(JSON.stringify(p.msg));
    p.sentAt = Date.now();
  }, []);

  useEffect(() => {
    setView(null);
    viewRef.current = null;
    const stored = loadSession(roomId);
    if (!stored) {
      setStatus('noSession');
      return;
    }
    setStatus('connecting');
    terminalRef.current = null;
    let stopped = false;
    let retry = 0;
    let notBefore = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const pending = pendingRef.current;

    const failAll = (error: ErrorCode | 'network') => {
      for (const p of pending.values()) p.resolve({ ok: false, error });
      pending.clear();
    };

    /** Terminal states: stop reconnecting. */
    const finish = (s: ConnStatus, clear: boolean) => {
      if (stopped) return;
      stopped = true;
      const terminal: Terminal = s === 'expired' || s === 'removed' || s === 'closed' ? s : 'unauthorized';
      terminalRef.current = terminal;
      clearTimeout(retryTimer);
      if (clear) clearSession(roomId);
      setStatus(s);
      failAll(terminal);
      wsRef.current?.close();
      wsRef.current = null;
    };

    const scheduleReconnect = () => {
      retry++;
      const backoff = Math.min(15_000, 500 * 2 ** Math.min(retry, 5)) * (0.5 + Math.random() * 0.5);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, Math.max(backoff, notBefore - Date.now()));
    };

    const syncClock = (serverNow: number) => {
      const off = serverNow - Date.now();
      const prev = offsetRef.current;
      const next = prev === null || Math.abs(off - prev) > 2000 ? off : prev * 0.7 + off * 0.3;
      offsetRef.current = next;
      setClockOffset(Math.round(next));
    };

    function connect() {
      if (stopped) return;
      authedRef.current = false;
      let sock: WebSocket;
      try {
        sock = new WebSocket(roomWsUrl(roomId));
      } catch {
        setStatus('reconnecting');
        scheduleReconnect();
        return;
      }
      wsRef.current = sock;
      sock.onopen = () => {
        const auth: ClientMessage = { type: 'auth', session: stored!.session };
        sock.send(JSON.stringify(auth));
      };
      sock.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'state': {
            viewRef.current = msg.view;
            setView(msg.view);
            syncClock(msg.view.serverNow);
            if (!authedRef.current) {
              authedRef.current = true;
              retry = 0;
              setStatus('open');
              // Resend everything not yet acknowledged, with the same commandId.
              for (const p of pending.values()) transmit(p);
            }
            break;
          }
          case 'ack': {
            const p = pending.get(msg.commandId);
            if (!p) break;
            pending.delete(msg.commandId);
            if (msg.ok) p.resolve({ ok: true, data: msg.data });
            else {
              if (!p.quiet) showError(msg.error);
              p.resolve({ ok: false, error: msg.error });
            }
            break;
          }
          case 'error':
            if (msg.error === 'unauthorized') finish('unauthorized', true);
            else if (msg.error === 'removed') finish('removed', true);
            else if (msg.error === 'expired') finish('expired', false);
            else if (msg.error === 'closed') finish('closed', true);
            else if (msg.error === 'rate_limited') {
              notBefore = Date.now() + RATE_LIMIT_WAIT_MS;
              showError(msg.error);
            } else showError(msg.error);
            break;
          case 'pong':
            break;
        }
      };
      sock.onclose = (ev) => {
        if (wsRef.current === sock) wsRef.current = null;
        authedRef.current = false;
        if (stopped) return;
        if (ev.code === WS_CLOSE.unauthorized) return finish('unauthorized', true);
        if (ev.code === WS_CLOSE.removed) return finish('removed', true);
        if (ev.code === WS_CLOSE.expired) return finish('expired', false);
        if (ev.code === WS_CLOSE.closed) return finish('closed', true);
        if (ev.code === WS_CLOSE.rateLimited || ev.code === 1013) notBefore = Date.now() + RATE_LIMIT_WAIT_MS;
        for (const p of pending.values()) p.sentAt = null;
        setStatus('reconnecting');
        scheduleReconnect();
      };
      sock.onerror = () => {
        /* onclose follows */
      };
    }

    connect();

    const ping = setInterval(() => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' } satisfies ClientMessage));
    }, PING_MS);

    // Watchdog: an open socket that stops acknowledging is treated as dead.
    const watchdog = setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      for (const p of pending.values()) {
        if (p.sentAt !== null && now - p.sentAt > ACK_TIMEOUT_MS) {
          ws.close(3000, 'ack timeout');
          return;
        }
      }
    }, 2000);

    const wake = () => {
      if (stopped || wsRef.current || Date.now() < notBefore) return;
      clearTimeout(retryTimer);
      connect();
    };
    const onVisible = () => document.visibilityState === 'visible' && wake();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(ping);
      clearInterval(watchdog);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
      wsRef.current?.close(1000);
      wsRef.current = null;
      failAll('network');
    };
  }, [roomId, showError, transmit]);

  const send = useCallback<SendFn>(
    (cmd, opts) =>
      new Promise<CmdResult>((resolve) => {
        // The room has ended for this client: nothing will ever be sent, so answer at once.
        if (terminalRef.current) return resolve({ ok: false, error: terminalRef.current });
        const commandId = uuid();
        const rev = viewRef.current?.revision;
        const msg: PendingCmd['msg'] = { type: 'cmd', commandId, ...(rev !== undefined ? { expectedRevision: rev } : {}), cmd };
        const p: PendingCmd = { msg, resolve, quiet: !!opts?.quiet, sentAt: null };
        pendingRef.current.set(commandId, p);
        // Sent now if connected; otherwise queued and sent after the next successful auth.
        transmit(p);
      }),
    [transmit],
  );

  return { view, status, clockOffset, send };
}
