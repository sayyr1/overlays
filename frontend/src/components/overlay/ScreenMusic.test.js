import React from 'react';
import { act, render } from '@testing-library/react';
import ScreenMusic from './ScreenMusic';
import OverlayComposition, { winnerOf } from './OverlayComposition';
import { previewSnapshot } from './previewFixture';

let made;
beforeEach(() => {
  jest.useFakeTimers(); made = {};
  global.Audio = jest.fn(src => {
    const audio = { src, paused: true, readyState: 1, duration: 60, currentTime: 0, volume: 1, addEventListener() {}, removeEventListener() {}, play: jest.fn(async () => { audio.paused = false; }), pause: jest.fn(() => { audio.paused = true; }) };
    made[src.match(/([\w-]+)\.ogg/)[1]] = audio; return audio;
  });
});
afterEach(() => { jest.useRealTimers(); delete global.Audio; });
const screen = (type, ago = 0) => ({ id: type, type, activatedAt: new Date(Date.now() - ago).toISOString() });
const wait = ms => act(() => { jest.advanceTimersByTime(ms); });

test('sin permiso no carga ni reproduce nada', () => {
  render(<ScreenMusic graphic={screen('presentacion')} enabled={false} />);
  expect(global.Audio).not.toHaveBeenCalled();
});
test('cada pantalla sube su música y al retirarla se apaga de forma gradual', () => {
  const { rerender } = render(<ScreenMusic graphic={screen('presentacion')} enabled />);
  expect(made.inicio.volume).toBe(0);
  wait(1500); expect(made.inicio.volume).toBe(0.5); expect(made.inicio.paused).toBe(false);
  rerender(<ScreenMusic graphic={null} enabled />);
  wait(500); expect(made.inicio.volume).toBeGreaterThan(0); expect(made.inicio.volume).toBeLessThan(0.5);
  wait(1500); expect(made.inicio.volume).toBe(0); expect(made.inicio.paused).toBe(true);
  rerender(<ScreenMusic graphic={screen('estadisticas')} enabled />);
  wait(1500); expect(Object.values(made).every(audio => audio.paused)).toBe(true);
});
test('cambia de pieza, calla durante un anuncio en video y se apaga al quitar el permiso', () => {
  const half = screen('descanso');
  const { rerender } = render(<ScreenMusic graphic={screen('presentacion')} enabled />);
  wait(1500); rerender(<ScreenMusic graphic={half} enabled />); wait(1500);
  expect([made.inicio.paused, made['medio-tiempo'].volume]).toEqual([true, 0.5]);
  rerender(<ScreenMusic graphic={half} enabled paused />); wait(1500);
  expect(made['medio-tiempo'].paused).toBe(true);
  rerender(<ScreenMusic graphic={half} enabled />); wait(1500);
  expect(made['medio-tiempo'].volume).toBe(0.5);
  rerender(<ScreenMusic graphic={half} enabled={false} />); wait(1500);
  expect(made['medio-tiempo'].paused).toBe(true);
});
test('al recargar OBS retoma la música donde iba', () => {
  render(<ScreenMusic graphic={screen('resultado_final', 75000)} enabled />);
  expect(made.final.currentTime).toBeCloseTo(15, 0);
});
test('la vista previa del panel nunca suena', () => {
  const snapshot = { ...previewSnapshot, graphics: { screenMusic: true, main: screen('descanso') } };
  const { unmount } = render(<OverlayComposition snapshot={snapshot} preview />);
  expect(global.Audio).not.toHaveBeenCalled();
  unmount(); render(<OverlayComposition snapshot={snapshot} />);
  wait(1500); expect(made['medio-tiempo'].paused).toBe(false);
});
test('solo el resultado final destaca al ganador, también por penales, y un empate a nadie', () => {
  expect(winnerOf({ score: { home: 1, away: 1, penaltiesHome: 3, penaltiesAway: 4 } })).toBe('away');
  expect(winnerOf({ score: { home: 1, away: 1 } })).toBeUndefined();
  const show = type => render(<OverlayComposition snapshot={{ ...previewSnapshot, graphics: { main: screen(type) } }} />).container.querySelectorAll('[data-winner]');
  expect(show('descanso')).toHaveLength(0);
  expect(show('resultado_final')).toHaveLength(1);
});
