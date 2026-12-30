export const teamFilter = tournament => ({ $or: [{ tournament }, { tournaments: tournament }] });
const CODE_LENGTH = 10;
// Many clubs share these words, so on their own they do not tell two teams apart.
const GENERIC = new Set(['CLUB', 'DEPORTIVO', 'DEPORTIVA', 'ATLETICO', 'SPORTING', 'SELECCION', 'EQUIPO', 'UNION', 'FC', 'SC', 'CD', 'CF', 'DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'Y']);
function automaticCode(words) {
  const own = words.filter(word => !GENERIC.has(word));
  let code = '';
  for (const word of own.length ? own : words) {
    if (code && (code + word).length > CODE_LENGTH) break;
    code += word;
  }
  return code.slice(0, CODE_LENGTH).padEnd(2, 'X');
}
export function teamIdentity(body) {
  const name = String(body.name || '').trim();
  const shortName = String(body.shortName || name).trim().slice(0, 24);
  const letters = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  const code = String(body.code || automaticCode(letters)).trim().toUpperCase();
  return { name, shortName, code };
}
