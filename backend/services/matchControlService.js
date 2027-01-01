import crypto from 'crypto';
import SportsEvent from '../models/SportsEvent.js';
import { currentElapsedSeconds, pauseClock, startClock } from './sportsClock.js';
import { controlError, mutateMatch } from './matchMutation.js';
import { updateOverlayState } from './overlayStateService.js';

const mainTypes = ['presentacion', 'enfrentamiento', 'alineacion_local', 'alineacion_visitante', 'formacion_local', 'formacion_visitante', 'descanso', 'resultado_final', 'estadisticas', 'tabla_vivo', 'arbitros'];
const fullscreenTypes = ['descanso', 'resultado_final', 'estadisticas', 'tabla_vivo'];
const lowerTypes = ['rotulo_jugador', 'rotulo_entrenador', 'narradores', 'comentaristas', 'rotulo', 'jugador_destacado'];
const cards = { yellow_card: ['yellowCards', 'tarjeta_amarilla'], red_card: ['redCards', 'tarjeta_roja'] };
const statFields = ['possession', 'shots', 'onTarget', 'corners', 'fouls'];
const number = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
const count = value => Math.max(0, number(value));
const sideOf = value => (['home', 'away'].includes(value) ? value : null);
const other = side => (side === 'home' ? 'away' : 'home');
// The shootout is stored kick by kick and its total follows. A match that only has the total starts from those goals.
const sideName = side => (side === 'home' ? 'Home' : 'Away');
const kicksOf = (match, side) => match.score?.[`kicks${sideName(side)}`] || '1'.repeat(count(match.score?.[`penalties${sideName(side)}`]));
const kickPaths = (side, kicks) => ({ [`score.kicks${sideName(side)}`]: kicks, [`score.penalties${sideName(side)}`]: kicks.split('1').length - 1 });
const clockPaths = clock => ({ 'clock.elapsedSeconds': clock.elapsedSeconds, 'clock.startedAt': clock.startedAt, 'clock.running': clock.running });

const graphicOf = (type, input, now, data = input.data || {}) => {
  const duration = input.duration === undefined ? 8000 : count(input.duration);
  return { id: crypto.randomUUID(), type, data, activatedAt: now, expiresAt: duration ? new Date(now.getTime() + duration) : null, duration };
};

// Actions that only touch the output, never the match.
const outputChanges = (action, input) => {
  if (action === 'hide_graphic') return { [{ main: 'mainGraphic', lower: 'lowerThird' }[input.layer] || 'temporaryGraphic']: null };
  if (action === 'clear_graphics') return { mainGraphic: null, temporaryGraphic: null, lowerThird: null };
  if (action === 'hide_all') return { mainGraphic: null, temporaryGraphic: null, lowerThird: null, scoreboardVisible: false, clockVisible: false, channelBugVisible: false, sponsorBugVisible: false };
  if (action === 'scoreboard') return { scoreboardVisible: Boolean(input.visible) };
  if (action === 'layer') {
    if (!['clockVisible', 'channelBugVisible', 'sponsorBugVisible', 'screenMusic'].includes(input.field)) throw controlError('Capa permanente no válida.');
    return { [input.field]: Boolean(input.visible) };
  }
  return null;
};

const presetChanges = (preset, now) => {
  const screen = type => ({ mainGraphic: { id: crypto.randomUUID(), type, activatedAt: now, data: {} }, temporaryGraphic: null, lowerThird: null, scoreboardVisible: false, clockVisible: false });
  const play = { mainGraphic: null, temporaryGraphic: null, scoreboardVisible: true, clockVisible: true };
  return { inicio: () => screen('presentacion'), juego: () => play, descanso: () => screen('descanso'), segundo_tiempo: () => play, final: () => screen('resultado_final') }[preset]?.();
};

