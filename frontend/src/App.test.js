import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from './App';
import * as eventLogo from './components/overlay/EventLogoField';

test('el logo subido se guarda en el evento nuevo y puede usarse en sus overlays', async () => {
  const logo = { publicId: 'eventos/copa', secureUrl: 'https://res.cloudinary.com/demo/image/upload/copa.png' };
  jest.spyOn(eventLogo, 'uploadEventLogo').mockResolvedValue(logo);
  const original = global.fetch;
  global.fetch = jest.fn(async (url, options) => url.endsWith('/tournaments') && options?.method === 'POST' ? { ok: true, status: 201, json: async () => ({ tournament: { _id: 'new', name: 'Copa nueva' }, overlayUrl: '/overlay/programa?token=test' }) } : original(url, options));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '+ Crear evento' }));
  const name = screen.getByLabelText('Nombre del evento');
  fireEvent.change(name, { target: { value: 'Copa nueva' } });
  fireEvent.submit(name.closest('form'));
  await waitFor(() => expect(global.fetch.mock.calls.some(([url, options]) => url.endsWith('/tournaments') && options?.method === 'POST')).toBe(true));
  const request = global.fetch.mock.calls.find(([url, options]) => url.endsWith('/tournaments') && options?.method === 'POST');
  expect(JSON.parse(request[1].body)).toMatchObject({ name: 'Copa nueva', logo });
});

test('si falla la carga del logo, conserva el formulario y permite reintentar sin crear el evento', async () => {
  jest.spyOn(eventLogo, 'uploadEventLogo').mockRejectedValue(new Error('No se pudo subir el logo'));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '+ Crear evento' }));
  const name = screen.getByLabelText('Nombre del evento');
  fireEvent.change(name, { target: { value: 'Mi campeonato' } });
  fireEvent.submit(name.closest('form'));
  expect(await screen.findByText('No se pudo subir el logo')).toBeInTheDocument();
  expect(name).toHaveValue('Mi campeonato');
  expect(global.fetch.mock.calls.some(([url, options]) => url.endsWith('/tournaments') && options?.method === 'POST')).toBe(false);
  expect(within(name.closest('form')).getByRole('button', { name: 'Crear evento' })).toBeEnabled();
});

beforeEach(() => {
  window.scrollTo = jest.fn();
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  global.fetch = jest.fn(async (url) => {
    let data = [];
    if (url.endsWith('/auth/me')) data = { admin: { name: 'Operador' } };
    if (url.endsWith('/tournaments')) data = [{ _id: 'cup', name: 'Copa de prueba' }];
    if (url.endsWith('/overlay-state')) data = { revision: 1, graphics: {}, generatedAt: '2026-09-11T12:00:00Z' };
    return { ok: true, status: 200, json: async () => data };
  });
});
afterEach(() => { jest.restoreAllMocks(); });

const openLive = async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Control en vivo' }));
};
const panel = name => fireEvent.click(within(screen.getByRole('navigation', { name: 'Consola' })).getByRole('button', { name }));

