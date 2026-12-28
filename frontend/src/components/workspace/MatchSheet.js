import React, { useState } from 'react';

const idOf = value => String(value?._id || value || '');
const playerName = player => player.sportsName || player.fullName;
const officialFields = ['Asistente 1', 'Asistente 2', 'Cuarto árbitro'];

// What the "Once" and "Cuerpo arbitral" graphics show. It never puts anything on air.
export default function MatchSheet({ match, players, api, onSaved, say }) {
  const [side, setSide] = useState('home');
  const [roles, setRoles] = useState(() => Object.fromEntries(['home', 'away'].flatMap(key => (match?.lineups?.[key] || []).map(item => [idOf(item.player), item.starter ? 'starter' : 'bench']))));
  const [captains, setCaptains] = useState(() => Object.fromEntries(['home', 'away'].map(key => [key, idOf((match?.lineups?.[key] || []).find(item => item.captain)?.player)])));
  const [officials, setOfficials] = useState(() => [match?.officials?.referee || '', ...officialFields.map((_, index) => match?.officials?.assistants?.[index] || '')]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!match) return <section className="resource match-sheet"><h2>Alineación y árbitros</h2><p className="brand-muted">Crea un partido y actívalo en la agenda para completar estos gráficos.</p></section>;

  const roster = key => players.filter(player => player.active !== false && idOf(player.team) === idOf(match[`${key}Team`])).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  const list = roster(side), starters = list.filter(player => roles[player._id] === 'starter');
  const setRole = (id, role) => setRoles(current => ({ ...current, [id]: current[id] === role ? '' : role }));
  const save = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const lineups = Object.fromEntries(['home', 'away'].map(key => [key, roster(key).filter(player => roles[player._id]).map(player => {
        const previous = (match.lineups?.[key] || []).find(item => idOf(item.player) === player._id);
        const starter = roles[player._id] === 'starter';
        return { player: player._id, starter, captain: starter && captains[key] === player._id, goalkeeper: Boolean(previous?.goalkeeper ?? player.goalkeeper), position: previous?.position || player.position || '' };
      })]));
      const [referee, ...assistants] = officials.map(name => name.trim());
      await api(`/matches/${match._id}`, { method: 'PUT', body: JSON.stringify({ lineups, officials: { referee, assistants } }) });
      await onSaved();
      say('Alineación y árbitros guardados.');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <section className="resource match-sheet"><h2>Alineación y árbitros</h2>
    <p className="brand-muted">{match.homeTeam?.shortName} vs {match.awayTeam?.shortName}. Es lo que muestran los gráficos Once local, Once visita y Cuerpo arbitral.</p>
    <form onSubmit={save}><fieldset disabled={busy}>
      <div className="match-sheet-columns">
        <div>
          <div className="match-sheet-sides" role="group" aria-label="Equipo">{['home', 'away'].map(key => <button type="button" key={key} className={side === key ? '' : 'outline'} aria-pressed={side === key} onClick={() => setSide(key)}>{match[`${key}Team`]?.shortName || match[`${key}Team`]?.name}</button>)}</div>
          {list.length ? <>
            <p className="match-sheet-count" role="status">{starters.length} de 11 titulares</p>
            <ul>{list.map(player => <li key={player._id}><b>{player.number ?? '—'}</b><span>{playerName(player)}</span>
              <button type="button" className={roles[player._id] === 'starter' ? '' : 'outline'} aria-pressed={roles[player._id] === 'starter'} disabled={starters.length >= 11 && roles[player._id] !== 'starter'} aria-label={`${playerName(player)}, titular`} onClick={() => setRole(player._id, 'starter')}>Titular</button>
              <button type="button" className={roles[player._id] === 'bench' ? '' : 'outline'} aria-pressed={roles[player._id] === 'bench'} aria-label={`${playerName(player)}, suplente`} onClick={() => setRole(player._id, 'bench')}>Suplente</button></li>)}</ul>
            <label>Capitán, opcional<select value={starters.some(player => player._id === captains[side]) ? captains[side] : ''} onChange={event => { const { value } = event.target; setCaptains(current => ({ ...current, [side]: value })); }}><option value="">Sin capitán</option>{starters.map(player => <option key={player._id} value={player._id}>{playerName(player)}</option>)}</select></label>
          </> : <p className="brand-muted">Este equipo no tiene jugadores. Regístralos en Jugadores, en esta misma página.</p>}
        </div>
        <div className="match-sheet-officials">{['Árbitro central', ...officialFields].map((label, index) => <label key={label}>{label}<input maxLength={80} value={officials[index]} onChange={event => { const { value } = event.target; setOfficials(current => current.map((name, position) => position === index ? value : name)); }} /></label>)}</div>
      </div>
      {error && <p className="brand-error" role="alert">{error}</p>}
      <button>{busy ? 'Guardando…' : 'Guardar alineación y árbitros'}</button>
    </fieldset></form>
  </section>;
}
