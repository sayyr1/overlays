const invalid = message => Object.assign(new Error(message), { status: 400 });
const id = value => /^[a-f\d]{24}$/i.test(String(value || ''));

// Line-ups and officials go straight on air, so they are checked before saving.
export const checkMatchSheet = (body = {}) => {
  if (body?.lineups !== undefined) {
    const players = new Set();
    for (const side of ['home', 'away']) {
      const list = body.lineups?.[side] ?? [];
      if (!Array.isArray(list) || list.length > 40) throw invalid('La alineación admite hasta 40 jugadores por equipo.');
      for (const item of list) {
        if (!id(item?.player) || players.has(String(item.player))) throw invalid('La alineación tiene un jugador repetido o no válido.');
        players.add(String(item.player));
      }
      if (list.filter(item => item.starter).length > 11) throw invalid('Elige hasta 11 titulares por equipo.');
    }
  }
  if (body?.officials !== undefined) {
    const { referee = '', assistants = [] } = body.officials || {};
    if (!Array.isArray(assistants) || assistants.length > 6 || [referee, ...assistants].some(name => typeof name !== 'string' || name.length > 80)) throw invalid('Revisa los nombres de los árbitros: hasta 80 letras cada uno.');
  }
};

// Two events may share a name; each keeps its own link.
export const freeSlug = async (base, taken) => {
  let slug = base;
  for (let number = 2; await taken(slug); number += 1) slug = `${base}-${number}`;
  return slug;
};
