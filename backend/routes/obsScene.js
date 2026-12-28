import express from 'express';
import crypto from 'node:crypto';
import { requireSportsAdmin } from '../middleware/sportsAuth.js';
import ObsBridge from '../models/ObsBridge.js';
import { getBridge, bridgeFresh, remoteAudioView } from '../services/remoteObsAudio.js';

const router = express.Router();
router.post('/obs/scene', requireSportsAdmin, async (req, res, next) => {
  try {
    const { sceneName } = req.body || {};
    const bridge = await getBridge();
    if (!bridgeFresh(bridge) || !bridge.status?.connected || !bridge.status.scenes) return res.status(503).json({ message: 'OBS no está conectado. No se cambió la escena.' });
    if (typeof sceneName !== 'string' || !bridge.status.scenes.list.includes(sceneName)) return res.status(400).json({ message: 'Esa escena ya no está en OBS.' });
    if (remoteAudioView(bridge).scenes.pending) return res.status(409).json({ message: 'Espera a que termine el cambio de escena anterior.' });
    // Short expiry: a late scene change would surprise the audience.
    const command = { id: crypto.randomUUID(), kind: 'scene', sceneName, expiresAt: new Date(Date.now() + 8000) };
    const updated = await ObsBridge.findOneAndUpdate({ key: 'home' }, { $push: { commands: { $each: [command], $slice: -30 } } }, { returnDocument: 'after' }).select('+tokenHash').lean();
    res.json(remoteAudioView(updated));
  } catch (error) { next(error); }
});
export default router;
