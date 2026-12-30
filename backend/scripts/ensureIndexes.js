import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { mongoOptions } from '../services/database.js';

dotenv.config();
const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!uri) throw new Error('Configura MONGODB_URI antes de crear los índices.');
const names = ['MediaAsset', 'MediaPreset', 'ObsAudio', 'ObsBridge', 'ObsOutput', 'OverlayState', 'Sponsor', 'SportsAdmin', 'SportsEvent', 'SportsMatch', 'SportsPlayer', 'SportsTeam', 'Tournament'];
const models = await Promise.all(names.map(async name => (await import(`../models/${name}.js`)).default));
await mongoose.connect(uri, { ...mongoOptions, autoIndex: false, autoCreate: false });
try {
  // Only creates what is missing: it never drops an index or touches documents.
  for (const model of models) { await model.createIndexes(); console.log(`Índices listos: ${model.modelName}`); }
} finally { await mongoose.disconnect(); }
