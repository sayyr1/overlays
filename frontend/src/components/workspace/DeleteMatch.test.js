import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DeleteMatch from './DeleteMatch';

const match = { _id: 'm', homeTeam: { shortName: 'Otavalo' }, awayTeam: { shortName: 'Ibarra' }, score: { home: 2, away: 1 }, status: 'finalizado', round: 'Final' };
const setup = api => { const props = { match, api, onDeleted: jest.fn(), onClose: jest.fn() }; render(<DeleteMatch {...props} />); return props; };

test('identifies the match and deletes it only after confirming', async () => {
  const api = jest.fn().mockResolvedValue({}), props = setup(api);
  expect(screen.getByRole('dialog', { name: 'Eliminar Otavalo vs Ibarra' })).toHaveTextContent('2 - 1 · Finalizado · Final');
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar partido' }));
  await waitFor(() => expect(props.onDeleted).toHaveBeenCalled());
  expect(api).toHaveBeenCalledWith('/matches/m', { method: 'DELETE' });
});
test('a rejection stays visible and nothing is reported as deleted', async () => {
  const props = setup(jest.fn().mockRejectedValue(new Error('Este partido se está viendo en OBS.')));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar partido' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('viendo en OBS');
  expect(props.onDeleted).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Eliminar partido' })).toBeEnabled();
});
test('cancel and Escape close without deleting', () => {
  const api = jest.fn(), props = setup(api);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(props.onClose).toHaveBeenCalledTimes(2);
  expect(api).not.toHaveBeenCalled();
});
