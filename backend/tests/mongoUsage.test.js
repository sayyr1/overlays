import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Tournament from '../models/Tournament.js';
import OverlayState from '../models/OverlayState.js';
import ObsBridge from '../models/ObsBridge.js';
import Sponsor from '../models/Sponsor.js';
import { createPoolMetrics, mongoOptions } from '../services/database.js';
import { clearOverlayContent, getOverlaySnapshot } from '../services/overlayStateService.js';
import { bridgePoll, getBridge } from '../services/remoteObsAudio.js';

const id = 'a'.repeat(24);
const overlay = t => {
  clearOverlayContent();
  const store = { revision: 1, name: 'Uno', active: true, loads: 0, writes: 0, temporaryGraphic: null };
  t.mock.method(OverlayState, 'findOne', async () => ({ ...store }));
  t.mock.method(OverlayState, 'findOneAndUpdate', async () => { store.writes += 1; return { ...store }; });
  t.mock.method(Tournament, 'findById', async () => { store.loads += 1; return store.name && { _id: id, name: store.name, active: store.active }; });
  t.mock.method(Sponsor, 'find', () => ({ lean: async () => [] }));
  return store;
};

test('the pool is bounded and releases idle connections', () => {
  assert.deepEqual([mongoOptions.maxPoolSize, mongoOptions.minPoolSize, mongoOptions.maxIdleTimeMS, mongoOptions.serverSelectionTimeoutMS, mongoOptions.waitQueueTimeoutMS], [5, 0, 30000, 5000, 5000]);
});
test('repeated reads of the output never write and reuse the content of the same revision', async t => {
  const store = overlay(t);
  await Promise.all([getOverlaySnapshot(id), getOverlaySnapshot(id)]);
  await getOverlaySnapshot(id);
  assert.deepEqual([store.loads, store.writes], [1, 0]);
});
test('a new revision is served at once, and graphics never come from memory', async t => {
  const store = overlay(t);
  await getOverlaySnapshot(id);
  Object.assign(store, { name: 'Dos', revision: 2, temporaryGraphic: { type: 'gol' } });
  const next = await getOverlaySnapshot(id);
  assert.deepEqual([next.tournament.name, next.revision, next.graphics.temporary.type], ['Dos', 2, 'gol']);
});
test('content without a new revision is refreshed after 15 seconds', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const store = overlay(t);
  await getOverlaySnapshot(id);
  store.name = 'Dos';
  t.mock.timers.tick(15001);
  assert.equal((await getOverlaySnapshot(id)).tournament.name, 'Dos');
});
test('a failed read is not remembered', async t => {
  overlay(t);
  const failure = t.mock.method(Sponsor, 'find', () => ({ lean: async () => { throw new Error('sin conexión'); } }));
  await assert.rejects(getOverlaySnapshot(id));
  failure.mock.mockImplementation(() => ({ lean: async () => [] }));
  assert.equal((await getOverlaySnapshot(id)).tournament.name, 'Uno');
});
test('an inactive event leaves the permanent output empty, and a missing one is not created', async t => {
  const store = overlay(t);
  store.active = false;
  assert.equal(await getOverlaySnapshot(id, { onlyActive: true }), null);
  assert.equal((await getOverlaySnapshot(id)).tournament.name, 'Uno');
  t.mock.method(OverlayState, 'findOne', async () => null);
  t.mock.method(Tournament, 'exists', async () => null);
  assert.equal(await getOverlaySnapshot(id), null);
  assert.equal(store.writes, 0);
});
test('an identical bridge report is stored every 5 seconds; anything new is stored at once', async t => {
  let writes = 0;
  const status = { connected: true, volumePercent: 80, scenes: { list: ['Cancha'], current: 'Cancha' } };
  const bridge = { _id: 'bridge', agentId: 'one', heartbeatAt: new Date(), status, commands: [] };
  t.mock.method(ObsBridge, 'findOneAndUpdate', () => { writes += 1; return { lean: async () => bridge }; });
  const poll = (changes = {}, report = structuredClone(status), done = [], agent = 'one') => bridgePoll({ ...bridge, ...changes }, agent, report, done);
  const command = { id: 'c', kind: 'scene', sceneName: 'Final', expiresAt: new Date(Date.now() + 8000) };
  assert.deepEqual((await poll({ commands: [command] })).commands, [command]);
  assert.equal(writes, 0, 'a pending order is delivered without writing');
  await poll({ heartbeatAt: new Date(Date.now() - 5000) }); assert.equal(writes, 1);
  await poll({}, { ...status, volumePercent: 40 }); assert.equal(writes, 2);
  await poll({ commands: [command] }, undefined, ['c']); assert.equal(writes, 3);
  await poll({ commands: [{ ...command, expiresAt: new Date(0) }] }); assert.equal(writes, 4);
  await poll({}, undefined, [], 'two'); assert.equal(writes, 5, 'another computer must still claim the bridge');
});
test('reading the bridge does not write', async t => {
  t.mock.method(ObsBridge, 'findOne', () => ({ select: () => ({ lean: async () => ({ key: 'home' }) }) }));
  const write = t.mock.method(ObsBridge, 'findOneAndUpdate', () => { throw new Error('no debe escribir'); });
  assert.equal((await getBridge()).key, 'home');
  assert.equal(write.mock.callCount(), 0);
});
test('pool metrics count connections without exposing addresses', t => {
  t.mock.method(console, 'warn', () => {});
  const client = new EventEmitter(), metrics = createPoolMetrics();
  metrics.watch(client);
  const connection = { address: 'secreto.mongodb.net:27017', connectionId: 1 };
  client.emit('connectionCheckOutStarted'); client.emit('connectionCreated', connection); client.emit('connectionCheckedOut', connection);
  client.emit('connectionCheckOutStarted');
  assert.deepEqual([metrics.view().open, metrics.view().inUse, metrics.view().waiting], [1, 1, 1]);
  client.emit('connectionCheckOutFailed', { reason: 'timeout' }); client.emit('connectionCheckedIn', connection); client.emit('connectionClosed', connection);
  const view = metrics.view();
  assert.deepEqual([view.open, view.inUse, view.waiting, view.checkOutFailed, view.peakOpen], [0, 0, 0, 1, 1]);
  assert.equal(JSON.stringify(view).includes('mongodb.net'), false);
});
