import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import router from '../routes/obsScene.js';
import SportsAdmin from '../models/SportsAdmin.js';
import ObsBridge from '../models/ObsBridge.js';
import { ObsBridgeRuntime } from '../services/obsBridgeRuntime.js';
import { remoteAudioView } from '../services/remoteObsAudio.js';
import { cleanSceneReport, sceneReport } from '../services/obsScenes.js';

const settings = { inputName: 'BELABOX_SRT', tournamentId: 'event', duckEnabled: false, ambientPercent: 15 };
const command = (id, sceneName, ms = 8000) => ({ id, kind: 'scene', sceneName, expiresAt: new Date(Date.now() + ms).toISOString() });

test('the report follows the OBS order and hides the replay scene', async () => {
  const call = async () => ({ currentProgramSceneName: 'WEB_REPLAY_ab', scenes: ['Final', 'WEB_REPLAY_ab', 'Cancha'].map(sceneName => ({ sceneName })) });
  assert.deepEqual(await sceneReport(call), { current: '', list: ['Cancha', 'Final'], error: '' });
});
test('reported scenes are bounded', () => {
  assert.equal(cleanSceneReport({ list: 'x' }), undefined);
  const clean = cleanSceneReport({ current: 'otra', list: ['A', 3, '', 'x'.repeat(201), ...Array(150).fill('B')], secret: 1 });
  assert.equal(clean.current, '');
  assert.equal(clean.list.length, 100);
  assert.equal('secret' in clean, false);
});
test('a scene command runs once, never late, and leaves the audio alone', async () => {
  const calls = [];
  const runtime = new ObsBridgeRuntime(async (name, args) => { calls.push([name, args]); return { inputVolumeMul: 1, inputMuted: false }; }, async () => {});
  const payload = { settings, deck: {}, commands: [command('one', 'Cancha'), command('late', 'Final', -1)] };
  await runtime.receive(payload, 0); await runtime.receive(payload, 0);
  assert.deepEqual(calls.filter(([name]) => name.startsWith('Set')), [['SetCurrentProgramScene', { sceneName: 'Cancha' }]]);
  assert.deepEqual(runtime.state.completed, ['one', 'late']);
});
test('a rejected scene is reported and not retried', async () => {
  let tries = 0;
  const runtime = new ObsBridgeRuntime(async name => { if (name === 'SetCurrentProgramScene') { tries += 1; throw new Error('missing'); } return {}; }, async () => {});
  const payload = { settings, deck: {}, commands: [command('one', 'Cancha')] };
  await runtime.receive(payload, 0); await runtime.receive(payload, 0);
  assert.equal(tries, 1);
  assert.match(runtime.sceneError, /Cancha/);
});
test('a pending scene does not block the audio, and offline scenes are not shown', () => {
  const bridge = { inputName: 'A', tokenHash: 'h', heartbeatAt: new Date(), status: { connected: true, inputName: 'A', scenes: { current: 'Cancha', list: ['Cancha', 'Final'], error: '' } }, commands: [command('one', 'Final')] };
  const view = remoteAudioView(bridge);
  assert.equal(view.pending, false);
  assert.equal(view.scenes.pending, 'Final');
  assert.equal(view.scenes.current, 'Cancha');
  assert.equal('scenes' in remoteAudioView({ ...bridge, heartbeatAt: new Date(0) }), false);
});
test('the route needs an administrator and only accepts scenes reported by OBS', async t => {
  const previous = process.env.JWT_SECRET; process.env.JWT_SECRET = 'scene-route-test';
  t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
  t.mock.method(SportsAdmin, 'findById', async () => ({ active: true }));
  const bridge = { heartbeatAt: new Date(), status: { connected: true, scenes: { current: 'Cancha', list: ['Cancha', 'Final'], error: '' } }, commands: [] };
  t.mock.method(ObsBridge, 'findOne', () => ({ select: () => ({ lean: async () => bridge }) }));
  t.mock.method(ObsBridge, 'findOneAndUpdate', (filter, update) => {
    if (update.$push) bridge.commands = [...bridge.commands, ...update.$push.commands.$each];
    return { select: () => ({ lean: async () => bridge }) };
  });
  const app = express(); app.use(express.json()); app.use(router);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/obs/scene`;
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  const headers = { Authorization: `Bearer ${jwt.sign({ sub: '012345678901234567890123' }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' };
  const send = sceneName => fetch(url, { method: 'POST', headers, body: JSON.stringify({ sceneName }) });
  assert.equal((await send('Desconocida')).status, 400);
  assert.equal((await send({ $ne: '' })).status, 400);
  const ok = await send('Final');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).scenes.pending, 'Final');
  assert.equal((await send('Cancha')).status, 409);
  bridge.commands = []; bridge.heartbeatAt = new Date(0);
  assert.equal((await send('Final')).status, 503);
  assert.equal(bridge.commands.length, 0);
});
