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
  const actions = { control: jest.fn(async () => true), sendBroadcast: jest.fn(async () => true), applySnapshot: jest.fn(), addCue: jest.fn(), pick: jest.fn(), undo: jest.fn(), takeCue: jest.fn(), removeCue: jest.fn(), selectCue: jest.fn(), clearCues: jest.fn(), activateMatch: jest.fn(async () => true) };
  const view = render(<ProductionConsole tournament={{ _id: 'e', name: 'Feria', mode: 'general' }} tournaments={[{ _id: 'e', name: 'Feria' }]} general snapshot={{ tournamentId: 'e', revision: 5, mode: 'general', graphics: {}, broadcast: { scenes: [scene] } }}
    sponsors={[]} events={[]} deck={[]} cues={[]} selectedCue={null} actions={actions} api={api} onReload={jest.fn()} {...props} />);
  return { calls, actions, api, view };
};
const screenSize = wide => { window.matchMedia = () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }); };
beforeEach(() => { localStorage.clear(); screenSize(false); global.ResizeObserver = class { observe() {} disconnect() {} }; });
afterEach(() => { jest.useRealTimers(); delete window.matchMedia; });
const key = name => screen.getByRole('button', { name });

const team = (id, shortName, code) => ({ id, _id: id, name: `Club ${shortName}`, shortName, code });
const teams = { oto: team('oto', 'Otavalo', 'OTA'), iba: team('iba', 'Ibarra', 'IBA'), pim: team('pim', 'Pimampiro', 'PIM'), urc: team('urc', 'Urcuquí', 'URC') };
const matches = [{ _id: 'm1', status: 'en_vivo', homeTeam: teams.oto, awayTeam: teams.iba }, { _id: 'm2', status: 'programado', homeTeam: teams.pim, awayTeam: teams.urc }];
const match = { id: 'm1', status: 'en_vivo', homeTeam: teams.oto, awayTeam: teams.iba, score: { home: 0, away: 0 }, clock: { running: false, elapsedSeconds: 0, period: 'Primer tiempo' } };
const deck = [['scoreboard', 'Marcador', 'permanent'], ['yellow_card', 'Tarjeta amarilla', 'event'], ['var', 'Revisión VAR', 'event'], ['rotulo_jugador', 'Rótulo jugador', 'lower']];
const football = (props = {}, snapshot = {}) => setup({ general: false, tournament: { _id: 'e', name: 'Copa', mode: 'sports' }, deck, matches, onConfigure: jest.fn(), snapshot: { tournamentId: 'e', revision: 5, mode: 'sports', graphics: {}, match, ...snapshot }, ...props });
const zone = name => within(screen.getByRole('region', { name }));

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
  await waitFor(() => expect(key(/^Rotar logos/)).toBeEnabled());
  fireEvent.click(key('Publicidad'));
  fireEvent.click(screen.getByRole('switch', { name: 'Marca en pauta' }));
  await waitFor(() => expect(calls).toEqual([['/tournaments/e/sponsors/b', 'PUT', { active: false }]]));
  await waitFor(() => expect(onReload).toHaveBeenCalled());
});

test('la publicidad emite solo marcas confirmadas y con la acción correcta', async () => {
  const brand = { active: true, confirmed: true, logo: { secureUrl: 'l.png' }, mediaVideo: 'v' };
  const { calls } = setup({ sponsors: [{ ...brand, _id: 'b', name: 'Marca' }, { ...brand, _id: 'p', name: 'Pendiente', confirmed: false }] });
  await waitFor(() => expect(key(/^Rotar logos/)).toBeEnabled());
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

test('cada tecla está bajo el nombre de su tarea, en el orden de la navegación', async () => {
  football();
  await waitFor(() => expect(key(/^Gol OTA/)).toBeEnabled());
  expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.firstChild.textContent)).toEqual(['Partido', 'Gráficos', 'Publicidad', 'OBS', 'Corregir']);
  // Local, reloj y visitante, como en el marcador.
  expect(zone('Partido').getAllByRole('button').map(item => item.querySelector('strong').textContent)).toEqual(['Gol OTA', 'Iniciar reloj', 'Gol IBA']);
  expect(zone('Gráficos').getByRole('button', { name: 'Tarjeta amarilla' })).toBeInTheDocument();
  expect(zone('Corregir').getByRole('button', { name: /^Limpiar gráficos/ })).toBeInTheDocument();
});