test('la computadora muestra monitores, teclas y Emitir a la vez, sin enviar nada al abrir', async () => {
  mockLiveMatch();
  await openLive();
  expect(await screen.findByRole('button', { name: /^Gol LOC/i })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Reloj del partido' })).toBeInTheDocument();
  for (const name of ['Gráficos', 'Publicidad', 'OBS', 'Partido']) {
    panel(name);
    expect(screen.getByRole('button', { name: /^Previa/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Gol LOC/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Emitir' })).toBeInTheDocument();
  }
  expect(global.fetch.mock.calls.some(([, options]) => options?.method && options.method !== 'GET')).toBe(false);
});

test('un evento general abre en Gráficos y no ofrece Partido', async () => {
  const original = global.fetch;
  global.fetch = jest.fn(async (url, options) => {
    if (url.endsWith('/tournaments')) return { ok: true, status: 200, json: async () => [{ _id: 'cup', name: 'Evento de prueba', mode: 'general' }] };
    if (url.endsWith('/overlay-state')) return { ok: true, status: 200, json: async () => ({ mode: 'general', graphics: {}, broadcast: { scenes: [] } }) };
    return original(url, options);
  });
  await openLive();
  const nav = within(await screen.findByRole('navigation', { name: 'Consola' }));
  expect(nav.getByRole('button', { name: 'Gráficos' })).toHaveAttribute('aria-current', 'page');
  expect(nav.queryByRole('button', { name: 'Partido' })).not.toBeInTheDocument();
});

describe('consola del teléfono', () => {
  beforeEach(() => { localStorage.clear(); window.matchMedia = jest.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
  afterEach(() => { delete window.matchMedia; });
  const open = async () => {
    mockLiveMatch();
    const original = global.fetch;
    global.fetch = jest.fn((url, options) => {
      const ok = data => Promise.resolve({ ok: true, status: 200, json: async () => data });
      if (url.endsWith('/obs/output')) return ok({ tournament: { id: 'cup', name: 'Copa de prueba', active: true }, connected: true, applied: true, stateConfirmed: true, seenStateRevision: 1, revision: 1 });
      if (url.endsWith('/obs/audio')) return ok({ connected: true, sourceAvailable: true, muted: false, replay: {} });
      return original(url, options);
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Control en vivo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Gol LOC/i })).toBeEnabled());
  };

  test('cambia de pantalla sin perder el evento', async () => {
    await open();
    const nav = within(screen.getByRole('navigation', { name: 'Consola' }));
    expect(nav.getByRole('button', { name: 'Vivo' })).toHaveAttribute('aria-current', 'page');
    for (const name of ['Partido', 'Gráficos', 'Publicidad', 'OBS']) {
      fireEvent.click(nav.getByRole('button', { name }));
      expect(nav.getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('heading', { name: 'Copa de prueba' })).toBeInTheDocument();
    }
    expect(screen.getByRole('region', { name: 'Audio del campo' })).toBeInTheDocument();
  });

  test('un gol pide confirmación y un doble toque lo suma una sola vez', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Gol LOC/i }));
    expect(liveMatch.actions).toEqual([]);
    expect(screen.getByText(/pasa de 0-0 a 1-0/)).toBeInTheDocument();
    const commit = screen.getByRole('button', { name: 'Sumar gol sin goleador' });
    fireEvent.click(commit); fireEvent.click(commit);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(liveMatch.actions).toEqual(['goal_home']);
  });

  test('si el servidor rechaza el gol, la confirmación sigue abierta', async () => {
    await open();
    liveMatch.controlFails = true;
    fireEvent.click(screen.getByRole('button', { name: /^Gol LOC/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Sumar gol sin goleador' }));
    expect((await screen.findAllByText(/Servidor caído/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('preparar un gráfico no toca la salida; solo Emitir lo envía', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Emitir' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /^Revisión VAR/ }));
    expect(screen.getByRole('button', { name: 'Previa: Revisión VAR' })).toBeInTheDocument();
    expect(liveMatch.actions).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Emitir' }));
    await waitFor(() => expect(liveMatch.actions).toEqual(['graphic']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Emitir' })).toBeDisabled());
  });

  test('ajustar un reloj en marcha lo deja corriendo', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Iniciar/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Pausar/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Partido' }));
    fireEvent.click(screen.getByRole('button', { name: '+10 s' }));
    await waitFor(() => expect(liveMatch.actions).toEqual(['clock_start', 'clock_add', 'clock_start']));
  });

  test('sin conexión bloquea las teclas y no reenvía nada al volver', async () => {
    await open();
    const original = global.fetch;
    global.fetch = jest.fn(() => Promise.reject(new Error('sin red')));
    expect(await screen.findByText('Sin conexión con la web', {}, { timeout: 4500 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Gol LOC/i })).toBeDisabled();
    global.fetch = original;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar ahora' }));
    await waitFor(() => expect(screen.queryByText('Sin conexión con la web')).not.toBeInTheDocument());
    expect(liveMatch.actions).toEqual([]);
  }, 10000);
});

test('media se prepara en configuración y no ocupa el control en vivo', async () => {
  await openLive();
  expect(screen.queryByText(/Media y motion graphics/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Configurar evento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Archivos y capas' }));
  expect(await screen.findByText(/Media y motion graphics/)).toBeInTheDocument();
  expect(screen.getByText(/Media y motion graphics/).parentElement).toHaveAttribute('open');
  expect(screen.queryByRole('navigation', { name: 'Consola' })).not.toBeInTheDocument();
});

test('Marca y tema es una pestaña más y permite volver a las otras', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Configurar evento' }));
  const tabs = within(screen.getByRole('navigation', { name: 'Configuración del evento' }));
  fireEvent.click(tabs.getByRole('button', { name: 'Marca y tema' }));
  expect(screen.getByRole('button', { name: 'Guardar identidad' })).toBeInTheDocument();
  const again = within(screen.getByRole('navigation', { name: 'Configuración del evento' }));
  expect(again.getByRole('button', { name: 'Marca y tema' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(again.getByRole('button', { name: 'Partidos y jugadores' }));
  expect(screen.getByRole('textbox', { name: 'Nombre completo' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar identidad' })).not.toBeInTheDocument();
});

test('el evento se elimina con confirmación visible y desaparece del listado', async () => {
  let deleted = false;
  const original = global.fetch;
  global.fetch = jest.fn(async (url, options) => {
    if (url.endsWith('/tournaments/cup') && options?.method === 'DELETE') { deleted = true; return { ok: true, status: 204 }; }
    if (url.endsWith('/tournaments') && deleted) return { ok: true, status: 200, json: async () => [] };
    return original(url, options);
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Configurar evento' }));
  fireEvent.click(screen.getByText('Eliminar este evento'));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar Copa de prueba' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Escribe el nombre del evento para confirmar'), { target: { value: 'Copa de prueba' } });
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  expect(await screen.findByText('Evento eliminado.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Copa de prueba' })).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('los errores de eliminación permanecen visibles y permiten reintentar', async () => {
  const original = global.fetch;
  global.fetch = jest.fn((url, options) => url.endsWith('/tournaments/cup') && options?.method === 'DELETE' ? Promise.resolve({ ok: false, status: 500, json: async () => ({ message: 'No se pudo eliminar el evento' }) }) : original(url, options));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Configurar evento' }));
  fireEvent.click(screen.getByText('Eliminar este evento'));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar Copa de prueba' }));
  fireEvent.change(screen.getByLabelText('Escribe el nombre del evento para confirmar'), { target: { value: 'Copa de prueba' } });
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo eliminar el evento');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeEnabled();
});

test('un backend sin la ruta de eliminación informa el problema en lugar de un error genérico', async () => {
  const original = global.fetch;
  global.fetch = jest.fn((url, options) => url.endsWith('/tournaments/cup') && options?.method === 'DELETE' ? Promise.resolve({ ok: false, status: 404, json: async () => { throw new Error('Respuesta HTML'); } }) : original(url, options));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Configurar evento' }));
  fireEvent.click(screen.getByText('Eliminar este evento'));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar Copa de prueba' }));
  fireEvent.change(screen.getByLabelText('Escribe el nombre del evento para confirmar'), { target: { value: 'Copa de prueba' } });
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('El servidor no reconoce la ruta para eliminar eventos');
  expect(error).toHaveTextContent('HTTP 404');
});

test('la biblioteca de auspiciantes funciona sin tener eventos creados', async () => {
  const original = global.fetch;
  global.fetch = jest.fn(url => url.endsWith('/tournaments') ? Promise.resolve({ ok: true, status: 200, json: async () => [] }) : original(url));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Auspiciantes' }));
  expect(await screen.findByText('Tu biblioteca empieza aquí')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '+ Nuevo auspiciante' }));
  expect(screen.getByLabelText('Nombre comercial')).toBeInTheDocument();
  expect(screen.queryByText(/Confirmado en/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Media y motion graphics/)).not.toBeInTheDocument();
});

test('la selección de auspiciantes pertenece a la configuración del evento', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Configurar evento' }));
  expect(await screen.findByText('Auspiciantes de Copa de prueba')).toBeInTheDocument();
  expect(screen.getByText('Elegir de la biblioteca')).toBeInTheDocument();
  expect(screen.queryByText('Crear auspiciante')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Administrar biblioteca' }));
  expect(await screen.findByText('Tus marcas, siempre disponibles')).toBeInTheDocument();
  expect(screen.queryByText('Auspiciantes de Copa de prueba')).not.toBeInTheDocument();
});

test('el menú permite acceder a torneo, enlaces y cierre de sesión', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Configurar evento' }));
  const more = await screen.findByRole('button', { name: 'Más' });
  expect(more).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(more);
  expect(screen.getByLabelText('Torneo activo')).toHaveValue('cup');
  expect(screen.getByRole('region', { name: 'Torneo y sesión' })).toHaveTextContent('Copiar el enlace de OBS mantiene la misma dirección');
  fireEvent.click(more);
  expect(screen.queryByLabelText('Torneo activo')).not.toBeInTheDocument();
});

test('un fallo de conexión se comunica sin afirmar que está sincronizado', async () => {
  const original = global.fetch;
  global.fetch = jest.fn((url) => url.endsWith('/health') ? Promise.reject(new Error('offline')) : original(url));
  render(<App />);
  await waitFor(() => expect(screen.getByText('Sin conexión')).toBeInTheDocument());
  expect(screen.queryByText(/Sincronizado/)).not.toBeInTheDocument();
});

const liveMatch = { controlFails: false };
const mockLiveMatch = () => {
  const original = global.fetch;
  let running = false;
  liveMatch.actions = [];
  liveMatch.controlFails = false;
  const state = () => ({ tournamentId: 'cup', revision: 1, graphics: {}, match: { id: 'm1', homeTeam: { id: 'h', name: 'Local', code: 'LOC' }, awayTeam: { id: 'a', name: 'Visita', code: 'VIS' }, score: { home: 0, away: 0 }, clock: { running, elapsedSeconds: 0, startedAt: null, period: 'Primer tiempo' } } });
  const ok = data => ({ ok: true, status: 200, json: async () => data });
  global.fetch = jest.fn(async (url, options) => {
    if (url.endsWith('/tournaments')) return ok([{ _id: 'cup', name: 'Copa de prueba', activeMatch: { _id: 'm1' } }]);
    if (url.includes('/matches?tournament=')) return ok([{ _id: 'm1', homeTeam: { _id: 'h', name: 'Local' }, awayTeam: { _id: 'a', name: 'Visita' }, clock: { running: false } }]);
    if (url.endsWith('/overlay-state')) return ok(state());
    if (url.endsWith('/matches/m1/control')) {
      const { action } = JSON.parse(options.body);
      liveMatch.actions.push(action);
      if (liveMatch.controlFails) return { ok: false, status: 503, json: async () => ({ message: 'Servidor caído' }) };
      if (action === 'clock_start') running = true;
      if (action === 'clock_pause') running = false;
      return ok({ snapshot: state() });
    }
    return original(url, options);
  });
};

test('Espacio alterna el reloj también después de pulsar una tecla de la consola', async () => {
  mockLiveMatch();
  await openLive();
  for (const expected of [['clock_start'], ['clock_start', 'clock_pause'], ['clock_start', 'clock_pause', 'clock_start']]) {
    const key = await screen.findByRole('button', { name: expected.length % 2 ? /^Iniciar reloj/ : /^Pausar reloj/ });
    fireEvent.keyDown(key, { key: ' ' });
    await waitFor(() => expect(liveMatch.actions).toEqual(expected));
  }
});

test('un gráfico que el servidor rechaza permanece en la cola hasta emitirse', async () => {
  mockLiveMatch();
  await openLive();
  await screen.findByRole('button', { name: /^Gol LOC/i });
  panel('Gráficos');
  const queued = () => screen.queryByRole('button', { name: 'Quitar Revisión VAR de la cola' });
  const take = () => screen.getByRole('button', { name: 'Emitir' });
  const prepare = screen.getAllByRole('button', { name: /^Revisión VAR/ })[0];
  await waitFor(() => expect(prepare).toBeEnabled());
  fireEvent.click(prepare);
  expect(queued()).toBeInTheDocument();
  liveMatch.controlFails = true;
  fireEvent.click(take());
  expect(await screen.findByText(/Servidor caído/)).toBeInTheDocument();
  expect(queued()).toBeInTheDocument();
  expect(screen.queryByText(/enviado al aire/)).not.toBeInTheDocument();
  liveMatch.controlFails = false;
  await waitFor(() => expect(take()).toBeEnabled());
  fireEvent.click(take());
  await waitFor(() => expect(queued()).not.toBeInTheDocument());
});

test('H y V abren el gol de su equipo; con la ventana abierta los atajos no actúan', async () => {
  mockLiveMatch();
  await openLive();
  await screen.findByRole('button', { name: /^Gol LOC/i });
  fireEvent.keyDown(document.body, { key: 'v' });
  expect(await screen.findByRole('dialog', { name: 'Gol de Visita' })).toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: ' ' });
  fireEvent.keyDown(document.body, { key: 'h' });
  expect(screen.getByRole('dialog', { name: 'Gol de Visita' })).toBeInTheDocument();
  expect(liveMatch.actions).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent.keyDown(document.body, { key: 'h' });
  expect(await screen.findByRole('dialog', { name: 'Gol de Local' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sumar gol sin goleador' }));
  await waitFor(() => expect(liveMatch.actions).toEqual(['goal_home']));
});

test('el panel deportivo recibe los cambios hechos desde otro dispositivo', async () => {
  mockLiveMatch();
  const original = global.fetch;
  let home = 0;
  global.fetch = jest.fn((url, options) => url.endsWith('/overlay-state') ? Promise.resolve({ ok: true, status: 200, json: async () => ({ tournamentId: 'cup', revision: 1 + home, graphics: {}, match: { id: 'm1', score: { home, away: 0 }, clock: {} } }) }) : original(url, options));
  await openLive();
  expect(await screen.findByRole('button', { name: /^Abrir partido. Local 0/ })).toBeInTheDocument();
  home = 1;
  expect(await screen.findByRole('button', { name: /^Abrir partido. Local 1/ }, { timeout: 4500 })).toBeInTheDocument();
}, 10000);

// `server` hace de servidor: cambiar `active` equivale a que otro dispositivo cambie el partido.
const mockTwoMatches = () => {
  const original = global.fetch;
  const server = { active: 'm1', listed: null, revision: 1, posts: [] };
  const names = { m1: ['Otavalo', 'Ibarra'], m2: ['Pimampiro', 'Urcuquí'] };
  const match = id => ({ status: 'programado', homeTeam: { _id: `${id}-h`, id: `${id}-h`, name: names[id][0] }, awayTeam: { _id: `${id}-a`, id: `${id}-a`, name: names[id][1] }, score: { home: 0, away: 0 }, clock: {} });
  const state = () => ({ tournamentId: 'cup', revision: server.revision, graphics: {}, match: { ...match(server.active), id: server.active } });
  const ok = data => ({ ok: true, status: 200, json: async () => data });
  global.fetch = jest.fn(async (url, options) => {
    if (options?.method === 'POST') server.posts.push([url.split('/api/sports')[1], JSON.parse(options.body)]);
    if (url.endsWith('/active-match')) { server.active = JSON.parse(options.body).matchId; server.revision += 1; return ok({}); }
    if (url.endsWith('/control')) return ok({ snapshot: state() });
    if (url.endsWith('/tournaments')) return ok([{ _id: 'cup', name: 'Copa de prueba', activeMatch: { _id: server.listed || server.active } }]);
    if (url.includes('/matches?tournament=')) return ok(['m1', 'm2'].map(id => ({ ...match(id), _id: id })));
    if (url.endsWith('/overlay-state')) return ok(state());
    return original(url, options);
  });
  return server;
};

test('activa otro partido sin salir de Control en vivo', async () => {
  const server = mockTwoMatches();
  await openLive();
  await screen.findByRole('button', { name: /^Gol Otavalo/ });
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar partido' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Pimampiro vs Urcuquí/ }));
  const commit = screen.getByRole('button', { name: 'Activar Pimampiro vs Urcuquí' });
  await waitFor(() => expect(commit).toBeEnabled());
  expect(server.posts).toEqual([]);
  fireEvent.click(commit);
  expect(await screen.findByRole('button', { name: /^Gol Pimampiro/ })).toBeInTheDocument();
  expect(await screen.findByText('Ahora controlas Pimampiro vs Urcuquí.')).toBeInTheDocument();
  expect(server.posts).toEqual([['/tournaments/cup/active-match', { matchId: 'm2' }]]);
});

test('si otro dispositivo cambia el partido, nada va al anterior y la cola se vacía', async () => {
  const server = mockTwoMatches();
  await openLive();
  await screen.findByRole('button', { name: /^Gol Otavalo/ });
  const prepare = screen.getAllByRole('button', { name: /^Revisión VAR/ })[0];
  await waitFor(() => expect(prepare).toBeEnabled());
  fireEvent.click(prepare);
  expect(screen.getByRole('button', { name: 'Emitir' })).toBeEnabled();
  // La salida ya es del partido nuevo, pero la lista del panel todavía responde con el anterior.
  server.listed = 'm1'; server.active = 'm2'; server.revision += 1;
  await screen.findByRole('button', { name: /^Gol Pimampiro/ }, { timeout: 4500 });
  fireEvent.keyDown(document.body, { key: ' ' });
  expect(await screen.findByText('Otro dispositivo cambió el partido. Actualizando…')).toBeInTheDocument();
  expect(server.posts).toEqual([]);
  server.listed = null;
  await waitFor(() => expect(screen.getByRole('button', { name: 'Emitir' })).toBeDisabled(), { timeout: 4500 });
  fireEvent.keyDown(document.body, { key: ' ' });
  await waitFor(() => expect(server.posts).toEqual([['/matches/m2/control', { action: 'clock_start' }]]));
}, 15000);

test('el menú Eventos cierra el formulario de evento nuevo', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '+ Crear evento' }));
  expect(screen.getByLabelText('Nombre del evento')).toBeInTheDocument();
  fireEvent.click(within(document.querySelector('.ws-nav')).getByRole('button', { name: 'Eventos' }));
  expect(screen.queryByLabelText('Nombre del evento')).toBeNull();
  expect(await screen.findByText('Copa de prueba')).toBeInTheDocument();
});
