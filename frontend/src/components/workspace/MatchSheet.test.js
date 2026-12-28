import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MatchSheet from './MatchSheet';

const match = { _id: 'm', homeTeam: { _id: 'h', shortName: 'Norte' }, awayTeam: { _id: 'a', shortName: 'Valle' }, lineups: { home: [{ player: 'p2', starter: true }], away: [] }, officials: { referee: 'Ana Ruiz', assistants: [] } };
const players = [
  { _id: 'p1', team: 'h', number: 1, sportsName: 'D. Herrera', goalkeeper: true }, { _id: 'p2', team: 'h', number: 2, sportsName: 'M. López' }, { _id: 'p3', team: 'a', number: 9, fullName: 'N. Rojas' },
  ...Array.from({ length: 11 }, (_, index) => ({ _id: `q${index}`, team: 'h', number: 20 + index, sportsName: `Reserva ${index}` })),
];

test('guarda titulares, suplentes, capitán y árbitros del partido', async () => {
  const api = jest.fn(async () => ({})), onSaved = jest.fn(), say = jest.fn();
  render(<MatchSheet match={match} players={players} api={api} onSaved={onSaved} say={say} />);
  expect(screen.getByText('1 de 11 titulares')).toBeInTheDocument();
  expect(screen.getByLabelText('Árbitro central')).toHaveValue('Ana Ruiz');
  fireEvent.click(screen.getByRole('button', { name: 'D. Herrera, titular' }));
  fireEvent.change(screen.getByLabelText('Capitán, opcional'), { target: { value: 'p1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reserva 0, suplente' }));
  fireEvent.click(screen.getByRole('button', { name: 'Valle' }));
  fireEvent.click(screen.getByRole('button', { name: 'N. Rojas, titular' }));
  fireEvent.change(screen.getByLabelText('Asistente 2'), { target: { value: ' Luis Mora ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar alineación y árbitros' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  const [path, options] = api.mock.calls[0], body = JSON.parse(options.body);
  expect([path, options.method]).toEqual(['/matches/m', 'PUT']);
  expect(body.lineups.home).toMatchObject([{ player: 'p1', starter: true, captain: true, goalkeeper: true }, { player: 'p2', starter: true, captain: false }, { player: 'q0', starter: false }]);
  expect(body.lineups.away).toMatchObject([{ player: 'p3', starter: true }]);
  expect(body.officials).toEqual({ referee: 'Ana Ruiz', assistants: ['', 'Luis Mora', ''] });
});
test('no permite un titular número 12 y explica qué falta sin partido activo', () => {
  const { rerender } = render(<MatchSheet match={match} players={players} api={jest.fn()} onSaved={jest.fn()} say={jest.fn()} />);
  for (let index = 0; index < 10; index += 1) fireEvent.click(screen.getByRole('button', { name: `Reserva ${index}, titular` }));
  expect(screen.getByRole('button', { name: 'D. Herrera, titular' })).toBeDisabled();
  rerender(<MatchSheet players={[]} api={jest.fn()} onSaved={jest.fn()} say={jest.fn()} />);
  expect(screen.getByText(/Crea un partido y actívalo/)).toBeInTheDocument();
});
