import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';

const team = (shortName, code) => ({ id: code, name: shortName, shortName, code });
const snapshot = (period, score) => ({ mode: 'sports', tournament: { name: 'Copa' }, graphics: {}, match: { homeTeam: team('Otavalo', 'OTA'), awayTeam: team('Ibarra', 'IBA'), score: { home: 1, away: 1, ...score }, clock: { period, running: false, elapsedSeconds: 5400 } } });
let sent;
const open = async state => {
  sent = [];
  window.history.pushState({}, '', '/control-remoto/copa?token=abc');
  global.fetch = jest.fn(async (url, options) => {
    if (options?.method === 'POST') sent.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => (options?.method === 'POST' ? { snapshot: state } : state) };
  });
  render(<App />);
  return within((await screen.findByText('Ibarra')).closest('article'));
};
afterEach(() => { window.history.pushState({}, '', '/'); });

test('en la tanda el enlace remoto registra penales con dos toques y nunca un gol', async () => {
  const card = await open(snapshot('Penales', { kicksHome: '11', kicksAway: '10' }));
  expect(screen.queryByRole('button', { name: 'Gol' })).not.toBeInTheDocument();
  expect(screen.getByText('Otavalo 1 - 1 Ibarra')).toBeInTheDocument();
  fireEvent.click(card.getByRole('button', { name: 'Falló' }));
  expect(sent).toEqual([]);
  // Cambiar de tecla no confirma la anterior.
  fireEvent.click(card.getByRole('button', { name: 'Anotó' }));
  expect(sent).toEqual([]);
  fireEvent.click(card.getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(sent).toEqual([{ action: 'penalty_away', teamName: 'Ibarra', scored: true }]));
  await waitFor(() => expect(card.getByRole('button', { name: 'Quitar último' })).toBeEnabled());
  fireEvent.click(card.getByRole('button', { name: 'Quitar último' }));
  await waitFor(() => expect(sent[1]).toEqual({ action: 'penalty_correct', side: 'away', delta: -1 }));
});
test('fuera de la tanda el enlace remoto conserva el gol', async () => {
  const card = await open(snapshot('Segundo tiempo'));
  expect(screen.queryByRole('button', { name: 'Anotó' })).not.toBeInTheDocument();
  fireEvent.click(card.getByRole('button', { name: 'Gol' }));
  fireEvent.click(card.getByRole('button', { name: 'Confirmar gol' }));
  await waitFor(() => expect(sent).toEqual([{ action: 'goal_away', teamName: 'Ibarra' }]));
});
