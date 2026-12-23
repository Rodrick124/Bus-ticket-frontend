// Live updates from the backend over Socket.IO. Its docs/realtime.md describes the rooms and events.
// An event only says that something changed: pages then ask the REST API again, so the API stays the
// source of truth. Nothing is replayed after a lost connection, so pages also ask again once it is back.
import type { Socket } from 'socket.io-client';
import { config } from '../config.ts';
import type { RealtimeEvent, RealtimeMessages } from '../types/realtime.ts';
import { getAccessToken, refreshSession } from './api.ts';

/** How long to wait after the server refuses a connection. It counts attempts per minute. */
const RETRY_MS = 60_000;
/** Moving between two pages about the same trip should not leave its room and join it again. */
const LINGER_MS = 1000;
/** The server allows 30 subscriptions in 10 seconds. */
const SUBSCRIBE_AGAIN_MS = 10_000;
const ACK_MS = 5000;

const MESSAGES: (keyof RealtimeMessages)[] = [
  'seats:changed', 'trip:updated', 'booking:updated', 'notification:new', 'alert',
];

// The demo's trips and bookings have other IDs, which the server would refuse.
const ROOM = /^((trip|booking|operator):[0-9a-f]{24}|admin)$/;

type Auth = (send: (data: { token?: string }) => void) => void;
type SubscribeAnswer = { ok: true } | { ok: false; error: { code: string } };

export interface RealtimeOptions {
  /** Makes a socket that has not connected yet. */
  createSocket: (auth: Auth) => Promise<Socket>;
  getToken: () => string | null;
  /** A new access token, or null when the user is signed out. */
  refreshToken: () => Promise<string | null>;
  /** The server ended the session: the account may have a new role, or be signed out. */
  onSessionEnded?: () => void;
}

