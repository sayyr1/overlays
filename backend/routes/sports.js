import express from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import cloudinary from '../utils/cloudinary.js';
import SportsAdmin from '../models/SportsAdmin.js';
import Tournament from '../models/Tournament.js';
import SportsTeam from '../models/SportsTeam.js';
import teamsRouter from './teams.js';
import { teamFilter } from '../services/teamLibrary.js';
import { checkMatchSheet, freeSlug } from '../services/matchSheet.js';
import SportsPlayer from '../models/SportsPlayer.js';
import SportsMatch from '../models/SportsMatch.js';
import SportsEvent from '../models/SportsEvent.js';
import OverlayState from '../models/OverlayState.js';
import Sponsor from '../models/Sponsor.js';
import { tournamentSponsors } from '../services/sponsorAssignments.js';
import { deleteSponsor } from '../services/sponsorRemoval.js';
import mediaRouter from './media.js';
import obsAudioRouter from './obsAudio.js';
import obsBridgeRouter from './obsBridge.js';
import obsReplayRouter from './obsReplay.js';
import obsSceneRouter from './obsScene.js';
import obsOutputRouter from './obsOutput.js';
import { getOutput } from '../services/obsOutput.js';
import { requireSportsAdmin, createSportsSession, sportsCookieOptions } from '../middleware/sportsAuth.js';
import { authenticateOverlayChannel, invalidateOverlay, overlayChannel } from '../services/sportsRealtime.js';
import { findTournamentByOverlayToken, findTournamentByRemoteToken, getOverlaySnapshot, hashOverlayToken, issueOverlayToken, recordOverlayHeartbeat, updateOverlayState } from '../services/overlayStateService.js';
import { runMatchControl, undoLastAction } from '../services/matchControlService.js';
import { activateMatch, deleteMatch } from '../services/activeMatch.js';
import { broadcastChanges, defaultBroadcastScenes } from '../services/broadcastConfig.js';
import { databaseDiagnostics } from '../services/database.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, files: 1 }, { });
const validImageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const loginAttempts = new Map();
const safeId = value => /^[a-f\d]{24}$/i.test(String(value || ''));
const slugify = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const pick = (body, fields) => Object.fromEntries(fields.filter(key => body[key] !== undefined).map(key => [key, body[key]]));
const invalidId = (res, id) => !safeId(id) && res.status(400).json({ message: 'Identificador no válido.' });
const requireText = (value, label) => { if (!String(value || '').trim()) throw new Error(`${label} es obligatorio.`); };
const cookie = (res, token) => res.cookie('sports_session', token, sportsCookieOptions);
const adminView = admin => ({ id: admin._id, name: admin.name, email: admin.email });
const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const remoteActions = new Set(['goal_home', 'goal_away', 'penalty_home', 'penalty_away', 'penalty_correct', 'score_manual', 'score_adjust', 'clock_start', 'clock_pause', 'clock_add', 'period', 'added_time', 'stats', 'discipline', 'graphic', 'hide_graphic', 'clear_graphics', 'hide_all', 'scoreboard', 'layer', 'preset', 'yellow_card', 'red_card', 'var', 'injury', 'penalty_missed']);

router.post('/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const record = loginAttempts.get(email) || { count: 0, until: 0 };
  if (record.until > Date.now()) return res.status(429).json({ message: 'Demasiados intentos. Intenta nuevamente en unos minutos.' });
  const admin = await SportsAdmin.findOne({ email });
  if (!admin || !await bcrypt.compare(password, admin.passwordHash)) {
    record.count += 1; record.until = record.count >= 5 ? Date.now() + 15 * 60 * 1000 : 0; loginAttempts.set(email, record);
    return res.status(401).json({ message: 'Correo o contraseña incorrectos.' });
  }
  loginAttempts.delete(email); cookie(res, createSportsSession(admin)); return res.json({ admin: adminView(admin) });
}));
router.post('/auth/logout', (req, res) => { res.clearCookie('sports_session', { ...sportsCookieOptions, maxAge: undefined }); res.status(204).end(); });
router.get('/diagnostics/mongo', requireSportsAdmin, asyncRoute(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await databaseDiagnostics()); }));
router.get('/auth/me', requireSportsAdmin, (req, res) => res.json({ admin: adminView(req.sportsAdmin) }));

