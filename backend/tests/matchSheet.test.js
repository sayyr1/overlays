import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMatchSheet, freeSlug } from '../services/matchSheet.js';

const id = number => String(number).padStart(24, 'a');
const starters = count => Array.from({ length: count }, (_, index) => ({ player: id(index + 10), starter: true }));

test('acepta una alineación y árbitros válidos, y no exige enviarlos', () => {
  assert.doesNotThrow(() => checkMatchSheet({}));
  assert.doesNotThrow(() => checkMatchSheet(undefined));
  assert.doesNotThrow(() => checkMatchSheet({ lineups: { home: starters(11), away: [] }, officials: { referee: 'Ana', assistants: ['', 'Luis'] } }));
});
test('rechaza más de 11 titulares, jugadores repetidos o datos no válidos', () => {
  for (const body of [
    { lineups: { home: starters(12) } }, { lineups: { home: starters(1), away: starters(1) } },
    { lineups: { home: [{ player: 'x' }] } }, { lineups: { home: {} } },
    { officials: { referee: { $ne: 1 } } }, { officials: { assistants: 'Luis' } }, { officials: { referee: 'a'.repeat(81) } },
  ]) assert.throws(() => checkMatchSheet(body), error => error.status === 400);
});
test('un nombre de evento repetido recibe un enlace propio', async () => {
  const used = ['copa', 'copa-2'];
  assert.equal(await freeSlug('copa', async value => used.includes(value)), 'copa-3');
  assert.equal(await freeSlug('liga', async value => used.includes(value)), 'liga');
});
