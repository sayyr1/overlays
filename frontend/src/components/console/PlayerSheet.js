import React, { useRef, useState } from 'react';
import { Segments, Sheet } from './ConsoleParts';

const playerName = player => player.sportsName || player.fullName || '';

export default function PlayerSheet({ picker, match, score, minute, players, error, onCancel, onSubmit }) {
  const teams = [match?.homeTeam, match?.awayTeam].filter(Boolean);
  const [team, setTeam] = useState(picker.team || teams[0]?._id || '');
  const [playerId, setPlayerId] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const current = teams.find(item => item._id === team);
  const roster = players.filter(item => (item.team?._id || item.team) === team);
  const player = roster.find(item => item._id === playerId);
  const goal = picker.type === 'gol' && !picker.queueItem;
  const home = team === match?.homeTeam?._id;
  const next = `${(Number(score?.home) || 0) + (home ? 1 : 0)}-${(Number(score?.away) || 0) + (home ? 0 : 1)}`;
  const needsPlayer = picker.type === 'rotulo_jugador';
  const submit = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    const name = player ? playerName(player) : '';
    try { await onSubmit({ team, player: player?._id, playerName: name, name }); }
    finally { lock.current = false; setBusy(false); }
  };
  return <Sheet title={goal ? `Gol de ${current?.name || 'equipo'}` : picker.label} color={current?.primaryColor} onClose={() => { if (!busy) onCancel(); }}
    subtitle={goal ? `Minuto ${minute}. El marcador pasa de ${score?.home || 0}-${score?.away || 0} a ${next}.` : 'Se prepara en la previa; aún no sale al aire.'}>
    {!picker.team && <Segments label="Equipo" value={team} disabled={busy} options={teams.map(item => [item._id, item.shortName || item.name])} onChange={id => { setTeam(id); setPlayerId(''); }} />}
    <p className="c-label">{goal ? 'Goleador, opcional' : needsPlayer ? 'Jugador' : 'Jugador, opcional'}</p>
    {roster.length ? <div className="c-players">{roster.map(item => <button type="button" key={item._id} disabled={busy} aria-pressed={playerId === item._id} onClick={() => setPlayerId(playerId === item._id ? '' : item._id)}><b>{item.number ?? '—'}</b><span>{playerName(item)}</span></button>)}</div>
      : <p className="c-empty">Este equipo no tiene jugadores registrados.</p>}
    {error && <p className="c-notice" role="status">{error}</p>}
    <button type="button" className="c-commit" disabled={busy || !team || (needsPlayer && !player)} onClick={submit}>{busy ? 'Enviando…' : goal ? player ? 'Sumar gol y emitir' : 'Sumar gol sin goleador' : 'Preparar'}</button>
  </Sheet>;
}