router.get('/tournaments', requireSportsAdmin, asyncRoute(async (req, res) => res.json(await Tournament.find().sort({ createdAt: -1 }).populate('activeMatch'))));
router.post('/tournaments', requireSportsAdmin, asyncRoute(async (req, res) => {
  const teamIds = req.body?.teamIds || [];
  if (!Array.isArray(teamIds) || teamIds.length > 100 || teamIds.some(id => !safeId(id))) return res.status(400).json({ message: 'Selecciona equipos válidos de la biblioteca.' });
  const uniqueTeams = [...new Set(teamIds)];
  if (await SportsTeam.countDocuments({ _id: { $in: uniqueTeams }, active: true }) !== uniqueTeams.length) return res.status(400).json({ message: 'Uno de los equipos no está disponible.' });
  requireText(req.body?.name, 'El nombre'); const base = slugify(req.body?.slug || req.body?.name); requireText(base, 'El slug');
  const slug = req.body?.slug ? base : await freeSlug(base, value => Tournament.exists({ slug: value }));
  if (req.body?.slug && await Tournament.exists({ slug })) return res.status(409).json({ message: 'Ya hay un evento con ese nombre de enlace. Usa otro o déjalo vacío.' });
  const token = issueOverlayToken();
  const mode = req.body?.mode || 'sports';
  const tournament = await Tournament.create({ ...pick(req.body || {}, ['name', 'season', 'startDate', 'endDate', 'logo', 'active', 'colors', 'branding']), mode, broadcast: req.body?.broadcast || { scenes: defaultBroadcastScenes(mode, req.body.name) }, slug, overlayTokenHash: hashOverlayToken(token), overlayTokenPrefix: token.slice(0, 8) });
  await OverlayState.create({ tournament: tournament._id, scoreboardVisible: mode === 'sports', clockVisible: mode === 'sports' });
  if (uniqueTeams.length) await SportsTeam.updateMany({ _id: { $in: uniqueTeams } }, { $addToSet: { tournaments: tournament._id } });
  const output = await getOutput();
  res.status(201).json({ tournament, overlayToken: token, overlayUrl: `/overlay/programa?token=${output.token}`, legacyOverlayUrl: `/overlay/torneo/${slug}?token=${token}` });
}));
router.get('/tournaments/:id', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const tournament = await Tournament.findById(req.params.id).populate('activeMatch'); if (!tournament) return res.status(404).json({ message: 'Torneo no encontrado.' }); res.json(tournament); }));
router.put('/tournaments/:id/broadcast', requireSportsAdmin, asyncRoute(async (req, res) => {
  if (invalidId(res, req.params.id)) return;
  const tournament = await Tournament.findById(req.params.id);
  if (!tournament) return res.status(404).json({ message: 'Transmisión no encontrada.' });
  if ((tournament.mode || 'sports') === 'sports') return res.status(400).json({ message: 'Esta configuración es para transmisiones generales.' });
  if (!Array.isArray(req.body?.scenes)) return res.status(400).json({ message: 'Envía una lista de gráficos.' });
  tournament.broadcast = { scenes: req.body.scenes };
  await tournament.save();
  const { snapshot } = await updateOverlayState(tournament._id, {}, req.sportsAdmin._id);
  res.json({ tournament, snapshot });
}));
router.post('/tournaments/:id/broadcast/control', requireSportsAdmin, asyncRoute(async (req, res) => {
  if (invalidId(res, req.params.id)) return;
  const tournament = await Tournament.findById(req.params.id);
  if (!tournament) return res.status(404).json({ message: 'Transmisión no encontrada.' });
  res.json(await updateOverlayState(tournament._id, broadcastChanges(tournament, req.body || {}), req.sportsAdmin._id));
}));
router.get('/tournaments/:id/overlay-state', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const snapshot = await getOverlaySnapshot(req.params.id); if (!snapshot) return res.status(404).json({ message: 'Torneo no encontrado.' }); res.json(snapshot); }));
router.put('/tournaments/:id', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const values = pick(req.body || {}, ['name', 'season', 'startDate', 'endDate', 'logo', 'active', 'colors', 'branding']); if (req.body?.slug) values.slug = slugify(req.body.slug); const tournament = await Tournament.findByIdAndUpdate(req.params.id, values, { new: true, runValidators: true }); if (!tournament) return res.status(404).json({ message: 'Torneo no encontrado.' }); await updateOverlayState(tournament._id, {}, req.sportsAdmin._id); if (tournament.active === false) await invalidateOverlay(tournament._id).catch(error => console.error('No se pudo avisar al overlay:', error.message)); res.json(tournament); }));
router.post('/tournaments/:id/overlay-token', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const token = issueOverlayToken(); const tournament = await Tournament.findByIdAndUpdate(req.params.id, { overlayTokenHash: hashOverlayToken(token), overlayTokenPrefix: token.slice(0, 8) }, { new: true }); if (!tournament) return res.status(404).json({ message: 'Torneo no encontrado.' }); res.json({ overlayToken: token, overlayUrl: `/overlay/torneo/${tournament.slug}?token=${token}` }); }));
router.post('/tournaments/:id/remote-token', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const token = issueOverlayToken(); const tournament = await Tournament.findByIdAndUpdate(req.params.id, { remoteTokenHash: hashOverlayToken(token), remoteTokenPrefix: token.slice(0, 8) }, { new: true }); if (!tournament) return res.status(404).json({ message: 'Torneo no encontrado.' }); res.json({ remoteToken: token, remoteUrl: `/control-remoto/${tournament.slug}?token=${token}` }); }));
router.post('/tournaments/:id/active-match', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id) || invalidId(res, req.body?.matchId)) return; res.json(await activateMatch({ tournamentId: req.params.id, matchId: req.body.matchId, actorId: req.sportsAdmin._id })); }));

