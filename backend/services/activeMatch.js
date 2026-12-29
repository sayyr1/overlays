import SportsMatch from '../models/SportsMatch.js';
import Tournament from '../models/Tournament.js';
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
