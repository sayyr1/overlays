import { shootoutOf } from './shootout';

const match = (kicksHome, kicksAway, extra) => ({ clock: { period: 'Penales' }, score: { home: 1, away: 1, kicksHome, kicksAway, ...extra } });
const marks = team => team.kicks.map(kick => kick.result || '-').join('');

test('cada equipo muestra sus cobros y los que faltan de los cinco', () => {
  const start = shootoutOf(match('', ''));
  expect([marks(start.home), marks(start.away)]).toEqual(['-----', '-----']);
  const { home, away } = shootoutOf(match('1101', '010'));
  expect([marks(home), home.scored, home.taken]).toEqual(['1101-', 3, 4]);
  expect([marks(away), away.scored, away.taken]).toEqual(['010--', 1, 3]);
});
test('la muerte súbita añade una ronda solo mientras siguen empatados', () => {
  expect(marks(shootoutOf(match('11111', '11111')).home)).toBe('11111-');
  expect(marks(shootoutOf(match('11111', '11110')).home)).toBe('11111');
  const { home, away } = shootoutOf(match('111111', '11111'));
  expect([marks(home), marks(away)]).toEqual(['111111', '11111-']);
});
test('una tanda larga muestra los últimos diez cobros sin perder el total', () => {
  const { home } = shootoutOf(match('111111111101', '111111111111'));
  expect(home.kicks).toHaveLength(10);
  expect(home.kicks[0].number).toBe(3);
  expect(marks(home)).toBe('1111111101');
  expect([home.scored, home.taken]).toEqual([11, 12]);
});
test('sin tanda no hay cobros, y un partido antiguo con solo el total no inventa el detalle', () => {
  expect(shootoutOf(null)).toBeNull();
  expect(shootoutOf({ clock: { period: 'Segundo tiempo' }, score: { home: 1, away: 1, kicksHome: '', kicksAway: '' } })).toBeNull();
  expect(shootoutOf(match(undefined, undefined, { penaltiesHome: 4, penaltiesAway: 3 }))).toBeNull();
  // El servidor continúa desde ese total: ambos lados usan la misma regla.
  const { home, away } = shootoutOf(match('11110', '', { penaltiesHome: 4, penaltiesAway: 3 }));
  expect([home.scored, away.scored]).toEqual([4, 3]);
  // Terminado el partido, la tanda sigue siendo parte del resultado.
  expect(shootoutOf({ clock: { period: 'Final' }, score: { kicksHome: '1', kicksAway: '0' } })).not.toBeNull();
});
