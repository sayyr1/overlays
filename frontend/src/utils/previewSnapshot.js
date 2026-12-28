import { mediaTiming } from '../components/overlay/MediaComposition';

// Mirrors what the server puts on air for each action; see matchControlService.js and broadcastConfig.js.
export const fullscreenTypes = ['descanso', 'resultado_final', 'estadisticas', 'tabla_vivo'];
const broadcastMain = ['opening', 'break', 'ending', 'countdown'];
export const sceneLayer = type => broadcastMain.includes(type) ? 'main' : type === 'announcement' ? 'temporary' : 'lower';
const field = { main: 'main', lower: 'lowerThird', lowerThird: 'lowerThird' };
const presetScreens = { inicio: 'presentacion', descanso: 'descanso', final: 'resultado_final' };

export const mediaOnAir = (layer, now = Date.now()) => {
  if (!layer?.visible || !layer.config) return false;
  const timing = mediaTiming(layer, now);
  return !timing.expired && !(layer.playing !== false && timing.ended && layer.config.endBehavior === 'hide');
};
// Slot 15 belongs to advertising.
export const freeMediaSlot = (layers = {}, now = Date.now()) => {
  const slot = Array.from({ length: 15 }, (_, index) => String(index)).find(key => !mediaOnAir(layers[key], now));
  return slot === undefined ? null : slot;
};

// The output as it would look after emitting the cue. Ads are left out so the graphic can be checked.
export function previewSnapshot(snapshot, cue) {
  if (!snapshot || !cue) return null;
  const next = { ...snapshot, sponsorDeck: {}, graphics: { ...snapshot.graphics } };
  const graphic = { id: `preview-${cue.id}`, type: cue.type, data: cue.data || {}, activatedAt: cue.preparedAt, expiresAt: null };
  if (cue.media) {
    const slot = freeMediaSlot(snapshot.mediaLayers) ?? '14';
    next.mediaLayers = { ...snapshot.mediaLayers, [slot]: { ...cue.media, slot, id: graphic.id, visible: true, playing: true, activatedAt: cue.preparedAt, expiresAt: null, config: { ...cue.media.config, loop: true } } };
    return next;
  }
  if (cue.scene) {
    const layer = sceneLayer(cue.scene.type);
    if (layer === 'main') Object.assign(next.graphics, { lowerThird: null, temporary: null });
    Object.assign(next.graphics, { scoreboardVisible: false, clockVisible: false });
    next.graphics[field[layer] || 'temporary'] = { ...graphic, type: `broadcast_${cue.scene.type}`, data: { sceneId: cue.scene.id, title: cue.scene.title, subtitle: cue.scene.subtitle, seconds: cue.scene.seconds } };
    return next;
  }
  if (cue.preset) {
    const screen = presetScreens[cue.preset];
    Object.assign(next.graphics, { main: null, temporary: null }, screen
      ? { main: { ...graphic, type: screen, data: {} }, lowerThird: null, scoreboardVisible: false, clockVisible: false }
      : { scoreboardVisible: true, clockVisible: true });
    return next;
  }
  if (cue.type === 'scoreboard') { next.graphics.scoreboardVisible = true; return next; }
  if (cue.type === 'sponsors') { next.graphics.sponsorBugVisible = true; return next; }
  next.graphics[field[cue.layer] || 'temporary'] = graphic;
  if (fullscreenTypes.includes(cue.type)) Object.assign(next.graphics, { scoreboardVisible: false, temporary: null });
  if (cue.type === 'gol' && cue.data?.team && next.match) {
    const side = ['home', 'away'].find(key => String(next.match[`${key}Team`]?.id || next.match[`${key}Team`]?._id) === String(cue.data.team));
    if (side) next.match = { ...next.match, score: { ...next.match.score, [side]: (Number(next.match.score?.[side]) || 0) + 1 } };
  }
  return next;
}

export function cueWarning(cue, { adActive } = {}) {
  if (!cue) return '';
  const screen = cue.preset ? presetScreens[cue.preset] : cue.scene ? sceneLayer(cue.scene.type) === 'main' && 'scene' : cue.layer === 'main';
  if (adActive && !screen && !cue.media && !cue.preset && cue.type !== 'scoreboard') return 'La publicidad lo tapa';
  // What else changes in the match, said next to the button that commits it.
  if (cue.preset === 'final') return 'Quita el marcador y detiene el reloj';
  if (cue.preset === 'segundo_tiempo') return 'Cambia el período a segundo tiempo';
  if (fullscreenTypes.includes(cue.type) || presetScreens[cue.preset]) return 'Quita el marcador';
  return '';
}
