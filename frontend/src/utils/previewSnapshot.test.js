import { cueWarning, freeMediaSlot, previewSnapshot } from './previewSnapshot';
import { videoStill } from '../components/console/ConsoleAds';

const snapshot = { graphics: { scoreboardVisible: true, clockVisible: true, main: null, temporary: { type: 'var' }, lowerThird: null }, sponsorDeck: { logos: {} }, match: { homeTeam: { id: 'h' }, awayTeam: { id: 'a' }, score: { home: 2, away: 1 } } };
const cue = values => ({ id: '1', preparedAt: '2026-12-28T12:00:00Z', ...values });

test('la previa refleja lo que hará el servidor sin modificar el estado real', () => {
  const before = JSON.stringify(snapshot);
  expect(previewSnapshot(snapshot, cue({ type: 'estadisticas', layer: 'main' })).graphics).toMatchObject({ main: { type: 'estadisticas' }, scoreboardVisible: false, temporary: null });
  expect(previewSnapshot(snapshot, cue({ type: 'rotulo_jugador', layer: 'lower' })).graphics).toMatchObject({ lowerThird: { type: 'rotulo_jugador' }, scoreboardVisible: true });
  expect(previewSnapshot(snapshot, cue({ type: 'gol', layer: 'event', data: { team: 'a' } })).match.score).toEqual({ home: 2, away: 2 });
  expect(previewSnapshot(snapshot, cue({ type: 'preset_final', preset: 'final' })).graphics).toMatchObject({ main: { type: 'resultado_final' }, scoreboardVisible: false });
  expect(previewSnapshot(snapshot, cue({ type: 'scene:s', scene: { id: 's', type: 'break', title: 'Pausa' } })).graphics).toMatchObject({ main: { type: 'broadcast_break' }, temporary: null });
  expect(JSON.stringify(snapshot)).toBe(before);
  expect(previewSnapshot(snapshot, null)).toBeNull();
});
test('avisa cuando la publicidad tapa el gráfico o el marcador desaparece', () => {
  expect(cueWarning(cue({ type: 'var', layer: 'event' }), { adActive: true })).toMatch(/publicidad/);
  expect(cueWarning(cue({ type: 'estadisticas', layer: 'main' }), { adActive: true })).toMatch(/marcador/);
  expect(cueWarning(cue({ type: 'var', layer: 'event' }))).toBe('');
});
test('elige una capa libre y nunca la reservada a publicidad', () => {
  const busy = { visible: true, kind: 'image', config: {}, activatedAt: new Date().toISOString() };
  expect(freeMediaSlot({ 0: busy })).toBe('1');
  expect(freeMediaSlot(Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i, busy])))).toBeNull();
});
test('la miniatura de un video sale de su propia dirección en Cloudinary', () => {
  expect(videoStill('https://res.cloudinary.com/x/video/upload/v1/a.mp4')).toBe('https://res.cloudinary.com/x/video/upload/so_1,w_320,h_180,c_fill/v1/a.jpg');
  expect(videoStill('/media/local.mp4')).toBe('');
});

test('los momentos que cambian el partido lo avisan antes de emitir', () => {
  expect(cueWarning({ preset: 'final' })).toMatch(/detiene el reloj/);
  expect(cueWarning({ preset: 'segundo_tiempo' })).toMatch(/período/);
  expect(cueWarning({ preset: 'juego' })).toBe('');
});
