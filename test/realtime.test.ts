// The live connection, against a stand-in for the socket. docs/realtime.md in the backend describes
// how the real server behaves.
import type { Socket } from 'socket.io-client';
import {
  afterEach, beforeEach, expect, test, vi,
} from 'vitest';
import { createRealtime, type Realtime } from '../src/services/realtime.ts';
import type { RealtimeEvent } from '../src/types/realtime.ts';

const TRIP = `trip:${'a'.repeat(24)}`;
const OTHER = `trip:${'b'.repeat(24)}`;

type Handler = (...args: any[]) => void;

class FakeSocket {
  connected = false;
  active = false;
  handlers = new Map<string, Handler[]>();
  /** What each connection attempt sent to prove who it is. */
  auths: { token?: string }[] = [];
  sent: string[] = [];
  answer: (room: string) => unknown = (room) => ({ ok: true, room });
  auth: (send: (data: { token?: string }) => void) => void;

  constructor(auth: FakeSocket['auth']) { this.auth = auth; }
  on(name: string, handler: Handler) {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]);
  }
  removeAllListeners() { this.handlers.clear(); }
  connect() { this.auth((data) => { this.auths.push(data); }); }
  disconnect() { this.connected = false; }
  timeout() { return this; }
  async emitWithAck(name: string, { room }: { room: string }) {
    this.sent.push(`${name} ${room}`);
    return this.answer(room);
  }
  emit(name: string, { room }: { room: string }) { this.sent.push(`${name} ${room}`); }

  // What the server does.
  receive(name: string, ...args: unknown[]) {
    for (const handler of this.handlers.get(name) ?? []) handler(...args);
  }
  async accept() {
    this.connected = true;
    this.receive('connect');
    await vi.advanceTimersByTimeAsync(0);
  }
  refuse(code?: string) {
    this.receive('connect_error', Object.assign(new Error('refused'), code && { data: { code } }));
  }
  drop(reason: string) {
    this.connected = false;
    this.receive('disconnect', reason);
  }
}

let sockets: FakeSocket[];
let token: string | null;
let refreshToken: ReturnType<typeof vi.fn<() => Promise<string | null>>>;
let onSessionEnded: ReturnType<typeof vi.fn<() => void>>;
let live: Realtime;
let events: RealtimeEvent[];
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  token = 'first';
  refreshToken = vi.fn(async () => { token = 'second'; return token; });
  onSessionEnded = vi.fn();
  live = createRealtime({
    createSocket: async (auth) => {
      const socket = new FakeSocket(auth);
      sockets.push(socket);
      return socket as unknown as Socket;
    },
    getToken: () => token,
    refreshToken,
    onSessionEnded,
  });
  events = [];
  live.listen((event) => events.push(event));
});
afterEach(() => { vi.useRealTimers(); });

async function signIn() {
  live.setIdentity('ama passenger');
  await settle();
  await sockets.at(-1)!.accept();
  return sockets.at(-1)!;
}

test('visitors connect without a token, and only while they follow a trip', async () => {
  token = null;
  live.join(TRIP);
  await settle();
  expect(sockets).toHaveLength(0); // The session check has not ended yet.

  live.setIdentity(null);
  await settle();
  const [socket] = sockets;
  expect(socket!.auths).toEqual([{}]);
  await socket!.accept();
  expect(socket!.sent).toEqual([`subscribe ${TRIP}`]);
  expect(live.isFollowing(TRIP)).toBe(true);
});

test('leaves a room when its last follower goes, and then disconnects visitors', async () => {
  live.setIdentity(null);
  const first = live.join(TRIP);
  const second = live.join(TRIP);
  await settle();
  const [socket] = sockets;
  await socket!.accept();
  first();
  first(); // Calling it twice counts once.
  await settle(2000);
  expect(live.isFollowing(TRIP)).toBe(true);
  second();
  await settle(2000);
  expect(socket!.sent).toEqual([`subscribe ${TRIP}`, `unsubscribe ${TRIP}`]);
  expect(socket!.connected).toBe(false);
});

test('moving to another page about the same trip keeps its room', async () => {
  live.setIdentity(null);
  const release = live.join(TRIP);
  await settle();
  await sockets[0]!.accept();
  release();
  live.join(TRIP);
  await settle(2000);
  expect(sockets).toHaveLength(1);
  expect(sockets[0]!.sent).toEqual([`subscribe ${TRIP}`]);
});

test('never asks for the demo’s rooms, which the server would refuse', async () => {
  const socket = await signIn();
  live.join('trip:demo-1-20261224-0700')();
  live.join('booking:TH-ABC234');
  await settle(2000);
  expect(socket.sent).toEqual([]);
});

