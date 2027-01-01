import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import SportsMatch from '../models/SportsMatch.js';
import SportsEvent from '../models/SportsEvent.js';
import Tournament from '../models/Tournament.js';
import OverlayState from '../models/OverlayState.js';
import { obsAudio } from '../services/obsAudioService.js';
import { runMatchControl, undoChanges, undoLastAction } from '../services/matchControlService.js';
import { currentElapsedSeconds } from '../services/sportsClock.js';
import router from '../routes/sports.js';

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
test('the shootout keeps every kick in order and its total counts only the scored ones', async t => {
  const store = setup(t, { score: { home: 1, away: 1 } });
  await store.run('penalty_home', { teamName: 'Local' });
  await store.run('penalty_away', { scored: false });
  await store.run('penalty_home', { scored: false });
  await store.run('penalty_away', { scored: true });
  assert.deepEqual([store.match.score.kicksHome, store.match.score.kicksAway], ['10', '01']);
  assert.deepEqual([store.match.score.penaltiesHome, store.match.score.penaltiesAway], [1, 1]);
  assert.deepEqual([store.match.score.home, store.match.score.away], [1, 1]);
  assert.equal(store.match.clock.period, 'Penales');
  assert.deepEqual(store.graphics.map(graphic => [graphic.type, graphic.data.side]), [['penal', 'home'], ['penalty_missed', 'away'], ['penalty_missed', 'home'], ['penal', 'away']]);
  assert.deepEqual(store.events.map(event => event.type), ['penal_convertido', 'penal_fallado', 'penal_fallado', 'penal_convertido']);
});
test('kicks sent at once from two devices are all kept', async t => {
  const store = setup(t);
  await Promise.all([store.run('penalty_home'), store.run('penalty_away'), store.run('penalty_home', { scored: false })]);
  assert.equal(store.match.score.kicksHome.length, 2);
  assert.equal(store.match.score.penaltiesHome, 1);
  assert.equal(store.match.score.kicksAway, '1');
});
test('a kick is corrected by its position or removed, without showing anything on air', async t => {
  const store = setup(t, { score: { home: 0, away: 0, kicksHome: '101', kicksAway: '11', penaltiesHome: 2, penaltiesAway: 2 } });
  await store.run('penalty_correct', { side: 'home', index: 1, scored: true });
  // The same correction from another device changes nothing.
  await store.run('penalty_correct', { side: 'home', index: 1, scored: true });
  assert.deepEqual([store.match.score.kicksHome, store.match.score.penaltiesHome], ['111', 3]);
  await store.run('penalty_correct', { side: 'away', delta: -1 });
  assert.deepEqual([store.match.score.kicksAway, store.match.score.penaltiesAway], ['1', 1]);
  assert.ok(store.graphics.every(graphic => graphic === undefined));
  assert.equal(store.events.at(-1).type, 'correccion_penales');
  await assert.rejects(store.run('penalty_correct', { side: 'away', index: 1, scored: false }), { status: 409 });
  for (const input of [{ side: 'x', delta: -1 }, { side: 'home' }, { side: 'home', delta: 1 }, { side: 'home', index: -1, scored: true }, { side: 'home', index: 0 }]) await assert.rejects(store.run('penalty_correct', input), { status: 400 });
  await assert.rejects(store.run('penalty_home', { scored: 'no' }), { status: 400 });
  assert.equal(store.match.score.kicksHome, '111');
});
test('undo removes the last kick, scored or missed, and the period it started', async t => {
  const store = setup(t, { clock: { running: false, elapsedSeconds: 5400, startedAt: null, period: 'Segundo tiempo' } });
  await store.run('penalty_home');
  await store.run('penalty_home', { scored: false });
  await store.undo();
  assert.deepEqual([store.match.score.kicksHome, store.match.score.penaltiesHome, store.match.clock.period], ['1', 1, 'Penales']);
  await store.undo();
  assert.deepEqual([store.match.score.kicksHome, store.match.score.penaltiesHome, store.match.clock.period], ['', 0, 'Segundo tiempo']);
  // Another kick got in first: the total never moves without its kicks.
  const late = { changes: [{ path: 'score.kicksHome', from: '', to: '1' }, { path: 'score.penaltiesHome', from: 0, to: 1 }] };
  assert.deepEqual(undoChanges({ score: { kicksHome: '11', penaltiesHome: 2 } }, late), {});
});
test('a match that only has the shootout total keeps it when more kicks arrive', async t => {
  const store = setup(t, { score: { home: 1, away: 1, penaltiesHome: 2, penaltiesAway: 1 } });
  await store.run('penalty_home', { scored: false });
  assert.deepEqual([store.match.score.kicksHome, store.match.score.penaltiesHome, store.match.score.penaltiesAway], ['110', 2, 1]);
  await store.undo();
  assert.deepEqual([store.match.score.kicksHome, store.match.score.penaltiesHome], ['', 2]);
});
test('the shootout only stores scored or missed kicks, up to a limit', async () => {
  const save = kicksHome => new SportsMatch({ tournament: ids.cup, homeTeam: ids.home, awayTeam: ids.away, score: { kicksHome } }).validate();
  await save('10110');
  await assert.rejects(save('1'.repeat(41)), /hasta 40 cobros/);
  await assert.rejects(save('1x'), { name: 'ValidationError' });
});
test('the remote link registers and corrects kicks of the active match', async t => {
  const store = setup(t);
  t.mock.method(Tournament, 'findOne', () => ({ select: async () => ({ _id: ids.cup, mode: 'sports', activeMatch: ids.match }) }));
  const app = express(); app.use(express.json()); app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const send = async body => (await fetch(`http://127.0.0.1:${server.address().port}/remote/tournaments/copa/control?token=${'t'.repeat(32)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status;
  assert.equal(await send({ action: 'penalty_home', scored: false }), 200);
  assert.equal(await send({ action: 'penalty_away' }), 200);
  assert.equal(await send({ action: 'penalty_correct', side: 'home', delta: -1 }), 200);
  assert.deepEqual([store.match.score.kicksHome, store.match.score.kicksAway], ['', '1']);
  assert.equal(await send({ action: 'penalty_correct', side: 'home' }), 400);
});
