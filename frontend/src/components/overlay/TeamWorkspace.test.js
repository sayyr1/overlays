import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TeamLibrary, EventTeams } from './TeamWorkspace';
import { teamCrest } from './TeamBadge';
test('teams are created independently with an optional logo', async () => {
  const api = jest.fn(async () => []);
  render(<TeamLibrary api={api} apiBase="" />);
  fireEvent.click(screen.getByRole('button', { name: '+ Nuevo equipo' }));
  fireEvent.change(screen.getByLabelText('Nombre del equipo'), { target: { value: 'San Juan' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar equipo' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/teams', expect.objectContaining({ method: 'POST' })));
  const values = JSON.parse(api.mock.calls.find(call => call[1]?.method === 'POST')[1].body);
  expect(values.name).toBe('San Juan'); expect(values.tournament).toBeUndefined();
});
test('assigned teams are shown and new selection is saved only to the event', async () => {
  const assigned = { _id: 'one', name: 'San Juan', code: 'SJU' }, available = { _id: 'two', name: 'River', code: 'RIV' };
  const api = jest.fn(async () => [assigned, available]);
  render(<EventTeams tournament={{ _id: 'event', name: 'Copa' }} teams={[assigned]} api={api} onSaved={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Asignados (1)' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Agregar seleccionados (1)' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/tournaments/event/teams', { method: 'POST', body: JSON.stringify({ teamIds: ['two'] }) }));
});
test('automatic crests escape text and uploaded logos retain their URL', () => {
  expect(decodeURIComponent(teamCrest({ code: '<&>' }))).toContain('&lt;&amp;&gt;');
  expect(teamCrest({ crest: { secureUrl: 'https://example.com/logo.png' } })).toBe('https://example.com/logo.png');
});
const library = reject => jest.fn(async (path, options) => {
  if (options?.method === 'DELETE') { if (reject) throw new Error(reject); return {}; }
  return path.startsWith('/players') ? [{}, {}] : [{ _id: 'one', name: 'San Juan', code: 'SJU' }, { _id: 'two', name: 'River', code: 'RIV' }];
});
test('deleting a team states how many players are lost and removes only that team', async () => {
  const api = library(), onSaved = jest.fn();
  render(<TeamLibrary api={api} apiBase="" onSaved={onSaved} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar River' }));
  expect(screen.getByRole('button', { name: 'Eliminar equipo' })).toBeDisabled();
  expect(await screen.findByText(/sus 2 jugadores registrados/)).toBeInTheDocument();
  expect(api.mock.calls.some(([, options]) => options)).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar equipo y jugadores' }));
  await waitFor(() => expect(screen.queryByText('River')).not.toBeInTheDocument());
  expect(api).toHaveBeenCalledWith('/teams/two', { method: 'DELETE', body: JSON.stringify({ players: 2 }) });
  expect(screen.getByText('San Juan')).toBeInTheDocument();
  expect(onSaved).toHaveBeenCalled();
});
test('a team with matches stays in the library and the reason is shown', async () => {
  render(<TeamLibrary api={library('River tiene 2 partidos.')} apiBase="" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar River' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar equipo y jugadores' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('River tiene 2 partidos.');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByText('River')).toBeInTheDocument();
});

test('the automatic crest shrinks a long code to fit', () => {
  const size = code => Number(decodeURIComponent(teamCrest({ code })).match(/font-size="(\d+)"/)[1]);
  expect([size('SJU'), size('OTAVALO'), size('BARCELONA1')]).toEqual([26, 18, 13]);
});