// Describes an action: how it changes the match, what goes on air and how it is recorded.
const planAction = (action, input, now) => {
  const none = () => ({});
  if (['goal_home', 'goal_away', 'penalty_home', 'penalty_away'].includes(action)) {
    const [kind, side] = action.split('_');
    const { scored = true } = input;
    if (typeof scored !== 'boolean') throw controlError('Resultado del penal no válido.');
    const [graphic, type] = kind === 'goal' ? ['gol', 'gol'] : scored ? ['penal', 'penal_convertido'] : ['penalty_missed', 'penal_fallado'];
    return {
      change: match => kind === 'goal' ? { [`score.${side}`]: count(match.score?.[side]) + 1 } : { ...kickPaths(side, kicksOf(match, side) + (scored ? '1' : '0')), 'clock.period': 'Penales' },
      graphic: graphicOf(graphic, input, now, { ...(input.data || {}), side, teamName: input.teamName || '' }),
      type,
    };
  }
  // Fixes one kick, or removes the last one. Nothing goes on air.
  if (action === 'penalty_correct') {
    const side = sideOf(input.side), { index, scored } = input, last = input.delta === -1;
    if (!side || !(last || (Number.isInteger(index) && index >= 0 && typeof scored === 'boolean'))) throw controlError('Corrección de penales no válida.');
    return {
      type: 'correccion_penales',
      change: match => {
        const kicks = kicksOf(match, side);
        if (last) return kickPaths(side, kicks.slice(0, -1));
        if (index >= kicks.length) throw controlError('Ese cobro ya no está en la tanda. Revisa los penales.', 409);
        return kickPaths(side, `${kicks.slice(0, index)}${scored ? '1' : '0'}${kicks.slice(index + 1)}`);
      },
    };
  }
  if (action === 'score_adjust') {
    const side = sideOf(input.side), delta = Math.trunc(number(input.delta));
    if (!side || !delta) throw controlError('Corrección de marcador no válida.');
    return { change: match => ({ [`score.${side}`]: count(count(match.score?.[side]) + delta) }), type: 'correccion_marcador' };
  }
  if (action === 'score_manual') return { change: () => ({ 'score.home': count(input.home), 'score.away': count(input.away) }), type: 'correccion_marcador' };
  if (action === 'clock_start') return { change: match => ({ ...clockPaths(startClock(match.clock, now)), status: 'en_vivo' }), output: { clockVisible: true, scoreboardVisible: true }, reversible: false };
  if (action === 'clock_pause') return { change: match => clockPaths(pauseClock(match.clock, now)), reversible: false };
  if (action === 'clock_reset') return { change: () => ({ ...clockPaths({ elapsedSeconds: 0, startedAt: null, running: false }), 'clock.addedTime': 0 }) };
  if (action === 'clock_correct') return { change: match => clockPaths({ ...pauseClock(match.clock, now), elapsedSeconds: count(input.seconds) }), type: 'correccion_cronometro' };
  if (action === 'clock_add') return { change: match => clockPaths({ ...pauseClock(match.clock, now), elapsedSeconds: count(currentElapsedSeconds(match.clock, now) + number(input.seconds)) }) };
  if (action === 'period') {
    const period = String(input.period || 'Primer tiempo');
    const status = input.status || (period === 'Descanso' ? 'descanso' : null);
    return { change: () => ({ 'clock.period': period, ...(status ? { status } : {}) }), type: 'cambio_periodo' };
  }
  if (action === 'added_time') return { change: () => ({ 'clock.addedTime': count(input.minutes) }) };
  if (action === 'stats') {
    const side = sideOf(input.side), { field } = input;
    if (!side || !statFields.includes(field)) throw controlError('Estadística no válida.');
    return {
      type: 'actualizacion_estadistica',
      change: match => {
        const value = count(input.delta === undefined ? input.value : number(match.stats?.[side]?.[field]) + number(input.delta));
        if (field !== 'possession') return { [`stats.${side}.${field}`]: value };
        const possession = Math.min(100, value);
        return { [`stats.${side}.possession`]: possession, [`stats.${other(side)}.possession`]: 100 - possession };
      },
    };
  }
  if (action === 'discipline') {
    const side = sideOf(input.side), delta = Math.trunc(number(input.delta));
    const card = Object.keys(cards).find(key => cards[key][0] === input.field);
    if (!side || !card) throw controlError('Tarjeta no válida.');
    return {
      change: match => ({ [`discipline.${side}.${input.field}`]: count(count(match.discipline?.[side]?.[input.field]) + delta) }),
      // Taking a card away is a correction: nothing goes on air.
      graphic: delta > 0 ? graphicOf(card, input, now) : null, type: delta > 0 ? cards[card][1] : 'correccion_tarjeta',
    };
  }
  const card = action === 'graphic' ? input.type : action;
  if (cards[card]) {
    const [field, type] = cards[card];
    const team = String(input.team || input.data?.team || '');
    return {
      graphic: graphicOf(card, input, now), type,
      change: match => {
        const side = team && team === String(match.homeTeam) ? 'home' : team && team === String(match.awayTeam) ? 'away' : null;
        return side ? { [`discipline.${side}.${field}`]: count(match.discipline?.[side]?.[field]) + 1 } : {};
      },
    };
  }
  if (action === 'graphic') {
    const type = String(input.type || 'aviso'), graphic = graphicOf(type, input, now);
    if (mainTypes.includes(type)) return { change: none, output: { mainGraphic: graphic, ...(fullscreenTypes.includes(type) ? { scoreboardVisible: false, temporaryGraphic: null } : {}) }, type: `grafico_${type}`, reversible: false };
    if (lowerTypes.includes(type)) return { change: none, output: { lowerThird: graphic }, type: `rotulo_${type}`, reversible: false };
    return { change: none, graphic };
  }
  if (['substitution', 'var', 'injury', 'penalty_missed'].includes(action)) return { change: none, graphic: graphicOf(action, input, now) };
  if (action === 'preset') {
    const output = presetChanges(String(input.preset || ''), now);
    if (!output) throw controlError('Escena rápida no válida.');
    return {
      output, type: `preset_${input.preset}`, reversible: false,
      change: match => input.preset === 'segundo_tiempo' ? { 'clock.period': 'Segundo tiempo', status: 'en_vivo' }
        : input.preset === 'final' ? { ...clockPaths(pauseClock(match.clock, now)), status: 'finalizado' } : {},
    };
  }
  throw controlError('Acción de control no reconocida.');
};

