import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProductionConsole from './ProductionConsole';

const output = { tournament: { id: 'e', name: 'Feria', active: true }, connected: true, stateConfirmed: true, seenStateRevision: 5, revision: 3 };
const obs = { connected: true, sourceAvailable: true, muted: false, outputPercent: 80, replay: { bufferActive: true } };
const scene = { id: 's1', type: 'speaker', label: 'Invitado', title: 'María' };
const setup = (props = {}, status = {}) => {
  const calls = [];
  const api = jest.fn(async (url, options) => {
    if (options) { calls.push([url, options.method, JSON.parse(options.body)]); return { snapshot: { tournamentId: 'e', revision: 6 } }; }
    return { '/obs/output': status.output || output, '/obs/audio': status.obs || obs }[url] || [];
  });
  const actions = { control: jest.fn(async () => true), sendBroadcast: jest.fn(async () => true), applySnapshot: jest.fn(), addCue: jest.fn(), pick: jest.fn(), undo: jest.fn(), takeCue: jest.fn(), removeCue: jest.fn(), selectCue: jest.fn(), clearCues: jest.fn() };
  const view = render(<ProductionConsole tournament={{ _id: 'e', name: 'Feria', mode: 'general' }} tournaments={[{ _id: 'e', name: 'Feria' }]} general snapshot={{ tournamentId: 'e', revision: 5, mode: 'general', graphics: {}, broadcast: { scenes: [scene] } }}
    sponsors={[]} events={[]} deck={[]} cues={[]} selectedCue={null} actions={actions} api={api} onReload={jest.fn()} {...props} />);
  return { calls, actions, api, view };
};
const screenSize = wide => { window.matchMedia = () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }); };
beforeEach(() => { localStorage.clear(); screenSize(false); global.ResizeObserver = class { observe() {} disconnect() {} }; });
afterEach(() => { jest.useRealTimers(); delete window.matchMedia; });
const key = name => screen.getByRole('button', { name });

test('en un evento general prepara la escena guardada sin emitirla', async () => {
  const { actions, calls } = setup();
  await waitFor(() => expect(key(/^Invitado/)).toBeEnabled());
  fireEvent.click(key(/^Invitado/));
  expect(actions.addCue).toHaveBeenCalledWith(['scene:s1', 'Invitado', 'scene'], undefined, { scene });
  expect(actions.sendBroadcast).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
  expect(screen.queryByRole('button', { name: 'Partido' })).not.toBeInTheDocument();
});

test('Limpiar exige mantener pulsado', async () => {
  const { actions } = setup();
  await waitFor(() => expect(key(/^Limpiar/)).toBeEnabled());
  jest.useFakeTimers();
  fireEvent.pointerDown(key(/^Limpiar/)); fireEvent.pointerUp(key(/^Limpiar/)); fireEvent.click(key(/^Limpiar/), { detail: 1 });
  act(() => { jest.advanceTimersByTime(1000); });
  expect(actions.sendBroadcast).not.toHaveBeenCalled();
  fireEvent.pointerDown(key(/^Limpiar/));
  await act(async () => { jest.advanceTimersByTime(750); });
  expect(actions.sendBroadcast).toHaveBeenCalledWith('clear');
});

test('abrir otro evento no cambia OBS; hay que confirmar', async () => {
  const { calls } = setup({}, { output: { ...output, tournament: { id: 'x', name: 'Otro' } } });
  fireEvent.click(await screen.findByRole('button', { name: 'Enviar a OBS' }));
  expect(calls).toEqual([]);
  expect(screen.getByRole('button', { name: /^Sin salida/ })).toBeInTheDocument();
  fireEvent.click(key('Confirmar cambio de evento'));
  await waitFor(() => expect(calls).toEqual([['/obs/output/event', 'PUT', { tournamentId: 'e', expectedRevision: 3 }]]));
});

test('una orden pendiente en casa solo bloquea las teclas de casa', async () => {
  setup({}, { obs: { ...obs, pending: true } });
  await waitFor(() => expect(key(/^Invitado/)).toBeEnabled());
  expect(key(/^Silenciar/)).toBeDisabled();
});

