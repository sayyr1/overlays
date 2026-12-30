import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import router from '../routes/sports.js';
import Sponsor from '../models/Sponsor.js';
import SportsAdmin from '../models/SportsAdmin.js';
import Tournament from '../models/Tournament.js';
import OverlayState from '../models/OverlayState.js';
import { obsAudio } from '../services/obsAudioService.js';
import { deckWithout, deleteSponsor } from '../services/sponsorRemoval.js';

const id = 'a'.repeat(24), other = 'b'.repeat(24), cup = 'c'.repeat(24);
const now = Date.now();
const sequence = (ids, startedAt = now - 5000) => ({ startedAt: new Date(startedAt).toISOString(), duration: ids.length * 10, items: ids.map(sponsorId => ({ sponsorId, duration: 10 })) });
const setup = (t, state) => {
  const store = { writes: [] };
  t.mock.method(Sponsor, 'findById', value => ({ lean: async () => (value === id ? { _id: id, name: 'Sierra', assignments: [{ tournament: cup, confirmed: true, active: true }] } : null) }));
  t.mock.method(Sponsor, 'deleteOne', async filter => { store.writes.push(['deleted', filter._id]); });
  t.mock.method(OverlayState, 'find', () => ({ select: () => ({ lean: async () => (state ? [{ tournament: cup, ...state }] : []) }) }));
  t.mock.method(OverlayState, 'findOneAndUpdate', async (_, update) => { store.writes.push(['output', update.$set.sponsorDeck]); return { revision: 1 }; });
  t.mock.method(Tournament, 'findById', async () => null);
  t.mock.method(obsAudio, 'notify', async () => {});
  return store;
};
const seen = { overlayLastSeenAt: new Date(now) };

test('a brand being shown in OBS cannot be deleted', async t => {
  for (const state of [{ sponsorDeck: { logos: sequence([other, id]) } }, { sponsorDeck: { ads: sequence([id]) } }, { sponsorBugVisible: true }]) {
    const store = setup(t, { ...seen, ...state });
    await assert.rejects(deleteSponsor({ sponsorId: id, now }), { status: 409 });
    assert.deepEqual(store.writes, []);
    t.mock.restoreAll();
  }
});
test('with OBS closed the brand also leaves the saved rotation, and the others stay', async t => {
  const store = setup(t, { overlayLastSeenAt: new Date(now - 60000), sponsorDeck: { logos: sequence([other, id]), ads: sequence([id]) } });
  await deleteSponsor({ sponsorId: id, now });
  assert.deepEqual(store.writes[0], ['deleted', id]);
  const deck = store.writes[1][1];
  assert.deepEqual([deck.logos.items.map(item => item.sponsorId), deck.logos.duration, deck.ads], [[other], 10, null]);
});
test('a live event that is not showing the brand keeps its advertising untouched', async t => {
  const store = setup(t, { ...seen, sponsorDeck: { logos: sequence([other]), ads: sequence([other], now - 60000) } });
  await deleteSponsor({ sponsorId: id, now });
  assert.deepEqual(store.writes, [['deleted', id], ['output', undefined]]);
});
test('a finished ad break does not block, and an emptied deck stops', async t => {
  const store = setup(t, { ...seen, sponsorDeck: { logos: null, ads: sequence([id], now - 60000) } });
  await deleteSponsor({ sponsorId: id, now });
  assert.deepEqual(store.writes[1], ['output', {}]);
  assert.deepEqual(deckWithout(undefined, id), {});
});
test('the route needs an administrator and an existing brand', async t => {
  const previous = process.env.JWT_SECRET; process.env.JWT_SECRET = 'sponsor-delete-test';
  t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
  setup(t);
  t.mock.method(SportsAdmin, 'findById', async () => ({ _id: id, active: true }));
  const app = express(); app.use(router);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const headers = { Authorization: `Bearer ${jwt.sign({ sub: id }, process.env.JWT_SECRET)}` };
  const remove = async (value, options = { headers }) => (await fetch(`http://127.0.0.1:${server.address().port}/sponsors/${value}`, { method: 'DELETE', ...options })).status;
  assert.deepEqual([await remove(id, {}), await remove('nope'), await remove(other), await remove(id)], [401, 400, 404, 204]);
});