export const runMatchControl = async ({ matchId, input = {}, actorId = null }) => {
  const action = String(input.action || '');
  const now = new Date();
  const outputOnly = outputChanges(action, input);
  if (outputOnly) {
    const { match } = await mutateMatch(matchId, () => ({}));
    const { snapshot } = await updateOverlayState(match.tournament, outputOnly, actorId);
    return { match, snapshot };
  }
  const plan = planAction(action, input, now);
  const { match, before, changes } = await mutateMatch(matchId, plan.change);
  const { snapshot } = await updateOverlayState(match.tournament, { ...(plan.output || {}), ...(plan.graphic ? { temporaryGraphic: plan.graphic } : {}) }, actorId);
  await SportsEvent.create({
    match: match._id, tournament: match.tournament, team: input.team, player: input.player,
    playerIn: input.playerIn, playerOut: input.playerOut, type: plan.type || action,
    minute: Math.floor(currentElapsedSeconds(match.clock, now) / 60), period: match.clock.period,
    data: input.data, changes, actor: actorId,
    clockDelta: currentElapsedSeconds(match.clock, now) - currentElapsedSeconds(before.clock, now),
    reversible: plan.reversible !== false,
  });
  return { match, snapshot };
};

const read = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
const equal = (a, b) => (a instanceof Date || b instanceof Date ? Boolean(a && b) && new Date(a).getTime() === new Date(b).getTime() : (a ?? null) === (b ?? null));
const timePaths = ['clock.elapsedSeconds', 'clock.startedAt', 'clock.running'];

// Reverses one action's own effect and keeps whatever happened after it.
export const undoChanges = (match, event) => {
  const result = {};
  const time = event.changes.filter(({ path }) => timePaths.includes(path));
  for (const { path, from, to } of event.changes) {
    if (timePaths.includes(path)) continue;
    const current = read(match, path);
    // Possession and the shootout total depend on another field: both go back, or neither does.
    if (typeof from === 'number' && typeof to === 'number' && /^(score|discipline|stats)\./.test(path) && !/\.(possession|penalties\w+)$/.test(path)) result[path] = count(number(current) - (to - from));
    else if (equal(current, to)) result[path] = from;
  }
  if (time.length) {
    // Untouched since then: resume exactly as before. Otherwise only correct the seconds.
    if (time.every(({ path, to }) => equal(read(match, path), to))) for (const { path, from } of time) result[path] = from;
    else result['clock.elapsedSeconds'] = count(number(match.clock?.elapsedSeconds) - number(event.clockDelta));
  }
  return result;
};

export const undoLastAction = async ({ matchId, actorId = null }) => {
  // Claiming the event first prevents two devices from undoing it twice.
  const event = await SportsEvent.findOneAndUpdate({ match: matchId, reversible: true, undoneAt: null, changes: { $exists: true } }, { $set: { undoneAt: new Date() } }, { sort: { createdAt: -1 }, returnDocument: 'after' }).lean();
  if (!event) throw controlError('No hay una acción reversible.');
  let match;
  try { ({ match } = await mutateMatch(matchId, current => undoChanges(current, event))); }
  catch (error) { await SportsEvent.updateOne({ _id: event._id }, { $set: { undoneAt: null } }); throw error; }
  const { snapshot } = await updateOverlayState(match.tournament, { temporaryGraphic: null }, actorId);
  return { match, snapshot, undoneEvent: event._id };
};