const crud = (basePath, Model, fields, filter = () => ({}), onChanged, sort = { createdAt: -1 }) => {
  router.get(basePath, requireSportsAdmin, asyncRoute(async (req, res) => res.json(await Model.find(filter(req)).sort(sort))));
  router.post(basePath, requireSportsAdmin, asyncRoute(async (req, res) => { const data = pick(req.body || {}, fields); const item = await Model.create(data); if (onChanged) await onChanged(item, req); res.status(201).json(item); }));
  router.put(`${basePath}/:id`, requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const item = await Model.findByIdAndUpdate(req.params.id, pick(req.body || {}, fields), { new: true, runValidators: true }); if (!item) return res.status(404).json({ message: 'Registro no encontrado.' }); if (onChanged) await onChanged(item, req); res.json(item); }));
  router.delete(`${basePath}/:id`, requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; const item = await Model.findByIdAndDelete(req.params.id); if (!item) return res.status(404).json({ message: 'Registro no encontrado.' }); if (onChanged) await onChanged(item, req); res.status(204).end(); }));
};
router.use(teamsRouter);
router.get('/players/by-tournament/:tournamentId', requireSportsAdmin, asyncRoute(async (req, res) => {
  if (invalidId(res, req.params.tournamentId)) return;
  const teamIds = await SportsTeam.find(teamFilter(req.params.tournamentId)).distinct('_id');
  res.json(await SportsPlayer.find({ team: { $in: teamIds } }).sort({ fullName: 1 }));
}));
// A corrected name must reach a lineup that is already on air.
const playerChanged = async (player, req) => {
  if (req.method === 'POST') return;
  const matches = await SportsMatch.find({ $or: [{ 'lineups.home.player': player._id }, { 'lineups.away.player': player._id }] }).distinct('_id');
  for (const event of matches.length ? await Tournament.find({ activeMatch: { $in: matches } }).select('_id').lean() : []) await updateOverlayState(event._id, {}, req.sportsAdmin._id);
};
crud('/players', SportsPlayer, ['team', 'fullName', 'sportsName', 'number', 'position', 'photo', 'starter', 'captain', 'goalkeeper', 'active'], req => req.query.team ? { team: req.query.team } : {}, playerChanged);
const sponsorFields = ['name', 'headline', 'description', 'location', 'phone', 'url', 'category', 'backgroundColor', 'textColor', 'accentColor', 'active', 'logo', 'mediaLogo', 'mediaMotion', 'mediaVideo', 'videoMuted'];
router.get('/sponsors', requireSportsAdmin, asyncRoute(async (req, res) => {
 if (req.query.tournament && invalidId(res, req.query.tournament)) return;
 res.json(req.query.tournament ? await tournamentSponsors(req.query.tournament) : await Sponsor.find().sort({ name: 1 }).lean());
}));
const saveSponsor = async (req, res) => {
 if (req.params.id && invalidId(res, req.params.id)) return;
 if (req.body.tournament) return res.status(400).json({ message: 'Crea la marca en la biblioteca y asígnala desde la configuración del evento.' });
 const sponsor = req.params.id ? await Sponsor.findById(req.params.id) : new Sponsor();
 if (!sponsor) return res.status(404).json({ message: 'Auspiciante no encontrado.' });
 if (sponsor.tournament && !sponsor.assignments.some(a => String(a.tournament) === String(sponsor.tournament))) { sponsor.assignments.push({ tournament: sponsor.tournament, confirmed: true, active: sponsor.active, order: sponsor.order, durationSeconds: sponsor.durationSeconds }); sponsor.active = true; }
 Object.assign(sponsor, pick(req.body, sponsorFields));
 await sponsor.save();
 for (const id of new Set([sponsor.tournament, ...sponsor.assignments.map(a => a.tournament)].filter(Boolean).map(String))) if (await Tournament.exists({ _id: id })) await updateOverlayState(id, {}, req.sportsAdmin._id);
 res.status(req.params.id ? 200 : 201).json(sponsor);
};
router.post('/sponsors', requireSportsAdmin, asyncRoute(saveSponsor));
router.put('/sponsors/:id', requireSportsAdmin, asyncRoute(saveSponsor));
router.delete('/sponsors/:id', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; await deleteSponsor({ sponsorId: req.params.id, actorId: req.sportsAdmin._id }); res.status(204).end(); }));
// Event participation is managed separately from shared brand data.
const migrateSponsorAssignments = sponsor => {
 if (sponsor.tournament && !sponsor.assignments.some(a => String(a.tournament) === String(sponsor.tournament))) {
  sponsor.assignments.push({ tournament: sponsor.tournament, confirmed: true, active: sponsor.active, order: sponsor.order, durationSeconds: sponsor.durationSeconds });
  sponsor.active = true;
 }
};
router.post('/tournaments/:id/sponsors', requireSportsAdmin, asyncRoute(async (req, res) => {
 if (invalidId(res, req.params.id)) return;
 if (!await Tournament.exists({ _id: req.params.id })) return res.status(404).json({ message: 'Evento no encontrado.' });
 const ids = req.body?.sponsorIds;
 if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => !safeId(id))) return res.status(400).json({ message: 'Selecciona entre 1 y 100 auspiciantes válidos.' });
 const uniqueIds = [...new Set(ids)];
 const brands = await Sponsor.find({ _id: { $in: uniqueIds } });
 if (brands.length !== uniqueIds.length) return res.status(404).json({ message: 'Una de las marcas ya no está disponible.' });
 for (const brand of brands) {
  migrateSponsorAssignments(brand);
  if (!brand.assignments.some(a => String(a.tournament) === req.params.id)) brand.assignments.push({ tournament: req.params.id, confirmed: true, active: true });
  await brand.save();
 }
 await updateOverlayState(req.params.id, {}, req.sportsAdmin._id);
 res.json(await tournamentSponsors(req.params.id));
}));
router.put('/tournaments/:id/sponsors/:sponsorId', requireSportsAdmin, asyncRoute(async (req, res) => {
 if (invalidId(res, req.params.id) || invalidId(res, req.params.sponsorId)) return;
 if (!await Tournament.exists({ _id: req.params.id })) return res.status(404).json({ message: 'Evento no encontrado.' });
 const sponsor = await Sponsor.findById(req.params.sponsorId);
 if (!sponsor) return res.status(404).json({ message: 'Auspiciante no encontrado.' });
 migrateSponsorAssignments(sponsor);
 const assignment = sponsor.assignments.find(a => String(a.tournament) === req.params.id);
 if (!assignment) return res.status(404).json({ message: 'Esta marca no está asignada al evento.' });
 const values = pick(req.body || {}, ['confirmed', 'active', 'order', 'durationSeconds']);
 if (['confirmed', 'active'].some(key => values[key] !== undefined && typeof values[key] !== 'boolean') || ['order', 'durationSeconds'].some(key => values[key] !== undefined && (!Number.isInteger(values[key]) || values[key] < (key === 'order' ? 0 : 3) || (key === 'durationSeconds' && values[key] > 120)))) return res.status(400).json({ message: 'Revisa la confirmación, el orden y la duración (3 a 120 segundos).' });
 Object.assign(assignment, values);
 await sponsor.save();
 await updateOverlayState(req.params.id, {}, req.sportsAdmin._id);
 res.json(assignment);
}));
router.delete('/sponsors/:id/assignments/:tournament', requireSportsAdmin, asyncRoute(async (req, res) => {
 if (invalidId(res, req.params.id) || invalidId(res, req.params.tournament)) return;
 await Sponsor.updateOne({ _id: req.params.id }, { $pull: { assignments: { tournament: req.params.tournament } } });
 await Sponsor.updateOne({ _id: req.params.id, tournament: req.params.tournament }, { $unset: { tournament: 1 } });
 await updateOverlayState(req.params.tournament, {}, req.sportsAdmin._id);
 res.status(204).end();
}));
router.delete('/tournaments/:id', requireSportsAdmin, asyncRoute(async (req, res) => {
 if (invalidId(res, req.params.id)) return;
 const tournament = await Tournament.findById(req.params.id);
 if (!tournament) return res.status(404).json({ message: 'Transmisión no encontrada.' });
 if (typeof req.body?.confirmation !== 'string' || req.body.confirmation.trim() !== tournament.name) return res.status(400).json({ message: 'Escribe el nombre del evento para confirmar.' });
 // A stale match or unavailable overlay must not prevent deletion of the event.
 await updateOverlayState(tournament._id, { mainGraphic: null, temporaryGraphic: null, lowerThird: null, scoreboardVisible: false, channelBugVisible: false, clockVisible: false, sponsorBugVisible: false }, req.sportsAdmin._id).catch(error => console.warn('No se pudo limpiar la salida antes de eliminar el evento:', error.message));
 await SportsEvent.deleteMany({ tournament: tournament._id });
 await SportsMatch.deleteMany({ tournament: tournament._id });
 await SportsTeam.updateMany({ tournament: tournament._id }, { $unset: { tournament: 1 } });
 await SportsTeam.updateMany({ tournaments: tournament._id }, { $pull: { tournaments: tournament._id } });
 await Sponsor.updateMany({ tournament: tournament._id }, { $unset: { tournament: 1 } });
 await Sponsor.updateMany({ 'assignments.tournament': tournament._id }, { $pull: { assignments: { tournament: tournament._id } } });
 await OverlayState.deleteMany({ tournament: tournament._id });
 await tournament.deleteOne();
 res.status(204).end();
}));

