import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import router from '../routes/sports.js';
import SportsAdmin from '../models/SportsAdmin.js';
import SportsMatch from '../models/SportsMatch.js';
import Tournament from '../models/Tournament.js';
import OverlayState from '../models/OverlayState.js';
import SportsEvent from '../models/SportsEvent.js';
import { obsAudio } from '../services/obsAudioService.js';
import { activateMatch, deleteMatch } from '../services/activeMatch.js';

const cup = 'b'.repeat(24), first = 'a'.repeat(24), second = 'c'.repeat(24), foreign = 'd'.repeat(24);

// Records every write in order: here the order is what protects the audience.
const setup = (t, activeMatch) => {
  const store = { tournament: { _id: cup, activeMatch }, writes: [] };
  t.mock.method(Tournament, 'findById', () => Object.assign(Promise.resolve(null), { select: () => ({ lean: async () => store.tournament }) }));
  t.mock.method(Tournament, 'findByIdAndUpdate', async (_, update) => { store.writes.push(['match', update.activeMatch]); store.tournament = { ...store.tournament, ...update }; return store.tournament; });
  t.mock.method(SportsMatch, 'findOne', filter => ({ select: () => ({ lean: async () => (filter.tournament === cup && [first, second].includes(filter._id) ? { _id: filter._id } : null) }) }));
  t.mock.method(OverlayState, 'findOneAndUpdate', async (_, update) => { const { updatedBy, ...changes } = update.$set; store.writes.push(['output', changes]); return { revision: store.writes.length }; });
  t.mock.method(obsAudio, 'notify', async () => {});
  return store;
};

test('changing the match takes the previous one off air before switching', async t => {
  const store = setup(t, first);
  const updated = await activateMatch({ tournamentId: cup, matchId: second });
  assert.equal(updated.activeMatch, second);
  assert.deepEqual(store.writes, [
    ['output', { mainGraphic: null, temporaryGraphic: null, lowerThird: null, scoreboardVisible: false, clockVisible: false }],
    ['match', second],
    ['output', {}],
  ]);
});
test('ads, media and the channel logo survive a match change', async t => {
  const store = setup(t, first);
  await activateMatch({ tournamentId: cup, matchId: second });
  const touched = store.writes.flatMap(([kind, changes]) => (kind === 'output' ? Object.keys(changes) : []));
  assert.equal(touched.some(key => /sponsor|media|channelBug/.test(key)), false);
});
test('the first match and the same match leave the output as it was', async t => {
  for (const active of [null, second]) {
    const store = setup(t, active);
    await activateMatch({ tournamentId: cup, matchId: second });
    assert.deepEqual(store.writes, [['match', second], ['output', {}]]);
    t.mock.restoreAll();
  }
});
test('a match from another event is rejected without touching the output', async t => {
  const store = setup(t, first);
  await assert.rejects(activateMatch({ tournamentId: cup, matchId: foreign }), { status: 404 });
  assert.deepEqual(store.writes, []);
});
test('the route needs an administrator, and editing the event cannot change the match', async t => {
  const previous = process.env.JWT_SECRET; process.env.JWT_SECRET = 'active-match-route-test';
  t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
  const store = setup(t, first);
  t.mock.method(SportsAdmin, 'findById', async () => ({ active: true }));
  const app = express(); app.use(express.json()); app.use(router);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/tournaments/${cup}`;
  assert.equal((await fetch(`${url}/active-match`, { method: 'POST' })).status, 401);
  const headers = { Authorization: `Bearer ${jwt.sign({ sub: 'e'.repeat(24) }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' };
  const send = (path, method, body) => fetch(url + path, { method, headers, body: JSON.stringify(body) });
  assert.equal((await send('/active-match', 'POST', { matchId: { $ne: '' } })).status, 400);
  assert.equal((await send('/active-match', 'POST', { matchId: foreign })).status, 404);
  assert.deepEqual(store.writes, []);
  assert.equal((await send('', 'PUT', { name: 'Copa', activeMatch: second })).status, 200);
  assert.equal(store.tournament.activeMatch, first);
  const changed = await send('/active-match', 'POST', { matchId: second });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).activeMatch, second);
});

const setupDelete = (t, activeMatch, state) => {
  const store = setup(t, activeMatch);
  t.mock.method(SportsMatch, 'findById', id => ({ select: () => ({ lean: async () => (id === foreign ? null : { _id: id, tournament: cup }) }) }));
  t.mock.method(OverlayState, 'findOne', () => ({ lean: async () => state }));
  t.mock.method(Tournament, 'updateOne', async (filter, update) => { store.writes.push(['match', update.$set.activeMatch, filter.activeMatch]); });
  t.mock.method(SportsMatch, 'deleteOne', async ({ _id }) => { store.writes.push(['deleted', _id]); });
  t.mock.method(SportsEvent, 'deleteMany', async ({ match }) => { store.writes.push(['history', match]); });
  return store;
};
const seen = { overlayLastSeenAt: new Date(), scoreboardVisible: true };
test('deleting another match only removes it and its history', async t => {
  const store = setupDelete(t, first, seen);
  await deleteMatch({ matchId: second });
  assert.deepEqual(store.writes, [['deleted', second], ['history', second]]);
});
test('the match being seen in OBS cannot be deleted', async t => {
  for (const state of [seen, { overlayLastSeenAt: new Date(), mainGraphic: { type: 'descanso' } }]) {
    const store = setupDelete(t, first, state);
    await assert.rejects(deleteMatch({ matchId: first }), { status: 409 });
    assert.deepEqual(store.writes, []);
    t.mock.restoreAll();
  }
});
test('the active match can be deleted with OBS closed or the output off, after taking it off air', async t => {
  for (const state of [{ ...seen, overlayLastSeenAt: new Date(0) }, { overlayLastSeenAt: new Date(), scoreboardVisible: false, temporaryGraphic: { expiresAt: new Date(0) } }, null]) {
    const store = setupDelete(t, first, state);
    await deleteMatch({ matchId: first });
    assert.deepEqual(store.writes.map(([kind]) => kind), ['output', 'match', 'output', 'deleted', 'history']);
    assert.equal(store.writes[0][1].scoreboardVisible, false);
    assert.deepEqual(store.writes[1], ['match', null, first]);
    t.mock.restoreAll();
  }
});
test('the delete route needs an administrator and an existing match', async t => {
  const previous = process.env.JWT_SECRET; process.env.JWT_SECRET = 'delete-match-route-test';
  t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
  const store = setupDelete(t, first, null);
  t.mock.method(SportsAdmin, 'findById', async () => ({ active: true }));
  const app = express(); app.use(express.json()); app.use(router);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const headers = { Authorization: `Bearer ${jwt.sign({ sub: 'e'.repeat(24) }, process.env.JWT_SECRET)}` };
  const remove = (id, options = { headers }) => fetch(`http://127.0.0.1:${server.address().port}/matches/${id}`, { method: 'DELETE', ...options });
  assert.equal((await remove(second, {})).status, 401);
  assert.equal((await remove('nope')).status, 400);
  assert.equal((await remove(foreign)).status, 404);
  assert.deepEqual(store.writes, []);
  assert.equal((await remove(second)).status, 204);
});
