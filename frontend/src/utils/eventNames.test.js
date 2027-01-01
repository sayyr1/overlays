import { eventName } from './eventNames';

const graphics = { rotulo_jugador: 'Rótulo jugador', resultado_final: 'Resultado final', juego: 'En juego', var: 'Revisión VAR' };

test('el historial se lee sin nombres internos', () => {
  expect(eventName({ type: 'correccion_cronometro' }, graphics)).toBe('Reloj corregido');
  expect(eventName({ type: 'preset_juego' }, graphics)).toBe('En juego');
  expect(eventName({ type: 'grafico_resultado_final' }, graphics)).toBe('Resultado final');
  expect(eventName({ type: 'rotulo_rotulo_jugador' }, graphics)).toBe('Rótulo jugador');
  expect(eventName({ type: 'var' }, graphics)).toBe('Revisión VAR');
});
test('un gol dice de qué equipo es', () => {
  expect(eventName({ type: 'gol', team: { shortName: 'Otavalo', name: 'Selección de Otavalo' } })).toBe('Gol de Otavalo');
  expect(eventName({ type: 'gol' })).toBe('Gol');
});
test('un tipo desconocido no queda en blanco', () => {
  expect(eventName({ type: 'tipo_nuevo' })).toBe('tipo nuevo');
  expect(eventName({})).toBe('Acción');
});
test('el historial distingue un penal anotado de uno fallado', () => {
  const team = { shortName: 'Ibarra' };
  expect(eventName({ type: 'penal_convertido', team })).toBe('Penal anotado de Ibarra');
  expect(eventName({ type: 'penal_fallado', team })).toBe('Penal fallado de Ibarra');
  expect(eventName({ type: 'correccion_penales' })).toBe('Penales corregidos');
});
