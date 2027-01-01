import crypto from 'crypto';
import { invalidMedia } from './mediaLayers.js';
import { findMedia } from './builtinMedia.js';
import { ensureVideoDuration } from './mediaMetadata.js';

// What the strip shows next to the logo. Empty fields stay out of the stored sequence.
const details = sponsor => Object.fromEntries(['category', 'description', 'location', 'phone', 'url', 'accentColor'].filter(field => sponsor[field]).map(field => [field, sponsor[field]]));
// An animation drawn for the whole screen covers it; any other shape goes inside the strip.
const fillsScreen = ({ width, height }) => !width || !height || Math.abs(width / height - 16 / 9) < 0.1;

export async function sponsorPiece(sponsor, kind) {
  const clip = kind !== 'logo';
  const logoAsset = sponsor.mediaLogo ? await findMedia(sponsor.mediaLogo) : null;
  let asset = clip ? await findMedia(kind === 'motion' ? sponsor.mediaMotion : sponsor.mediaVideo) : logoAsset || (sponsor.logo?.secureUrl ? { kind: 'image', secureUrl: sponsor.logo.secureUrl } : null);
  if (!asset || asset.kind !== (clip ? 'video' : 'image')) return null;
  if (clip) asset = await ensureVideoDuration(asset);
  if (clip && !(Number(asset.duration) > 0)) return null;
  return { id: crypto.randomUUID(), sponsorId: String(sponsor._id), name: sponsor.name, kind, secureUrl: asset.secureUrl, duration: clip ? Number(asset.duration) : Math.max(3, Number(sponsor.durationSeconds) || 10), muted: kind !== 'video' || sponsor.videoMuted === true, backgroundColor: sponsor.backgroundColor, textColor: sponsor.textColor, headline: sponsor.headline, ...(clip ? {} : details(sponsor)), ...(kind === 'motion' ? { full: fillsScreen(asset) } : {}) };
}

export function sponsorDeckChanges(previous = {}, input, items, now = new Date()) {
  if (!['logos', 'ads', 'manual_logo', 'manual_motion', 'manual_video', 'stop'].includes(input.action)) throw invalidMedia('Acción de publicidad no válida.');
  if (input.action === 'stop') return { sponsorDeck: {}, sponsorBugVisible: false, 'mediaLayers.15.visible': false };
  if (!items.length) throw invalidMedia('No hay piezas disponibles de auspiciantes confirmados y activos. Los videos y las animaciones necesitan una duración válida.');
  const stamp = now.getTime();
  const oldAds = previous.ads;
  const paused = oldAds ? Math.min(oldAds.duration, Math.max(0, (stamp - new Date(oldAds.startedAt).getTime()) / 1000)) : 0;
  const logos = previous.logos ? { ...previous.logos, startedAt: new Date(new Date(previous.logos.startedAt).getTime() + paused * 1000).toISOString() } : null;
  const sequence = { id: crypto.randomUUID(), startedAt: now.toISOString(), items, duration: items.reduce((sum, item) => sum + item.duration, 0) };
  const deck = input.action === 'logos' ? { logos: sequence, ads: null } : { logos, ads: sequence };
  return { sponsorDeck: deck, sponsorBugVisible: false, 'mediaLayers.15.visible': false };
}
