// Penalty shootout, kick by kick. Each team stores one character per kick: '1' scored, '0' missed.
const usual = 5, shown = 10;
const goals = kicks => kicks.split('1').length - 1;

export const inShootout = match => match?.clock?.period === 'Penales';

// null without a shootout, and in older matches that only stored its total.
export function shootoutOf(match) {
  const score = match?.score || {};
  if (!score.kicksHome && !score.kicksAway && (!inShootout(match) || score.penaltiesHome || score.penaltiesAway)) return null;
  const [home, away] = ['Home', 'Away'].map(side => score[`kicks${side}`] || '1'.repeat(Number(score[`penalties${side}`]) || 0));
  const taken = Math.max(home.length, away.length);
  // Sudden death: a complete round that leaves them level calls for one more.
  const level = home.length === away.length && goals(home) === goals(away);
  const rounds = Math.max(usual, taken + (taken >= usual && level ? 1 : 0));
  const first = Math.max(0, rounds - shown);
  const team = kicks => ({ scored: goals(kicks), taken: kicks.length, kicks: Array.from({ length: rounds - first }, (_, index) => ({ number: first + index + 1, result: kicks[first + index] })) });
  return { home: team(home), away: team(away) };
}