export function createRealtime({ createSocket, getToken, refreshToken, ...options }: RealtimeOptions) {
  const listeners = new Set<(event: RealtimeEvent) => void>();
  const rooms = new Map<string, number>();
  const joined = new Set<string>();
  let onSessionEnded = options.onSessionEnded;
  /** Undefined until the session check ends, and null for visitors. */
  let identity: string | null | undefined;
  let socket: Socket | null = null;
  let opening = false;
  let connectedBefore = false;
  /** Refusals since the last connection that lasted. */
  let refusals = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let stableTimer: ReturnType<typeof setTimeout> | undefined;

  const emit = (event: RealtimeEvent) => {
    for (const listener of [...listeners]) listener(event);
  };
  // Visitors only need a connection while they look at a trip.
  const isWanted = () => Boolean(identity) || (identity === null && rooms.size > 0);

  async function subscribe(room: string) {
    const current = socket;
    if (!current?.connected) return;
    let again = false;
    try {
      const answer: SubscribeAnswer = await current.timeout(ACK_MS).emitWithAck('subscribe', { room });
      if (answer.ok) {
        if (current.connected && rooms.has(room)) joined.add(room);
      } else again = answer.error.code === 'RATE_LIMITED';
    } catch {
      again = true; // No answer in time.
    }
    if (again) {
      setTimeout(() => {
        if (rooms.has(room) && !joined.has(room)) subscribe(room);
      }, SUBSCRIBE_AGAIN_MS);
    }
  }

  function stopTimers() {
    clearTimeout(retryTimer);
    clearTimeout(stableTimer);
    retryTimer = undefined;
  }

  /** The server closed or refused the connection, so Socket.IO will not try again by itself. */
  function recover(refused?: string) {
    if (retryTimer !== undefined) return;
    refusals += 1;
    const wait = refusals > 1 || refused === 'RATE_LIMITED' ? RETRY_MS : 0;
    const current = socket;
    retryTimer = setTimeout(async () => {
      if (identity && refused !== 'RATE_LIMITED') {
        let token: string | null;
        try {
          token = await refreshToken();
        } catch {
          // The API can't be reached either.
          if (socket === current) {
            retryTimer = undefined;
            recover(refused);
          }
          return;
        }
        if (socket !== current) return;
        onSessionEnded?.();
        // Signed out. `setIdentity` connects again once the app knows.
        if (!token) {
          retryTimer = undefined;
          return;
        }
      }
      if (socket !== current) return;
      retryTimer = undefined;
      if (isWanted()) current?.connect();
    }, wait);
  }

  function authenticate(send: (data: { token?: string }) => void) {
    const token = getToken();
    if (token || !identity) {
      send(token ? { token } : {});
      return;
    }
    refreshToken().then(
      (next) => send(next ? { token: next } : {}),
      () => send({}),
    );
  }

  function bind(current: Socket) {
    current.on('connect', async () => {
      stableTimer = setTimeout(() => { refusals = 0; }, RETRY_MS);
      const isReconnection = connectedBefore;
      connectedBefore = true;
      // Rooms are not restored. Join them first, so nothing falls between joining and asking again.
      joined.clear();
      await Promise.all([...rooms.keys()].map(subscribe));
      if (isReconnection && current === socket && current.connected) emit({ type: 'resync' });
    });
    current.on('disconnect', (reason) => {
      clearTimeout(stableTimer);
      joined.clear();
      if (current === socket && reason === 'io server disconnect') recover();
    });
    current.on('connect_error', (error) => {
      // `active` means Socket.IO tries again by itself, as after a network problem.
      if (current !== socket || current.active) return;
      recover((error as Error & { data?: { code?: string } }).data?.code);
    });
    for (const type of MESSAGES) {
      current.on(type, (data) => emit({ type, data } as RealtimeEvent));
    }
  }

  function close() {
    stopTimers();
    joined.clear();
    connectedBefore = false;
    refusals = 0;
    const current = socket;
    socket = null;
    current?.removeAllListeners();
    current?.disconnect();
  }

  async function update() {
    if (!isWanted()) {
      close();
      return;
    }
    if (socket || opening) return;
    opening = true;
    let next: Socket;
    try {
      next = await createSocket(authenticate);
    } catch {
      return; // The file didn't load. The next page that needs live updates tries again.
    } finally {
      opening = false;
    }
    if (!isWanted()) return;
    socket = next;
    bind(next);
    next.connect();
  }

  return {
    /** Who is signed in. The server ties a connection to one account, so a change opens a new one. */
    setIdentity(next: string | null | undefined) {
      if (next === identity) return;
      identity = next;
      close();
      update();
    },

    /** Follow a room until the returned function is called. */
    join(room: string) {
      if (!ROOM.test(room)) return () => {};
      rooms.set(room, (rooms.get(room) ?? 0) + 1);
      if (!joined.has(room) && rooms.get(room) === 1) subscribe(room);
      update();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        setTimeout(() => {
          const left = (rooms.get(room) ?? 1) - 1;
          if (left > 0) {
            rooms.set(room, left);
            return;
          }
          rooms.delete(room);
          if (joined.delete(room)) socket?.emit('unsubscribe', { room }, () => {});
          update();
        }, LINGER_MS);
      };
    },

    /** Hear every event until the returned function is called. */
    listen(listener: (event: RealtimeEvent) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /** Whether changes in this room arrive by themselves right now. */
    isFollowing: (room: string) => joined.has(room),

    setOnSessionEnded(next: () => void) { onSessionEnded = next; },
    emit,
  };
}

export type Realtime = ReturnType<typeof createRealtime>;

const socketUrl = () => config.socketUrl || new URL(config.apiUrl, window.location.href).origin;

export const realtime = createRealtime({
  async createSocket(auth) {
    // Loaded when first needed, so the demo never downloads it.
    const { io } = await import('socket.io-client');
    return io(socketUrl(), {
      auth, autoConnect: false, transports: ['websocket'], reconnectionDelayMax: 30_000,
    });
  },
  getToken: getAccessToken,
  refreshToken: async () => (await refreshSession())?.accessToken ?? null,
});

/**
 * The demo's stand-in: a change made in another tab of this browser arrives like one from a server.
 * INTEGRATION PLACEHOLDER: with the backend, trips and bookings are still demo data, so this runs
 * then too. Delete it once they come from the backend.
 */
export function followDemoData(key: string, target: Pick<Realtime, 'emit'> = realtime) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) target.emit({ type: 'changed' });
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
