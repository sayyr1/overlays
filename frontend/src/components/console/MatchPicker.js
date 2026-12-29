import React, { useState } from 'react';
import { teamCrest } from '../overlay/TeamBadge';
import { Sheet } from './ConsoleParts';

export const matchStates = { programado: 'Por empezar', en_vivo: 'En juego', descanso: 'Descanso', suspendido: 'Suspendido', finalizado: 'Finalizado' };
const teamName = (team, fallback) => team?.shortName || team?.name || fallback;
export const matchName = match => `${teamName(match?.homeTeam, 'Local')} vs ${teamName(match?.awayTeam, 'Visitante')}`;

// What can be played now goes first; finished matches stay at the end.
const rank = match => ({ en_vivo: 0, descanso: 0, finalizado: 2 }[match.status] ?? 1);
const time = match => (match.scheduledAt ? new Date(match.scheduledAt).getTime() : Infinity);
const byTurn = (a, b) => rank(a) - rank(b) || (time(a) === time(b) ? 0 : time(a) - time(b));
const when = match => (match.scheduledAt ? new Date(match.scheduledAt).toLocaleString('es', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const played = match => match.status && match.status !== 'programado';

// Choosing and activating are separate steps: the change takes the current match off air.
export default function MatchPicker({ matches, match, effects, running, busy, locked, error, notice, onPause, onActivate, onConfigure, onClose }) {
  const [choice, setChoice] = useState('');
  const list = (matches || []).filter(item => item._id !== match?.id).sort(byTurn);
  const chosen = list.find(item => item._id === choice);
  return <Sheet title={match ? 'Cambiar partido' : 'Activar partido'} subtitle={match ? `Ahora controlas ${matchName(match)}.` : 'Elige el partido que vas a transmitir.'} onClose={() => { if (!busy) onClose(); }}>
    {!matches ? <p className="c-empty" role="status">Cargando partidos…</p> : !list.length ? <p className="c-empty">{match ? 'Este evento no tiene otro partido.' : 'Este evento aún no tiene partidos.'}</p>
      : <div className="c-matches">{list.map(item => <button type="button" key={item._id} aria-pressed={choice === item._id} disabled={busy} onClick={() => setChoice(item._id)}>
        <img src={teamCrest(item.homeTeam)} alt="" /><img src={teamCrest(item.awayTeam)} alt="" />
        <span><strong>{played(item) ? `${teamName(item.homeTeam, 'Local')} ${item.score?.home || 0} - ${item.score?.away || 0} ${teamName(item.awayTeam, 'Visitante')}` : matchName(item)}</strong><small>{[matchStates[item.status] || matchStates.programado, item.round, when(item)].filter(Boolean).join(' · ')}</small></span>
      </button>)}</div>}
    <button type="button" className="c-line" onClick={onConfigure}><span>Crear o editar partidos</span><b>Abrir</b></button>
    {list.length > 0 && <>
      {running && <div className="c-alert"><p>El reloj de {matchName(match)} seguirá en marcha.</p><button type="button" disabled={locked} onClick={onPause}>Pausar reloj</button></div>}
      {effects.length > 0 && <p className="c-hint">{effects.join(' ')}</p>}
      {error ? <p className="c-error" role="alert">{error}</p> : notice && <p className="c-notice" role="status">{notice}</p>}
      <button type="button" className="c-commit" disabled={locked || !chosen} onClick={() => onActivate(chosen._id)}>{busy ? 'Activando…' : chosen ? `Activar ${matchName(chosen)}` : 'Elige un partido'}</button>
    </>}
  </Sheet>;
}
