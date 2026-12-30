import crypto from 'crypto';
import Tournament from '../models/Tournament.js';
import SportsMatch from '../models/SportsMatch.js';
import OverlayState from '../models/OverlayState.js';
import { tournamentSponsors } from './sponsorAssignments.js';
import { publishOverlayState } from './sportsRealtime.js';
import { obsAudio } from './obsAudioService.js';

export const hashOverlayToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');
export const issueOverlayToken = () => crypto.randomBytes(32).toString('base64url');

export const findTournamentByOverlayToken = async (slug, token) => {
  if (!token || token.length < 32) return null;
  return Tournament.findOne({ slug: String(slug).toLowerCase(), overlayTokenHash: hashOverlayToken(token), active: true }).select('+overlayTokenHash');
};
export const findTournamentByRemoteToken = async (slug, token) => {
  if (!token || token.length < 32) return null;
  return Tournament.findOne({ slug: String(slug).toLowerCase(), remoteTokenHash: hashOverlayToken(token), active: true }).select('+remoteTokenHash');
};

const serializeTeam = team => team && ({ id: team._id, name: team.name, shortName: team.shortName, code: team.code, crest: team.crest, primaryColor: team.primaryColor, secondaryColor: team.secondaryColor });
const loadContent = async tournamentId => {
  const tournament = await Tournament.findById(tournamentId);
  if (!tournament) return null;
  const sponsors = await tournamentSponsors(tournament._id, true);
  let match = null;
  if (tournament.activeMatch) match = await SportsMatch.findById(tournament.activeMatch).populate(['homeTeam', 'awayTeam', 'lineups.home.player', 'lineups.away.player']).lean();
  return { tournament, sponsors, match };
};
// Event, match and sponsors only change together with the revision, which is
// always read from MongoDB. Losing this memory costs one extra read, never data.
const contents = new Map();
const CONTENT_MS = 15000;
const contentFor = async (tournamentId, revision) => {
  const key = String(tournamentId), cached = contents.get(key);
  if (cached && cached.revision === revision && Date.now() - cached.loadedAt < CONTENT_MS) return cached.content;
  const entry = { revision, loadedAt: Date.now(), content: loadContent(tournamentId) };
  contents.delete(key); contents.set(key, entry);
  if (contents.size > 20) contents.delete(contents.keys().next().value);
  const forget = () => { if (contents.get(key) === entry) contents.delete(key); };
  try { const content = await entry.content; if (!content) forget(); return content; }
  catch (error) { forget(); throw error; }
};
export const clearOverlayContent = () => contents.clear();

export const getOverlaySnapshot = async (tournamentId, { onlyActive = false, state = null } = {}) => {
  // The revision is read before the content, so newer content is never filed under it and then missed.
  state ||= await OverlayState.findOne({ tournament: tournamentId });
  if (!state) {
    if (!await Tournament.exists({ _id: tournamentId })) return null;
    state = await OverlayState.findOneAndUpdate({ tournament: tournamentId }, { $setOnInsert: { tournament: tournamentId } }, { upsert: true, returnDocument: 'after' });
  }
  const content = await contentFor(tournamentId, state.revision);
  if (!content || (onlyActive && content.tournament.active === false)) return null;
  const { tournament, sponsors, match } = content;
  const activeGraphic = graphic => graphic?.expiresAt && new Date(graphic.expiresAt).getTime() <= Date.now() ? null : graphic;
  return {
    tournamentId: String(tournament._id), revision: state.revision, generatedAt: new Date().toISOString(),
    mode: tournament.mode || 'sports', broadcast: tournament.broadcast,
    overlayLastSeenAt: state.overlayLastSeenAt,
    tournament: { id: tournament._id, name: tournament.name, season: tournament.season, logo: tournament.logo, colors: tournament.colors, branding: tournament.branding, slug: tournament.slug },
    match: match && { id: match._id, status: match.status, stadium: match.stadium, round: match.round, scheduledAt: match.scheduledAt, score: match.score, discipline: match.discipline, stats: match.stats, lineups: match.lineups, officials: match.officials, broadcastTeam: match.broadcastTeam, clock: match.clock, homeTeam: serializeTeam(match.homeTeam), awayTeam: serializeTeam(match.awayTeam) },
    sponsors: sponsors.map(sponsor => ({ id: String(sponsor._id), name: sponsor.name, headline: sponsor.headline, description: sponsor.description, location: sponsor.location, phone: sponsor.phone, url: sponsor.url, category: sponsor.category, backgroundColor: sponsor.backgroundColor, textColor: sponsor.textColor, accentColor: sponsor.accentColor, durationSeconds: sponsor.durationSeconds, logo: sponsor.logo })),
    mediaLayers: state.mediaLayers || {},
    sponsorDeck: state.sponsorDeck || {},
    graphics: { scoreboardVisible: state.scoreboardVisible, clockVisible: state.clockVisible, channelBugVisible: state.channelBugVisible, sponsorBugVisible: state.sponsorBugVisible, screenMusic: state.screenMusic, main: activeGraphic(state.mainGraphic), temporary: activeGraphic(state.temporaryGraphic), lowerThird: activeGraphic(state.lowerThird) }
  };
};

export const updateOverlayState = async (tournamentId, changes, actorId) => {
  if (changes.mainGraphic === null && changes.temporaryGraphic === null && changes.lowerThird === null && changes.scoreboardVisible === false && changes.channelBugVisible === false) {
    changes = { ...changes, sponsorDeck: {}, ...Object.fromEntries(Array.from({ length: 16 }, (_, slot) => [`mediaLayers.${slot}.visible`, false])) };
  }
  const state = await OverlayState.findOneAndUpdate(
    { tournament: tournamentId }, { $set: { ...changes, updatedBy: actorId }, $inc: { revision: 1 }, $setOnInsert: { tournament: tournamentId } }, { upsert: true, returnDocument: 'after' }
  );
  const snapshot = await getOverlaySnapshot(tournamentId, { state });
  await obsAudio.notify(state).catch(() => {});
  await publishOverlayState(snapshot).catch(error => console.error('No se pudo publicar estado de overlay:', error.message));
  return { state, snapshot };
};

export const recordOverlayHeartbeat = tournamentId => OverlayState.findOneAndUpdate(
  { tournament: tournamentId },
  { $set: { overlayLastSeenAt: new Date() }, $setOnInsert: { tournament: tournamentId } },
  { upsert: true, new: true }
);
