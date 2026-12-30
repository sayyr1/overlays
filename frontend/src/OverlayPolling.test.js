import React from 'react';
import { act, render, screen } from '@testing-library/react';
import pollWhileVisible from './utils/pollWhileVisible';
import App from './App';
jest.mock('./components/overlay/OverlayComposition', () => ({ snapshot }) => <div>{snapshot ? `Revisión ${snapshot.revision}` : 'Salida vacía'}</div>);
let mockPusher;
jest.mock('pusher-js', () => function Pusher() {
  const channel = {}, connection = {};
  mockPusher = { channel, connection };
  return { subscribe: () => ({ bind: (name, fn) => { channel[name] = fn; } }), connection: { bind: (name, fn) => { connection[name] = fn; } }, disconnect: () => {} };
});

const state = revision => ({ tournamentId: 'A', revision });
let revision;
const reads = () => global.fetch.mock.calls.filter(([url]) => /\/overlay\/output\?/.test(url)).length;
const wait = async ms => { for (let passed = 0; passed < ms; passed += 1000) await act(async () => { jest.advanceTimersByTime(1000); }); };
beforeEach(async () => {
  jest.useFakeTimers(); revision = 1; mockPusher = null;
  window.__VITE_PUSHER_KEY__ = 'key'; window.__VITE_PUSHER_CLUSTER__ = 'cluster';
  window.history.pushState({}, '', '/overlay/programa?token=permanent');
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ outputRevision: 1, snapshot: state(revision) }) }));
  render(<App />);
  await act(async () => {});
});
afterEach(() => { delete window.__VITE_PUSHER_KEY__; delete window.__VITE_PUSHER_CLUSTER__; window.history.pushState({}, '', '/'); jest.useRealTimers(); });
const subscribe = () => act(async () => { mockPusher.channel['pusher:subscription_succeeded'](); });

test('polls every 2 s until Pusher is subscribed, then every 10 s, and every 2 s again if it drops', async () => {
  let before = reads(); await wait(10000);
  expect(reads() - before).toBe(5);
  await subscribe();
  before = reads(); await wait(20000);
  expect(reads() - before).toBe(2);
  act(() => mockPusher.connection.state_change({ current: 'unavailable' }));
  before = reads(); await wait(10000);
  expect(reads() - before).toBe(5);
});
test('a Pusher change is drawn without a request and confirmed at once', async () => {
  await subscribe();
  const before = reads();
  await act(async () => { mockPusher.channel['overlay-state'](state(7)); });
  expect(screen.getByText('Revisión 7')).toBeInTheDocument();
  expect(reads()).toBe(before);
  const beat = global.fetch.mock.calls.filter(([url]) => String(url).includes('/heartbeat')).at(-1);
  expect(JSON.parse(beat[1].body).stateRevision).toBe(7);
});
test('if Pusher stays connected but stops delivering, fast polling returns until it delivers again', async () => {
  await subscribe();
  revision = 2; await wait(12000);
  expect(screen.getByText('Revisión 2')).toBeInTheDocument();
  let before = reads(); await wait(10000);
  expect(reads() - before).toBe(5);
  await act(async () => { mockPusher.channel['overlay-state'](state(3)); });
  before = reads(); await wait(20000);
  expect(reads() - before).toBeLessThanOrEqual(2);
});
test('a notice received during a request triggers another one', async () => {
  await subscribe();
  let release;
  const answer = global.fetch;
  global.fetch = jest.fn(url => (/\/overlay\/output\?/.test(url) && !release ? new Promise(resolve => { release = () => resolve(answer(url)); }) : answer(url)));
  await act(async () => { mockPusher.channel['overlay-invalidated']({}); });
  await act(async () => { mockPusher.channel['overlay-invalidated']({}); });
  await act(async () => { release(); });
  await act(async () => {});
  expect(reads()).toBe(2);
});
test('a hidden panel stops asking and catches up when it is seen', () => {
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const refresh = jest.fn(), stop = pollWhileVisible(refresh, 3000);
  jest.advanceTimersByTime(9000); expect(refresh).not.toHaveBeenCalled();
  hidden.mockReturnValue(false); document.dispatchEvent(new Event('visibilitychange'));
  expect(refresh).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(3000); expect(refresh).toHaveBeenCalledTimes(2);
  stop(); jest.advanceTimersByTime(9000); expect(refresh).toHaveBeenCalledTimes(2);
  hidden.mockRestore();
});