test('after a lost connection it joins its rooms again, then says to load again', async () => {
  const socket = await signIn();
  live.join(TRIP);
  live.join(OTHER);
  await settle();
  expect(events).toEqual([]);
  socket.sent = [];
  socket.drop('transport close');
  expect(live.isFollowing(TRIP)).toBe(false);
  // Socket.IO connects again by itself after a network problem.
  await settle(5000);
  expect(refreshToken).not.toHaveBeenCalled();
  await socket.accept();
  expect(socket.sent).toEqual([`subscribe ${TRIP}`, `subscribe ${OTHER}`]);
  expect(events).toEqual([{ type: 'resync' }]);
});

test('an ended session gets a new token, checks the account and connects again', async () => {
  const socket = await signIn();
  live.join(TRIP);
  await settle();
  socket.receive('session:ended', { reason: 'Access token expired' });
  socket.drop('io server disconnect');
  await settle();
  expect(refreshToken).toHaveBeenCalledOnce();
  expect(onSessionEnded).toHaveBeenCalledOnce();
  expect(socket.auths).toEqual([{ token: 'first' }, { token: 'second' }]);
  await socket.accept();
  expect(events).toEqual([{ type: 'resync' }]);
  expect(live.isFollowing(TRIP)).toBe(true);
});

test('an old token is refused once, then renewed', async () => {
  live.setIdentity('ama passenger');
  await settle();
  sockets[0]!.refuse('UNAUTHORIZED');
  await settle();
  expect(sockets[0]!.auths).toEqual([{ token: 'first' }, { token: 'second' }]);
});

test('a server that keeps refusing is not asked more than once a minute', async () => {
  live.setIdentity('ama passenger');
  await settle();
  const [socket] = sockets;
  socket!.refuse('UNAUTHORIZED');
  await settle();
  for (let count = 0; count < 3; count += 1) {
    socket!.refuse('UNAUTHORIZED');
    await settle(59_000);
    expect(socket!.auths).toHaveLength(2 + count);
    await settle(1000);
    expect(socket!.auths).toHaveLength(3 + count);
  }
});

test('too many connections: waits a minute and keeps the token', async () => {
  live.setIdentity('ama passenger');
  await settle();
  sockets[0]!.refuse('RATE_LIMITED');
  await settle(59_000);
  expect(sockets[0]!.auths).toHaveLength(1);
  await settle(1000);
  expect(sockets[0]!.auths).toHaveLength(2);
  expect(refreshToken).not.toHaveBeenCalled();
});

test('a network error is left to Socket.IO', async () => {
  live.setIdentity('ama passenger');
  await settle();
  sockets[0]!.active = true;
  sockets[0]!.refuse();
  await settle(120_000);
  expect(sockets[0]!.auths).toHaveLength(1);
  expect(refreshToken).not.toHaveBeenCalled();
});

test('when the session is over it stops, and says so', async () => {
  const socket = await signIn();
  refreshToken.mockResolvedValue(null);
  socket.drop('io server disconnect');
  await settle(120_000);
  expect(onSessionEnded).toHaveBeenCalledOnce();
  expect(socket.auths).toHaveLength(1);
});

test('tries again later when the token can’t be renewed because the API is away', async () => {
  const socket = await signIn();
  refreshToken.mockRejectedValueOnce(new Error('Network Error'));
  socket.drop('io server disconnect');
  await settle();
  expect(socket.auths).toHaveLength(1);
  await settle(60_000);
  expect(socket.auths).toHaveLength(2);
});

test('another account gets its own connection, and the old one goes quiet', async () => {
  const first = await signIn();
  token = 'other';
  live.setIdentity('admin@example.com admin');
  await settle();
  expect(first.connected).toBe(false);
  first.receive('booking:updated', {});
  expect(events).toEqual([]);
  expect(sockets).toHaveLength(2);
  expect(sockets[1]!.auths).toEqual([{ token: 'other' }]);
  await sockets[1]!.accept();
  expect(events).toEqual([]); // A first connection has missed nothing.
});

test('passes events on until a listener stops', async () => {
  const socket = await signIn();
  const heard: RealtimeEvent[] = [];
  const stop = live.listen((event) => heard.push(event));
  socket.receive('seats:changed', { tripId: '1' });
  stop();
  socket.receive('seats:changed', { tripId: '2' });
  expect(heard).toEqual([{ type: 'seats:changed', data: { tripId: '1' } }]);
  expect(events).toHaveLength(2);
});

test('a busy server is asked for the room again later, and a refusal is final', async () => {
  const socket = await signIn();
  socket.answer = () => ({ ok: false, error: { code: 'RATE_LIMITED', message: '' } });
  live.join(TRIP);
  await settle();
  expect(live.isFollowing(TRIP)).toBe(false);
  socket.answer = (room) => (room === TRIP ? { ok: true } : { ok: false, error: { code: 'FORBIDDEN' } });
  live.join(OTHER);
  await settle(30_000);
  expect(live.isFollowing(TRIP)).toBe(true);
  expect(socket.sent.filter((item) => item.endsWith(OTHER))).toHaveLength(1);
});