router.get('/matches', requireSportsAdmin, asyncRoute(async (req, res) => res.json(await SportsMatch.find(req.query.tournament ? { tournament: req.query.tournament } : {}).populate('homeTeam awayTeam').sort({ scheduledAt: 1 }))));
router.put('/matches/:id', requireSportsAdmin, async (req, res, next) => {
  try {
    if (!req.body?.homeTeam && !req.body?.awayTeam) return next();
    if (invalidId(res, req.params.id)) return;
    const existing = await SportsMatch.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Partido no encontrado.' });
    const home = req.body.homeTeam ?? existing.homeTeam, away = req.body.awayTeam ?? existing.awayTeam;
    if (!safeId(home) || !safeId(away) || String(home) === String(away) || await SportsTeam.countDocuments({ ...teamFilter(existing.tournament), _id: { $in: [home, away] } }) !== 2) return res.status(400).json({ message: 'Elige dos equipos diferentes asignados a este evento.' });
    next();
  } catch (error) { next(error); }
});
router.post('/matches', requireSportsAdmin, asyncRoute(async (req, res) => { checkMatchSheet(req.body); if (String(req.body?.homeTeam) === String(req.body?.awayTeam)) return res.status(400).json({ message: 'El equipo local y visitante deben ser diferentes.' }); if (!safeId(req.body?.tournament) || !safeId(req.body?.homeTeam) || !safeId(req.body?.awayTeam) || await SportsTeam.countDocuments({ ...teamFilter(req.body.tournament), _id: { $in: [req.body.homeTeam, req.body.awayTeam] } }) !== 2) return res.status(400).json({ message: 'Asigna ambos equipos al evento antes de crear el partido.' }); const match = await SportsMatch.create(pick(req.body || {}, ['tournament', 'homeTeam', 'awayTeam', 'scheduledAt', 'stadium', 'round', 'status', 'lineups'])); res.status(201).json(match); }));
router.put('/matches/:id', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; checkMatchSheet(req.body); if (req.body?.homeTeam && String(req.body.homeTeam) === String(req.body.awayTeam)) return res.status(400).json({ message: 'El equipo local y visitante deben ser diferentes.' }); const match = await SportsMatch.findByIdAndUpdate(req.params.id, pick(req.body || {}, ['homeTeam', 'awayTeam', 'scheduledAt', 'stadium', 'round', 'status', 'lineups', 'score', 'stats', 'officials', 'broadcastTeam']), { new: true, runValidators: true }); if (!match) return res.status(404).json({ message: 'Partido no encontrado.' }); await updateOverlayState(match.tournament, {}, req.sportsAdmin._id); res.json(match); }));
router.delete('/matches/:id', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; await deleteMatch({ matchId: req.params.id, actorId: req.sportsAdmin._id }); res.status(204).end(); }));
router.get('/matches/:id/events', requireSportsAdmin, asyncRoute(async (req, res) => { if (invalidId(res, req.params.id)) return; res.json(await SportsEvent.find({ match: req.params.id }).sort({ createdAt: -1 }).populate('team player playerIn playerOut')); }));

