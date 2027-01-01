import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlayerSheet from './PlayerSheet';

const match = { homeTeam: { _id: 'oto', name: 'Selección de Otavalo', shortName: 'Otavalo' }, awayTeam: { _id: 'iba', name: 'Selección de Ibarra', shortName: 'Ibarra' } };
const players = [{ _id: 'p1', team: 'oto', number: 9, sportsName: 'A. Valencia' }, { _id: 'p2', team: 'iba', number: 4, sportsName: 'R. Molina' }];
const open = (picker, score) => {
  const onSubmit = jest.fn(async () => {});
  render(<PlayerSheet picker={picker} match={match} score={score} minute={90} players={players} onCancel={jest.fn()} onSubmit={onSubmit} />);
  return onSubmit;
};
const key = name => screen.getByRole('button', { name });

test('un penal se registra anotado o fallado, con quien cobra si se conoce', async () => {
  const onSubmit = open({ type: 'penal', label: 'Penal', team: 'oto' }, { home: 1, away: 1, kicksHome: '10', kicksAway: '11' });
  expect(screen.getByRole('dialog', { name: 'Penal de Selección de Otavalo' })).toHaveTextContent('Cobro 3. La tanda va 1-2. Se registra y sale al aire.');
  fireEvent.click(key(/A\. Valencia/));
  fireEvent.click(key('Falló'));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ team: 'oto', player: 'p1', playerName: 'A. Valencia', name: 'A. Valencia', scored: false }));
  await waitFor(() => expect(key('Anotó')).toBeEnabled());
  fireEvent.click(key(/A\. Valencia/));
  fireEvent.click(key('Anotó'));
  await waitFor(() => expect(onSubmit).toHaveBeenLastCalledWith({ team: 'oto', player: undefined, playerName: '', name: '', scored: true }));
});
test('un doble toque registra un solo cobro', async () => {
  let finish;
  const onSubmit = jest.fn(() => new Promise(resolve => { finish = resolve; }));
  render(<PlayerSheet picker={{ type: 'penal', label: 'Penal', team: 'iba' }} match={match} score={{}} minute={90} players={players} onCancel={jest.fn()} onSubmit={onSubmit} />);
  fireEvent.click(key('Anotó'));
  fireEvent.click(key('Falló'));
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(key('Enviando…')).toBeDisabled();
  finish();
  await waitFor(() => expect(key('Anotó')).toBeEnabled());
});
test('sin equipo elegido la hoja permite cambiarlo y el gol conserva su confirmación', () => {
  open({ type: 'penal', label: 'Penal' }, {});
  fireEvent.click(key('Ibarra'));
  expect(screen.getByRole('dialog', { name: 'Penal de Selección de Ibarra' })).toBeInTheDocument();
});
test('el gol no ofrece resultado: se suma al confirmar', async () => {
  const onSubmit = open({ type: 'gol', label: 'Gol', team: 'iba' }, { home: 1, away: 1 });
  expect(screen.getByRole('dialog', { name: 'Gol de Selección de Ibarra' })).toHaveTextContent('El marcador pasa de 1-1 a 1-2.');
  expect(screen.queryByRole('button', { name: 'Falló' })).not.toBeInTheDocument();
  fireEvent.click(key('Sumar gol sin goleador'));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ team: 'iba', player: undefined, playerName: '', name: '' }));
});
