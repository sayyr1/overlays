import SportsMatch from '../models/SportsMatch.js';
import Tournament from '../models/Tournament.js';
import SportsEvent from '../models/SportsEvent.js';
import OverlayState from '../models/OverlayState.js';
import { updateOverlayState } from './overlayStateService.js';

// Every match graphic is drawn with the active match: left on air, "final result" would show the next one at 0-0.
const matchOffAir = { mainGraphic: null, temporaryGraphic: null, lowerThird: null, scoreboardVisible: false, clockVisible: false };

export const activateMatch = async ({ tournamentId, matchId, actorId = null }) => {
  const [tournament, match] = await Promise.all([
    Tournament.findById(tournamentId).select('activeMatch').lean(),
    SportsMatch.findOne({ _id: matchId, tournament: tournamentId }).select('_id').lean(),
  ]);
  if (!tournament || !match) throw Object.assign(new Error('El partido no pertenece al torneo.'), { status: 404 });
  const changes = tournament.activeMatch && String(tournament.activeMatch) !== String(match._id);
  // Off air first: if anything fails halfway, the audience never sees one match with the other's graphics.
  if (changes) await updateOverlayState(tournamentId, matchOffAir, actorId);
  const updated = await Tournament.findByIdAndUpdate(tournamentId, { activeMatch: match._id }, { returnDocument: 'after' });
  await updateOverlayState(tournamentId, {}, actorId);
  return updated;
};

const onAir = (state, now = Date.now()) => {
  const visible = graphic => graphic && (!graphic.expiresAt || new Date(graphic.expiresAt).getTime() > now);
  const connected = state?.overlayLastSeenAt && now - new Date(state.overlayLastSeenAt).getTime() < 30000;
  return Boolean(connected && (state.scoreboardVisible || state.clockVisible || [state.mainGraphic, state.temporaryGraphic, state.lowerThird].some(visible)));
};

export const deleteMatch = async ({ matchId, actorId = null }) => {
  const match = await SportsMatch.findById(matchId).select('tournament').lean();
  if (!match) throw Object.assign(new Error('Partido no encontrado.'), { status: 404 });
  const tournament = await Tournament.findById(match.tournament).select('activeMatch').lean();
  if (String(tournament?.activeMatch) === String(match._id)) {
    if (onAir(await OverlayState.findOne({ tournament: match.tournament }).lean())) throw Object.assign(new Error('Este partido se está viendo en OBS. Activa otro partido o apaga la salida antes de eliminarlo.'), { status: 409 });
    await updateOverlayState(match.tournament, matchOffAir, actorId);
    await Tournament.updateOne({ _id: match.tournament, activeMatch: match._id }, { $set: { activeMatch: null } });
    await updateOverlayState(match.tournament, {}, actorId);
  }
  // The match goes first: a failure in between leaves unused history, never a match without its history.
  await SportsMatch.deleteOne({ _id: match._id });
  await SportsEvent.deleteMany({ match: match._id });
};
