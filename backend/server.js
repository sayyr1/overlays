import fs from 'fs';
import dotenv from 'dotenv';
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import sportsRoutes from './routes/sports.js';
import { createOriginPolicy } from './services/originPolicy.js';
import { obsAudio } from './services/obsAudioService.js';
import { connectDatabase } from './services/database.js';

dotenv.config();
const app = express();
const isVercelRuntime = Boolean(process.env.VERCEL);
app.set('trust proxy', 1);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDirectExecution = process.argv[1] ? path.resolve(process.argv[1]) === __filename : false;
const isOriginAllowed = createOriginPolicy();
app.use(cors((req, callback) => { const allowed = isOriginAllowed(req.headers.origin, req.headers); callback(allowed ? null : new Error('Origen no permitido por CORS'), { origin: allowed, credentials: true }); }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'SAMEORIGIN'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); next(); });

let initializationPromise;
const initializeServer = async () => {
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
    if (!mongoUri) throw new Error('MONGODB_URI no está configurada');
    if (mongoose.connection.readyState === 0) await connectDatabase(mongoUri);
    else if (mongoose.connection.readyState === 2) await mongoose.connection.asPromise();
    if (!isVercelRuntime) await obsAudio.load();
    return mongoose.connection;
  })().catch(error => { initializationPromise = null; throw error; });
  return initializationPromise;
};
app.use(async (req, res, next) => { try { await initializeServer(); next(); } catch (error) { console.error('Error inicializando servidor:', error.message); res.status(500).json({ message: 'No se pudo inicializar el backend.' }); } });
app.use((req, res, next) => {
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (!mutating || !req.cookies?.sports_session || req.headers.authorization?.startsWith('Bearer ') || isOriginAllowed(req.headers.origin, req.headers)) return next();
  return res.status(403).json({ message: 'Solicitud bloqueada por validación de origen.' });
});
app.get('/health', (req, res) => res.json({ ok: true, service: 'imbabura-en-vivo-api', runtime: isVercelRuntime ? 'vercel' : 'node', mongoReadyState: mongoose.connection.readyState }));
app.use('/api/sports', sportsRoutes);

const buildPath = path.join(__dirname, '..', 'frontend', 'build');
if (!isVercelRuntime && fs.existsSync(buildPath)) { app.use(express.static(buildPath)); app.get('/{*path}', (req, res) => res.sendFile(path.join(buildPath, 'index.html'))); }
app.use((error, req, res, next) => { console.error('Error de aplicación:', error.message); res.status(500).json({ message: 'Error interno del servidor.' }); });
if (!isVercelRuntime && isDirectExecution) initializeServer().then(() => app.listen(Number(process.env.PORT || 5000), () => console.log(`Backend escuchando en puerto ${process.env.PORT || 5000}`))).catch(error => { console.error('Error conectando a MongoDB:', error.message); process.exitCode = 1; });
export default app;
