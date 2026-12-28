import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EventCreator from './EventCreator';

const teams = [{ _id: 'h', name: 'Deportivo Norte', shortName: 'Norte' }, { _id: 'a', name: 'Atlético Valle', shortName: 'Valle' }, { _id: 'x', name: 'Unión Sur' }];
const setup = (replies = {}) => {
  const api = jest.fn(async (path, options) => {
    const reply = replies[path];
    if (reply instanceof Error) throw reply;
    if (path === '/teams') return options ? { _id: 'n', ...JSON.parse(options.body) } : teams;
    if (path === '/tournaments') return { tournament: { _id: 't', name: 'Copa' }, overlayUrl: '/overlay/programa?token=1' };
    return { _id: 'm' };
  });
  const onCreated = jest.fn();
  render(<EventCreator api={api} apiBase="" onCreated={onCreated} onCancel={jest.fn()} />);
  const body = path => JSON.parse(api.mock.calls.find(([url, options]) => url === path && options)[1].body);
  return { api, onCreated, body };
};
beforeEach(() => { global.ResizeObserver = class { observe() {} disconnect() {} }; });
const name = () => fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: 'Copa' } });
const choose = async () => {
  await screen.findAllByRole('option', { name: 'Deportivo Norte' });
  fireEvent.change(screen.getByLabelText('Local'), { target: { value: 'h' } });
  fireEvent.change(screen.getByLabelText('Visitante'), { target: { value: 'a' } });
};

test('crea el evento con sus colores, el partido y lo deja activo', async () => {
  const { api, onCreated, body } = setup();
  name(); await choose();
  fireEvent.click(screen.getByLabelText('Cancha'));
  fireEvent.change(screen.getByLabelText('Jornada o fase'), { target: { value: 'Final' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear evento y partido' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  expect(body('/tournaments')).toMatchObject({ name: 'Copa', mode: 'sports', teamIds: ['h', 'a'], colors: { primary: '#123D2A' } });
  expect(body('/matches')).toMatchObject({ tournament: 't', homeTeam: 'h', awayTeam: 'a', round: 'Final' });
  expect(api).toHaveBeenCalledWith('/tournaments/t/active-match', { method: 'POST', body: JSON.stringify({ matchId: 'm' }) });
  expect(onCreated.mock.calls[0][0]).toMatchObject({ match: 'Norte vs Valle' });
});
test('si falla el partido, el evento no se crea dos veces y se avisa', async () => {
  const { api, onCreated } = setup({ '/matches': new Error('Sin conexión') });
  name(); await choose();
  fireEvent.click(screen.getByRole('button', { name: 'Crear evento y partido' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  expect(onCreated.mock.calls[0][0].warning).toMatch('Sin conexión');
  expect(onCreated.mock.calls[0][0].match).toBeUndefined();
  expect(api.mock.calls.filter(([path]) => path === '/tournaments')).toHaveLength(1);
});
test('un evento general no pide ni envía equipos', async () => {
  const { api, onCreated, body } = setup();
  name(); await choose();
  fireEvent.click(screen.getByLabelText(/Exteriores/));
  expect(screen.queryByLabelText('Local')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Crear evento' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  expect(body('/tournaments')).toMatchObject({ mode: 'irl', teamIds: [] });
  expect(api.mock.calls.some(([path]) => path === '/matches')).toBe(false);
});
test('un equipo nuevo se crea sin salir y queda elegido', async () => {
  const { body } = setup();
  fireEvent.click(await screen.findByRole('button', { name: '+ Equipo nuevo (local)' }));
  fireEvent.change(screen.getByLabelText('Nombre del equipo nuevo'), { target: { value: 'Liga Otavalo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear equipo' }));
  await waitFor(() => expect(screen.getByLabelText('Local')).toHaveValue('n'));
  expect(body('/teams')).toEqual({ name: 'Liga Otavalo', primaryColor: '#1F5FBF' });
  expect(screen.getByText(/Falta un equipo/)).toBeInTheDocument();
});