router.post('/matches/:id/control', requireSportsAdmin, asyncRoute(async (req, res) => {
  if (invalidId(res, req.params.id)) return;
  res.json(await runMatchControl({ matchId: req.params.id, input: req.body || {}, actorId: req.sportsAdmin._id }));
}));
router.post('/matches/:id/undo', requireSportsAdmin, asyncRoute(async (req, res) => {
  if (invalidId(res, req.params.id)) return;
  res.json(await undoLastAction({ matchId: req.params.id, actorId: req.sportsAdmin._id }));
}));

router.post('/upload', requireSportsAdmin, upload.single('file'), asyncRoute(async (req, res) => { if (!req.file || !validImageTypes.has(req.file.mimetype)) return res.status(400).json({ message: 'Selecciona una imagen PNG, JPG, WebP o SVG válido de hasta 5 MB.' }); if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_SECRET) return res.status(503).json({ message: 'Cloudinary no está configurado.' }); const result = await new Promise((resolve, reject) => cloudinary.uploader.upload_stream({ folder: `imbabura-en-vivo/${slugify(req.body?.folder || 'recursos')}`, resource_type: 'image', allowed_formats: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }, (error, value) => error ? reject(error) : resolve(value)).end(req.file.buffer)); res.status(201).json({ publicId: result.public_id, secureUrl: result.secure_url, width: result.width, height: result.height, format: result.format }); }));

