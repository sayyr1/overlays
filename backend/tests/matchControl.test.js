import test from 'node:test';
import assert from 'node:assert/strict';
import SportsMatch from '../models/SportsMatch.js';
import SportsEvent from '../models/SportsEvent.js';
import Tournament from '../models/Tournament.js';
import OverlayState from '../models/OverlayState.js';
import { obsAudio } from '../services/obsAudioService.js';
import { runMatchControl, undoLastAction } from '../services/matchControlService.js';
import { currentElapsedSeconds } from '../services/sportsClock.js';

const ids = { match: 'a'.repeat(24), cup: 'b'.repeat(24), home: 'c'.repeat(24), away: 'd'.repeat(24) };
const get = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
const set = (object, path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((node, key) => (node[key] ??= {}), object)[last] = value; };
const plain = value => (value instanceof Date ? value.getTime() : value ?? null);

// A tiny store with MongoDB's rule that matters here: filter and update are one atomic step.
const setup = (t, extra = {}) => {
  const store = { match: { _id: ids.match, tournament: ids.cup, homeTeam: ids.home, awayTeam: ids.away, ...extra }, events: [], graphics: [] };
  t.mock.method(SportsMatch, 'findById', () => ({ lean: async () => structuredClone(store.match) }));
  t.mock.method(SportsMatch, 'findOneAndUpdate', async (filter, update) => {
    if (!filter.$and.every(guard => Object.entries(guard).every(([path, value]) => plain(get(store.match, path)) === plain(value)))) return null;
    for (const [path, value] of Object.entries(update.$set)) set(store.match, path, value);
    return SportsMatch.hydrate(structuredClone(store.match));
  });
  t.mock.method(SportsEvent, 'create', async event => { store.events.push({ ...structuredClone({ type: event.type, reversible: event.reversible, changes: event.changes, clockDelta: event.clockDelta }), _id: store.events.length, undoneAt: null }); });
  t.mock.method(SportsEvent, 'findOneAndUpdate', () => ({ lean: async () => { const event = store.events.findLast(item => item.reversible && !item.undoneAt); if (event) event.undoneAt = new Date(); return event || null; } }));
  t.mock.method(OverlayState, 'findOneAndUpdate', async (_, update) => { if (update.$set) store.graphics.push(update.$set.temporaryGraphic); return { revision: 1 }; });
  t.mock.method(Tournament, 'findById', async () => null);
  t.mock.method(obsAudio, 'notify', async () => {});
  store.run = (action, input) => runMatchControl({ matchId: ids.match, input: { action, ...input } });
  store.undo = () => undoLastAction({ matchId: ids.match });
  store.elapsed = () => currentElapsedSeconds(store.match.clock);
  return store;
};

test('simultaneous goals from two devices are all counted', async t => {
  const store = setup(t);
  await Promise.all([store.run('goal_home'), store.run('goal_home'), store.run('goal_away')]);
  assert.deepEqual([store.match.score.home, store.match.score.away], [2, 1]);
});
test('score and statistic corrections are relative and never negative', async t => {
  const store = setup(t, { score: { home: 1, away: 0 } });
  await Promise.all([store.run('score_adjust', { side: 'home', delta: 1 }), store.run('goal_home')]);
  assert.equal(store.match.score.home, 3);
  await store.run('score_adjust', { side: 'away', delta: -1 });
  assert.equal(store.match.score.away ?? 0, 0);
  await Promise.all([store.run('stats', { side: 'home', field: 'corners', delta: 1 }), store.run('stats', { side: 'home', field: 'corners', delta: 1 })]);
  assert.equal(store.match.stats.home.corners, 2);
  await store.run('stats', { side: 'home', field: 'possession', delta: 5 });
  assert.deepEqual([store.match.stats.home.possession, store.match.stats.away.possession], [55, 45]);
  await assert.rejects(store.run('score_adjust', { side: 'x', delta: 1 }), { status: 400 });
});
test('undoing a goal keeps the clock paused afterwards', async t => {
  const store = setup(t, { clock: { running: true, elapsedSeconds: 0, startedAt: new Date(Date.now() - 600000), period: 'Primer tiempo' } });
  await store.run('goal_home');
  await store.run('clock_pause');
  await store.undo();
  assert.equal(store.match.score.home, 0);
  assert.equal(store.match.clock.running, false);
  assert.ok(Math.abs(store.elapsed() - 600) <= 1);
});
test('undo reverses cards and statistics, one action at a time', async t => {
  const store = setup(t);
  await store.run('stats', { side: 'away', field: 'shots', delta: 1 });
  await store.run('graphic', { type: 'yellow_card', team: ids.away });
  assert.equal(store.match.discipline.away.yellowCards, 1);
  await store.undo();
  assert.equal(store.match.discipline.away.yellowCards, 0);
  assert.equal(store.match.stats.away.shots, 1);
  await store.undo();
  assert.equal(store.match.stats.away.shots, 0);
  await assert.rejects(store.undo(), /No hay una acción reversible/);
});
test('undoing a clock correction resumes it, or only fixes the seconds if it moved on', async t => {
  const store = setup(t, { clock: { running: true, elapsedSeconds: 0, startedAt: new Date(Date.now() - 600000), period: 'Primer tiempo' } });
  await store.run('clock_add', { seconds: -60 });
  await store.undo();
  assert.equal(store.match.clock.running, true);
  assert.ok(Math.abs(store.elapsed() - 600) <= 1);
  await store.run('clock_add', { seconds: 60 });
  await store.run('clock_start');
  await store.undo();
  assert.equal(store.match.clock.running, true);
  assert.ok(Math.abs(store.elapsed() - 600) <= 1);
});
test('cards on air count for their team and are recorded; removing one shows nothing', async t => {
  const store = setup(t);
  await store.run('graphic', { type: 'red_card', data: { team: ids.home } });
  assert.equal(store.match.discipline.home.redCards, 1);
  assert.equal(store.events.at(-1).type, 'tarjeta_roja');
  assert.equal(store.graphics.at(-1).type, 'red_card');
  await store.run('discipline', { side: 'home', field: 'redCards', delta: -1 });
  assert.equal(store.match.discipline.home.redCards, 0);
  assert.equal(store.graphics.at(-1), undefined);
  assert.equal(store.events.at(-1).type, 'correccion_tarjeta');
});
test('the screen music is a permanent layer that never touches the match', async t => {
  const store = setup(t);
  const writes = [];
  t.mock.method(OverlayState, 'findOneAndUpdate', async (_, update) => { writes.push(update.$set.screenMusic); return { revision: 1 }; });
  await store.run('layer', { field: 'screenMusic', visible: true });
  await store.run('layer', { field: 'screenMusic', visible: false });
  assert.deepEqual(writes, [true, false]);
  assert.equal(store.events.length, 0);
  await assert.rejects(store.run('layer', { field: 'revision', visible: true }), { status: 400 });
});