test('las teclas elegidas antes se conservan y pasan a su zona', () => {
  localStorage.setItem('overlay-favorites:e', JSON.stringify(['mute', 'goal_home']));
  football();
  expect(zone('Partido').getAllByRole('button')).toHaveLength(1);
  expect(zone('OBS').getByRole('button', { name: /^Silenciar campo/ })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Publicidad' })).not.toBeInTheDocument();
});

test.each([['devuelve los logos que rotaban', true, 'logos'], ['quita la publicidad', false, 'stop']])('la tecla de la tanda también la detiene: %s', async (_, rotating, action) => {
  const sequence = (kind, ago, duration) => ({ id: kind, startedAt: new Date(Date.now() - ago * 1000).toISOString(), duration, items: [{ id: kind, sponsorId: 'b', name: 'Marca', kind, duration }] });
  const { calls } = football({ sponsors: [{ _id: 'b', name: 'Marca', active: true, confirmed: true, logo: { secureUrl: 'l.png' }, mediaVideo: 'v' }] },
    { sponsorDeck: { ads: sequence('video', 5, 30), logos: rotating ? sequence('logo', 60, 10) : null } });
  await waitFor(() => expect(key(/^Detener anuncio/)).toBeEnabled());
  expect(key(/^Rotar logos Corta el anuncio/)).toBeInTheDocument();
  fireEvent.click(key(/^Detener anuncio/));
  await waitFor(() => expect(calls).toEqual([['/tournaments/e/sponsors/control', 'POST', { action }]]));
});

test('sin partido activo ofrece activarlo y no envía nada hasta confirmar', async () => {
  const { actions } = football({}, { match: null });
  await waitFor(() => expect(key(/^Silenciar campo/)).toBeEnabled());
  expect(key(/^Gol local/)).toBeDisabled();
  expect(zone('Partido').getByText('sin partido activo')).toBeInTheDocument();
  fireEvent.click(key('Activar partido'));
  const sheet = within(screen.getByRole('dialog', { name: 'Activar partido' }));
  expect(sheet.getByRole('button', { name: 'Elige un partido' })).toBeDisabled();
  fireEvent.click(sheet.getByRole('button', { name: /^Pimampiro vs Urcuquí/ }));
  expect(actions.activateMatch).not.toHaveBeenCalled();
  fireEvent.click(sheet.getByRole('button', { name: 'Activar Pimampiro vs Urcuquí' }));
  await waitFor(() => expect(actions.activateMatch).toHaveBeenCalledWith('m2'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('cambiar de partido avisa antes qué se quita del aire y qué sigue corriendo', async () => {
  const { actions } = football({ cues: [{ id: 'c', type: 'var', label: 'Revisión VAR' }] }, { match: { ...match, clock: { ...match.clock, running: true, startedAt: new Date().toISOString() } }, graphics: { scoreboardVisible: true, main: { type: 'resultado_final' } } });
  await waitFor(() => expect(key(/^Gol OTA/)).toBeEnabled());
  fireEvent.click(key('Cambiar partido'));
  const sheet = within(screen.getByRole('dialog', { name: 'Cambiar partido' }));
  expect(sheet.getByText(/Se quita del aire: Marcador, Resultado final\. Se vacía la cola/)).toBeInTheDocument();
  expect(sheet.queryByRole('button', { name: /^Otavalo/ })).not.toBeInTheDocument();
  fireEvent.click(sheet.getByRole('button', { name: 'Pausar reloj' }));
  await waitFor(() => expect(actions.control).toHaveBeenCalledWith('clock_pause'));
  expect(actions.activateMatch).not.toHaveBeenCalled();
});

test('si el servidor rechaza el cambio, la hoja sigue abierta y Escape no llega a la salida', async () => {
  const { actions } = football();
  actions.activateMatch.mockRejectedValue(new Error('Sin respuesta'));
  const shortcut = jest.fn();
  window.addEventListener('keydown', shortcut);
  await waitFor(() => expect(key(/^Gol OTA/)).toBeEnabled());
  fireEvent.click(key('Cambiar partido'));
  fireEvent.click(key(/^Pimampiro/)); fireEvent.click(key('Activar Pimampiro vs Urcuquí'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin respuesta');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  // El botón desactivado soltó el foco: la tecla llega desde la página.
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(shortcut).not.toHaveBeenCalled();
  window.removeEventListener('keydown', shortcut);
});

test('en computadora una acción que ya es tecla no se repite en el panel', async () => {
  screenSize(true);
  const { view } = football();
  await waitFor(() => expect(key(/^Gol Otavalo/)).toBeEnabled());
  expect(screen.getAllByRole('button', { name: /^Gol/ })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: /^Iniciar/ })).toHaveLength(1);
  view.unmount();
  localStorage.setItem('overlay-favorites:e', JSON.stringify(['mute']));
  football();
  expect(screen.getAllByRole('button', { name: 'Gol' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: /^Iniciar/ })).toHaveLength(1);
});

test('Deshacer dice qué va a deshacer con palabras del operador', async () => {
  football({ events: [{ _id: '2', type: 'clock_start', reversible: false }, { _id: '1', type: 'gol', reversible: true, team: teams.oto }] });
  await waitFor(() => expect(key('Deshacer Gol de Otavalo')).toBeEnabled());
});
const shootout = (score, graphics = { scoreboardVisible: true }) => ({ match: { ...match, score: { home: 1, away: 1, kicksHome: '', kicksAway: '', ...score }, clock: { ...match.clock, period: 'Penales' } }, graphics });
test('en la tanda las teclas de gol registran penales y dicen cuántos van', async () => {
  const { actions } = football({ deck: [...deck, ['gol', 'Gol / goleador', 'event']] }, shootout({ kicksHome: '110', kicksAway: '10' }));
  await waitFor(() => expect(key('Penal OTA 2 de 3')).toBeEnabled());
  expect(screen.queryByRole('button', { name: /^Gol/ })).not.toBeInTheDocument();
  expect(zone('Partido').getByText('el penal se confirma')).toBeInTheDocument();
  expect(key(/^Abrir partido.*Penales 2-1/)).toBeInTheDocument();
  fireEvent.click(key('Penal IBA 1 de 2'));
  expect(actions.pick).toHaveBeenLastCalledWith({ type: 'penal', label: 'Penal', team: 'iba' });
  // El gol de la lista de gráficos tampoco puede cambiar el marcador durante la tanda.
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'Gráficos' }));
  fireEvent.click(key('Penal'));
  expect(actions.pick).toHaveBeenLastCalledWith({ type: 'penal', label: 'Penal', team: undefined });
  expect(actions.addCue).not.toHaveBeenCalled();
});
test('avisa que la tanda no se ve mientras el marcador está oculto', async () => {
  football({}, shootout({}, {}));
  await waitFor(() => expect(key('Penal OTA Sin cobros')).toBeEnabled());
  expect(zone('Partido').getByText('marcador oculto, la tanda no se ve')).toBeInTheDocument();
});
test('corregir la tanda cambia un cobro o quita el último, sin emitir nada', async () => {
  const { actions } = football({}, shootout({ kicksHome: '10', kicksAway: '' }));
  await waitFor(() => expect(key(/^Penal OTA/)).toBeEnabled());
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'Partido' }));
  const card = name => within(screen.getByRole('region', { name }));
  expect(card('Otavalo').getByText('1 de 2 penales')).toBeInTheDocument();
  expect(card('Otavalo').queryByRole('button', { name: /^Cobro/ })).not.toBeInTheDocument();
  fireEvent.click(key('Corregir datos'));
  fireEvent.click(card('Otavalo').getByRole('button', { name: 'Cobro 2 de Otavalo: fallado. Cambiar a anotado' }));
  await waitFor(() => expect(actions.control).toHaveBeenCalledWith('penalty_correct', { side: 'home', index: 1, scored: true }));
  await waitFor(() => expect(key('Quitar el último penal de Otavalo')).toBeEnabled());
  fireEvent.click(key('Quitar el último penal de Otavalo'));
  await waitFor(() => expect(actions.control).toHaveBeenLastCalledWith('penalty_correct', { side: 'home', delta: -1 }));
  expect(screen.queryByRole('button', { name: 'Quitar el último penal de Ibarra' })).not.toBeInTheDocument();
});
test('las animaciones de una marca se emiten desde su propia lista', async () => {
  const brand = { _id: 'b', name: 'Marca', active: true, confirmed: true, logo: { secureUrl: 'l.png' } };
  const { calls, view } = setup({ sponsors: [{ ...brand, mediaMotion: 'm' }] });
  await waitFor(() => expect(key(/^Rotar logos/)).toBeEnabled());
  fireEvent.click(key('Publicidad'));
  expect(screen.getByText('10 s, solo logo y nombre')).toBeInTheDocument();
  fireEvent.click(key('Animaciones (1)'));
  fireEvent.click(key('Emitir animación de Marca'));
  await waitFor(() => expect(calls).toEqual([['/tournaments/e/sponsors/control', 'POST', { action: 'manual_motion', sponsorId: 'b' }]]));
  view.unmount();
  setup({ sponsors: [{ ...brand, phone: '099' }] });
  fireEvent.click(await screen.findByRole('button', { name: 'Publicidad' }));
  expect(screen.queryByRole('button', { name: /^Animaciones/ })).not.toBeInTheDocument();
  expect(screen.getByText('10 s')).toBeInTheDocument();
});