router.get('/remote/tournaments/:slug', asyncRoute(async (req, res) => { const tournament = await findTournamentByRemoteToken(req.params.slug, req.query.token); if (!tournament) return res.status(403).json({ message: 'El enlace de control no es válido.' }); res.json(await getOverlaySnapshot(tournament._id)); }));
router.post('/remote/tournaments/:slug/control', asyncRoute(async (req, res) => {
  const tournament = await findTournamentByRemoteToken(req.params.slug, req.query.token || req.body?.token);
  if (!tournament) return res.status(403).json({ message: 'El enlace de control no es válido.' });
  if (tournament.mode && tournament.mode !== 'sports') return res.json(await updateOverlayState(tournament._id, broadcastChanges(tournament, req.body || {}), null));
  if (!tournament.activeMatch) return res.status(409).json({ message: 'No hay un partido activo para controlar.' });
  if (!remoteActions.has(String(req.body?.action || ''))) return res.status(400).json({ message: 'Esta acción no está disponible en el control remoto.' });
  res.json(await runMatchControl({ matchId: tournament.activeMatch, input: req.body || {} }));
}));

router.get('/overlay/tournaments/:slug', asyncRoute(async (req, res) => { const tournament = await findTournamentByOverlayToken(req.params.slug, req.query.token); if (!tournament) return res.status(403).json({ message: 'El enlace del overlay no es válido.' }); res.json(await getOverlaySnapshot(tournament._id)); }));
router.post('/overlay/tournaments/:slug/heartbeat', asyncRoute(async (req, res) => { const tournament = await findTournamentByOverlayToken(req.params.slug, req.query.token || req.body?.token); if (!tournament) return res.status(403).json({ message: 'El enlace del overlay no es válido.' }); await recordOverlayHeartbeat(tournament._id); res.status(204).end(); }));
router.post('/overlay/auth', asyncRoute(async (req, res) => { const slug = req.body?.slug || req.query?.slug; const token = req.body?.token || req.query?.token; const tournament = await findTournamentByOverlayToken(slug, token); const expected = tournament && overlayChannel(tournament._id); if (!tournament || req.body?.channel_name !== expected || !req.body?.socket_id) return res.status(403).json({ message: 'No autorizado.' }); res.json(authenticateOverlayChannel(req.body.socket_id, req.body.channel_name)); }));

router.use(obsOutputRouter);
router.use(obsBridgeRouter);
router.use(obsReplayRouter);
router.use(obsSceneRouter);
router.use(obsAudioRouter);
router.use(mediaRouter);
router.use((req, res) => res.status(404).json({ message: `Ruta no disponible: ${req.method} ${req.path}. Comprueba la versión del backend.` }));

router.use((error, req, res, next) => { if (error?.status) return res.status(error.status).json({ message: error.message }); if (error?.code === 11000) return res.status(409).json({ message: 'Ya existe un registro con ese dato.' }); if (error?.name === 'ValidationError') return res.status(400).json({ message: Object.values(error.errors)[0]?.message || 'Datos no válidos.' }); if (error?.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'La imagen excede el límite de 5 MB.' }); console.error('Error en API deportiva:', error.message); return res.status(500).json({ message: error.message || 'Error interno del servidor.' }); });

export default router;
