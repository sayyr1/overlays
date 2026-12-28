import React, { useEffect, useMemo, useRef, useState } from 'react';
import ControlIcon from '../overlay/ControlIcon';
import EventLogoField, { uploadEventLogo } from '../overlay/EventLogoField';
import ResponsivePreview from '../overlay/ResponsivePreview';
import { eventThemes } from '../../utils/eventThemes';

const modes = [
  ['sports', 'match', 'Fútbol', 'Marcador, reloj, goles, tarjetas y alineaciones.'],
  ['presentation', 'graphics', 'Presentación o entrevista', 'Títulos, invitados y temas.'],
  ['irl', 'output', 'Exteriores', 'Lugar, conductor y avisos.'],
  ['general', 'events', 'General', 'Gráficos libres para cualquier transmisión.'],
];
const newTeamColors = { home: '#1F5FBF', away: '#C8323C' };

function TeamPicker({ side, label, teams, value, other, api, onChange, onAdded }) {
  const [adding, setAdding] = useState(false), [name, setName] = useState(''), [color, setColor] = useState(newTeamColors[side]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const add = async () => {
    if (busy || !name.trim()) return;
    setBusy(true); setError('');
    try {
      const team = await api('/teams', { method: 'POST', body: JSON.stringify({ name: name.trim(), primaryColor: color }) });
      onAdded(team); onChange(team._id); setAdding(false); setName('');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <div className="creator-team">
    <label>{label}<select value={value} onChange={event => onChange(event.target.value)}><option value="">Elegir equipo</option>{teams.filter(team => team._id !== other).map(team => <option key={team._id} value={team._id}>{team.name}</option>)}</select></label>
    {adding ? <div className="creator-new-team">
      <label>Nombre del equipo nuevo<input autoFocus maxLength={100} value={name} disabled={busy} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /></label>
      <label>Color<input type="color" value={color} disabled={busy} onChange={event => setColor(event.target.value)} /></label>
      {error && <p className="brand-error" role="alert">{error}</p>}
      <div><button type="button" className="outline" disabled={busy || !name.trim()} onClick={add}>{busy ? 'Creando…' : 'Crear equipo'}</button><button type="button" className="link" disabled={busy} onClick={() => setAdding(false)}>Cancelar</button></div>
    </div> : <button type="button" className="link" onClick={() => setAdding(true)}>+ Equipo nuevo ({label.toLowerCase()})</button>}
  </div>;
}

export default function EventCreator({ api, apiBase, onCreated, onCancel }) {
  const [mode, setMode] = useState('sports'), [name, setName] = useState(''), [theme, setTheme] = useState(0), [logoPreview, setLogoPreview] = useState('');
  const [teams, setTeams] = useState([]), [teamsError, setTeamsError] = useState('');
  const [home, setHome] = useState(''), [away, setAway] = useState(''), [round, setRound] = useState(''), [stadium, setStadium] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), uploaded = useRef(null);
  useEffect(() => {
    let alive = true;
    api('/teams').then(data => { if (alive) setTeams(data.filter(team => team.active !== false)); }).catch(e => { if (alive) setTeamsError(e.message); });
    return () => { alive = false; };
  }, [api]);
  const football = mode === 'sports';
  const colors = eventThemes[theme][1];
  const teamOf = id => teams.find(team => team._id === id);
  const homeTeam = teamOf(home), awayTeam = teamOf(away);
  const sample = useMemo(() => {
    const tournament = { name: name.trim() || 'Nombre del evento', colors, logo: logoPreview ? { secureUrl: logoPreview } : null };
    if (!football) return { mode, tournament, graphics: { main: { id: 'sample', type: 'broadcast_opening', data: { title: tournament.name, subtitle: 'Bienvenidos a la transmisión' } } } };
    return {
      mode, tournament, graphics: { scoreboardVisible: true, clockVisible: true, main: { id: 'sample', type: 'presentacion' } },
      match: { homeTeam: homeTeam || { name: 'Equipo local', code: 'LOC', primaryColor: newTeamColors.home }, awayTeam: awayTeam || { name: 'Equipo visitante', code: 'VIS', primaryColor: newTeamColors.away }, score: { home: 0, away: 0 }, clock: { elapsedSeconds: 0, period: 'Primer tiempo' }, round, stadium },
    };
  }, [mode, football, name, colors, logoPreview, homeTeam, awayTeam, round, stadium]);

  const submit = async event => {
    event.preventDefault();
    if (lock.current) return;
    const form = new FormData(event.currentTarget), file = form.get('eventLogo');
    const extras = form.getAll('teamIds');
    lock.current = true; setBusy(true); setError('');
    try {
      // A retry must not upload the same logo again.
      if (!uploaded.current || uploaded.current.name !== file?.name || uploaded.current.size !== file?.size || uploaded.current.modified !== file?.lastModified) uploaded.current = { name: file?.name, size: file?.size, modified: file?.lastModified, logo: await uploadEventLogo(file, apiBase) };
      const result = await api('/tournaments', { method: 'POST', body: JSON.stringify({
        name: name.trim(), mode, season: form.get('season'), slug: form.get('slug'), colors, logo: uploaded.current.logo,
        teamIds: football ? [...new Set([home, away, ...extras].filter(Boolean))] : [],
      }) });
      const created = { tournament: result.tournament, overlayUrl: result.overlayUrl };
      if (football && home && away) {
        // The event already exists: a failure here is reported, never retried as a second event.
        try {
          const match = await api('/matches', { method: 'POST', body: JSON.stringify({ tournament: result.tournament._id, homeTeam: home, awayTeam: away, round, stadium }) });
          await api(`/tournaments/${result.tournament._id}/active-match`, { method: 'POST', body: JSON.stringify({ matchId: match._id }) });
          created.match = `${homeTeam.shortName || homeTeam.name} vs ${awayTeam.shortName || awayTeam.name}`;
        } catch (e) { created.warning = `El evento se creó, pero falta activar el partido: ${e.message}`; }
      }
      await onCreated(created);
    } catch (e) { setError(e.message); }
    finally { lock.current = false; setBusy(false); }
  };

  return <form className="event-creator" onSubmit={submit}>
    <fieldset disabled={busy}>
      <section className="resource" aria-labelledby="creator-mode"><h2 id="creator-mode">¿Qué vas a transmitir?</h2>
        <div className="creator-modes">{modes.map(([key, icon, label, detail]) => <label key={key}><input type="radio" name="mode" value={key} checked={mode === key} onChange={() => setMode(key)} /><ControlIcon name={icon} /><span><strong>{label}</strong><small>{detail}</small></span></label>)}</div>
      </section>
      <section className="resource" aria-labelledby="creator-brand"><h2 id="creator-brand">Nombre e imagen</h2>
        <div className="config-fields">
          <label>Nombre del evento<input name="name" maxLength={120} required value={name} onChange={event => setName(event.target.value)} placeholder={football ? 'Copa Imbabura 2026' : 'Conversatorio de cultura'} /></label>
          <label>Edición o temporada, opcional<input name="season" maxLength={60} /></label>
          <div className="creator-themes" role="radiogroup" aria-label="Colores">{eventThemes.map(([label, value], index) => <label key={label}><input type="radio" name="theme" checked={theme === index} onChange={() => setTheme(index)} /><i style={{ background: `linear-gradient(90deg,${value.background} 0 40%,${value.primary} 40% 75%,${value.accent} 75%)` }} /><span>{label}</span></label>)}</div>
          <EventLogoField onPreview={setLogoPreview} />
        </div>
      </section>
      {football && <section className="resource" aria-labelledby="creator-match"><h2 id="creator-match">Primer partido</h2>
        <p className="brand-muted">Opcional. Con los dos equipos, el marcador queda listo para salir al aire.</p>
        {teamsError && <p className="brand-error" role="alert">{teamsError}</p>}
        <div className="creator-teams">
          <TeamPicker side="home" label="Local" teams={teams} value={home} other={away} api={api} onChange={setHome} onAdded={team => setTeams(list => [...list, team])} />
          <TeamPicker side="away" label="Visitante" teams={teams} value={away} other={home} api={api} onChange={setAway} onAdded={team => setTeams(list => [...list, team])} />
          <label>Jornada o fase<input maxLength={60} value={round} onChange={event => setRound(event.target.value)} placeholder="Jornada 1" /></label>
          <label>Estadio<input maxLength={120} value={stadium} onChange={event => setStadium(event.target.value)} /></label>
        </div>
        {Boolean(home) !== Boolean(away) && <p className="creator-hint" role="status">Falta un equipo para crear el partido. Si lo dejas así, solo se guardará el equipo elegido.</p>}
        {teams.length > 2 && <details><summary>Agregar más equipos del campeonato</summary><div className="brand-choice-list">{teams.filter(team => team._id !== home && team._id !== away).map(team => <label key={team._id} className="team-create-choice"><input type="checkbox" name="teamIds" value={team._id} /><span>{team.name}</span></label>)}</div></details>}
      </section>}
      <details className="creator-advanced"><summary>Opciones avanzadas</summary><label>Nombre del enlace<input name="slug" placeholder="Se crea a partir del nombre" /></label></details>
      {error && <p className="brand-error" role="alert">{error}</p>}
      <div className="creator-actions"><button>{busy ? 'Creando…' : football && home && away ? 'Crear evento y partido' : 'Crear evento'}</button><button type="button" className="outline" onClick={onCancel}>Cancelar</button></div>
    </fieldset>
    <aside className="creator-preview"><h2>Así se verá</h2><ResponsivePreview snapshot={sample} className="preview-frame" /><p>Es una muestra. Crear el evento no cambia lo que está al aire.</p></aside>
  </form>;
}