test('silenciar envía solo el audio y las teclas elegidas se conservan', async () => {
  const { calls, view } = setup();
  await waitFor(() => expect(key(/^Silenciar/)).toBeEnabled());
  fireEvent.click(key(/^Silenciar/));
  await waitFor(() => expect(calls).toEqual([['/obs/audio', 'PATCH', { muted: true }]]));
  fireEvent.click(key('Más opciones')); fireEvent.click(key('Editar teclas'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Guardar jugada' }));
  expect(JSON.parse(localStorage.getItem('overlay-favorites:e'))).not.toContain('replay_save');
  view.unmount(); setup();
  expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument();
});

test('conserva las teclas guardadas con la versión anterior', () => {
  localStorage.setItem('overlay-favorites:e', JSON.stringify(['mute', 'replay_save']));
  setup();
  expect(key(/^Silenciar/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Invitado/ })).not.toBeInTheDocument();
});

test('sacar una marca de la pauta usa su participación en el evento', async () => {
  const onReload = jest.fn();
  const { calls } = setup({ onReload, sponsors: [{ _id: 'b', name: 'Marca', active: true, confirmed: true, logo: { secureUrl: 'l.png' } }] });
  await waitFor(() => expect(key(/^Logos/)).toBeEnabled());
  fireEvent.click(key('Publicidad'));
  fireEvent.click(screen.getByRole('switch', { name: 'Marca en pauta' }));
  await waitFor(() => expect(calls).toEqual([['/tournaments/e/sponsors/b', 'PUT', { active: false }]]));
  await waitFor(() => expect(onReload).toHaveBeenCalled());
});

test('la publicidad emite solo marcas confirmadas y con la acción correcta', async () => {
  const brand = { active: true, confirmed: true, logo: { secureUrl: 'l.png' }, mediaVideo: 'v' };
  const { calls } = setup({ sponsors: [{ ...brand, _id: 'b', name: 'Marca' }, { ...brand, _id: 'p', name: 'Pendiente', confirmed: false }] });
  await waitFor(() => expect(key(/^Logos/)).toBeEnabled());
  fireEvent.click(key('Publicidad'));
  expect(key('Emitir anuncio de Pendiente')).toBeDisabled();
  fireEvent.click(key('Rotar 1 logo'));
  await waitFor(() => expect(key('Emitir anuncio de Marca')).toBeEnabled());
  fireEvent.click(key('Emitir anuncio de Marca'));
  await waitFor(() => expect(calls).toEqual([
    ['/tournaments/e/sponsors/control', 'POST', { action: 'logos' }],
    ['/tournaments/e/sponsors/control', 'POST', { action: 'manual_video', sponsorId: 'b' }],
  ]));
});

test('en una pantalla ancha las teclas y Emitir siguen visibles al cambiar de panel', async () => {
  screenSize(true);
  setup({ sponsors: [{ _id: 'b', name: 'Marca', active: true, confirmed: true, logo: { secureUrl: 'l.png' } }] });
  await waitFor(() => expect(key(/^Silenciar/)).toBeEnabled());
  expect(screen.queryByRole('button', { name: 'Vivo' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('navigation')).getByRole('button', { name: 'Gráficos' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(key('Publicidad'));
  expect(screen.getByRole('switch', { name: 'Marca en pauta' })).toBeInTheDocument();
  expect(key('Rotar 1 logo')).toBeInTheDocument();
  expect(key(/^Silenciar/)).toBeInTheDocument();
  expect(key('Emitir')).toBeInTheDocument();
  expect(key(/^Previa/)).toBeInTheDocument();
});

test('cambia la escena de OBS y solo marca al aire la que OBS confirma', async () => {
  const { calls } = setup({}, { obs: { ...obs, scenes: { current: 'Cancha', list: ['Cancha', 'Final'], error: '', pending: '' } } });
  fireEvent.click(await screen.findByRole('button', { name: 'OBS' }));
  await waitFor(() => expect(key(/^Final/)).toBeEnabled());
  expect(key(/^Cancha/)).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(key(/^Final/));
  await waitFor(() => expect(calls).toEqual([['/obs/scene', 'POST', { sceneName: 'Final' }]]));
  expect(key(/^Final/)).toHaveAttribute('aria-pressed', 'false');
});

test('mientras un cambio de escena espera confirmación no admite otro', async () => {
  setup({}, { obs: { ...obs, scenes: { current: 'Cancha', list: ['Cancha', 'Final', 'Pausa'], error: '', pending: 'Final' } } });
  fireEvent.click(await screen.findByRole('button', { name: 'OBS' }));
  expect(await screen.findByRole('button', { name: /^Final.*Cambiando/ })).toBeDisabled();
  expect(key(/^Pausa/)).toBeDisabled();
});

test('un puente anterior explica por qué no hay escenas', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'OBS' }));
  expect(await screen.findByText(/necesita actualizarse/)).toBeInTheDocument();
});
