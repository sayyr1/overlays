import Sponsor from '../models/Sponsor.js';
import OverlayState from '../models/OverlayState.js';
import { updateOverlayState } from './overlayStateService.js';

const failure = (message, status) => Object.assign(new Error(message), { status });
const has = (sequence, id) => Boolean(sequence?.items?.some(item => item.sponsorId === id));
const running = (ads, now) => Boolean(ads && new Date(ads.startedAt).getTime() + ads.duration * 1000 > now);

// The deck keeps its own copy of every piece: without this a deleted brand would keep rotating.
export const deckWithout = (deck = {}, id) => {
  const clean = sequence => {
    if (!has(sequence, id)) return sequence ?? null;
    const items = sequence.items.filter(item => item.sponsorId !== id);
    return items.length ? { ...sequence, items, duration: items.reduce((sum, item) => sum + item.duration, 0) } : null;
  };
  const logos = clean(deck.logos), ads = clean(deck.ads);
  return logos || ads ? { logos, ads } : {};
};

const showing = (state, sponsor, id, now) => {
  if (!state.overlayLastSeenAt || now - new Date(state.overlayLastSeenAt).getTime() >= 30000) return false;
  if (has(state.sponsorDeck?.logos, id) || (running(state.sponsorDeck?.ads, now) && has(state.sponsorDeck.ads, id))) return true;
  const event = String(state.tournament), own = sponsor.assignments?.find(item => String(item.tournament) === event);
  return Boolean(state.sponsorBugVisible && sponsor.active !== false && (own ? own.confirmed && own.active : String(sponsor.tournament) === event));
};

export const deleteSponsor = async ({ sponsorId, actorId = null, now = Date.now() }) => {
  const id = String(sponsorId);
  const sponsor = await Sponsor.findById(id).lean();
  if (!sponsor) throw failure('Auspiciante no encontrado.', 404);
  const events = [sponsor.tournament, ...(sponsor.assignments || []).map(item => item.tournament)].filter(Boolean);
  const states = await OverlayState.find({ $or: [{ tournament: { $in: events } }, { 'sponsorDeck.logos.items.sponsorId': id }, { 'sponsorDeck.ads.items.sponsorId': id }] }).select('tournament sponsorDeck sponsorBugVisible overlayLastSeenAt').lean();
  if (states.some(state => showing(state, sponsor, id, now))) throw failure(`${sponsor.name} está en la publicidad que se ve en OBS. Detén la publicidad antes de eliminarlo.`, 409);
  await Sponsor.deleteOne({ _id: sponsor._id });
  for (const state of states) {
    const listed = has(state.sponsorDeck?.logos, id) || has(state.sponsorDeck?.ads, id);
    await updateOverlayState(state.tournament, listed ? { sponsorDeck: deckWithout(state.sponsorDeck, id) } : {}, actorId);
  }
};
