import SportsMatch from '../models/SportsMatch.js';

const get = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
const same = (a, b) => (a instanceof Date || b instanceof Date ? new Date(a ?? 0).getTime() === new Date(b ?? 0).getTime() : a === b);
export const controlError = (message, status = 400) => Object.assign(new Error(message), { status });

// Applies a change only if the values it was calculated from are still current.
// When another device got there first, it reads the match again and recalculates.
export const mutateMatch = async (matchId, calculate) => {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    // Raw values: older documents may lack fields that Mongoose fills with defaults.
    const raw = await SportsMatch.findById(matchId).lean();
    if (!raw) throw controlError('Partido no encontrado.', 404);
    const match = SportsMatch.hydrate(raw);
    const current = match.toObject();
    const wanted = calculate(current) || {};
    const changes = Object.entries(wanted).filter(([path, to]) => !same(get(current, path) ?? null, to ?? null)).map(([path, to]) => ({ path, from: get(current, path) ?? null, to }));
    if (!changes.length) return { match, before: current, changes };
    const guards = Object.keys(wanted).map(path => ({ [path]: get(raw, path) ?? null }));
    const updated = await SportsMatch.findOneAndUpdate({ _id: raw._id, $and: guards }, { $set: Object.fromEntries(changes.map(({ path, to }) => [path, to])) }, { returnDocument: 'after', runValidators: true });
    if (updated) return { match: updated, before: current, changes };
  }
  throw controlError('Otro dispositivo está cambiando el partido. Intenta de nuevo.', 409);
};
