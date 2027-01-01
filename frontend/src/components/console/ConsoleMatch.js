import React, { useState } from 'react';
import { clockSeconds, clockText } from '../../utils/matchClock';
import { inShootout, shootoutOf } from '../../utils/shootout';
import Kicks from '../overlay/Kicks';
import { HoldPad, Segments, Sheet } from './ConsoleParts';

const periods = [['Primer tiempo', '1.º'], ['Descanso', 'Descanso'], ['Segundo tiempo', '2.º'], ['Prórroga', 'Extra'], ['Penales', 'Penales']];

function ClockSheet({ clock, now, onClose, onSave, onReset, locked }) {
  const total = clockSeconds(clock, now);
  const [minutes, setMinutes] = useState(String(Math.floor(total / 60)));
  const [secs, setSecs] = useState(String(total % 60));
  const valid = /^\d{1,3}$/.test(minutes) && /^\d{1,2}$/.test(secs) && Number(secs) < 60;
  return <Sheet title="Corregir el reloj" subtitle="Escribe el tiempo que debe marcar ahora. Si está en marcha, seguirá corriendo." onClose={onClose}>
    <form className="c-clock-form" onSubmit={event => { event.preventDefault(); if (valid) onSave(Number(minutes) * 60 + Number(secs)); }}>
      <label>Minutos<input inputMode="numeric" value={minutes} maxLength={3} onChange={event => setMinutes(event.target.value)} /></label>
      <label>Segundos<input inputMode="numeric" value={secs} maxLength={2} onChange={event => setSecs(event.target.value)} /></label>
      <button className="c-commit" disabled={!valid || locked}>Guardar tiempo</button>
    </form>
    <HoldPad icon="replay" label="Reiniciar a 00:00" question="¿Reiniciar el cronómetro?" disabled={locked} onHold={onReset} />
  </Sheet>;
}

// `skip` lists the keys already on screen: the same action twice makes both harder to find.
export default function ConsoleMatch({ snapshot, now, locked, control, setClock, onGoal, onCard, stats, skip = [], onSwitch }) {
  const [sheet, setSheet] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const match = snapshot?.match;
  if (!match) return <div className="c-empty"><p>Activa un partido para usar el marcador, el reloj y los gráficos.</p>{onSwitch && <button type="button" className="c-commit" onClick={onSwitch}>Activar partido</button>}</div>;
  const clock = match.clock || {};
  const scoreboard = Boolean(snapshot.graphics?.scoreboardVisible);
  const music = Boolean(snapshot.graphics?.screenMusic);
  const clockKey = skip.includes('clock');
  const shootout = shootoutOf(match);
  const stepper = (side, name, label, value, send) => <div className="c-stepper"><span>{label}</span><div>
    <button type="button" aria-label={`Restar ${label.toLowerCase()} a ${name}`} disabled={locked || !value} onClick={() => send(-1)}>−</button><b>{value}</b>
    <button type="button" aria-label={`Sumar ${label.toLowerCase()} a ${name}`} disabled={locked} onClick={() => send(1)}>+</button></div></div>;
  // Correcting, every kick already taken becomes a key that turns its result around.
  const kicksOf = (side, name) => { const { scored, taken, kicks } = shootout[side]; return <div className="c-shootout"><span>{taken ? `${scored} de ${taken} ${taken === 1 ? 'penal' : 'penales'}` : 'Sin penales cobrados'}</span>
    {correcting && taken > 0 ? <><div className="c-kick-fix">{kicks.filter(kick => kick.result).map(({ number, result }) => <button type="button" key={number} disabled={locked} aria-label={`Cobro ${number} de ${name}: ${result === '1' ? 'anotado. Cambiar a fallado' : 'fallado. Cambiar a anotado'}`} onClick={() => control('penalty_correct', { side, index: number - 1, scored: result !== '1' })}><span className="c-kicks" aria-hidden="true"><i data-kick={result === '1' ? 'scored' : 'missed'} /></span></button>)}</div>
      <button type="button" aria-label={`Quitar el último penal de ${name}`} disabled={locked} onClick={() => control('penalty_correct', { side, delta: -1 })}>Quitar último</button></> : <Kicks className="c-kicks" team={shootout[side]} />}</div>; };
  return <>
    <section className="c-card" aria-label="Reloj del partido">
      <div className={`c-clock ${clockKey ? 'is-short' : ''}`}><button type="button" disabled={locked} onClick={() => setClock({ add: -10 })}>−10 s</button><strong>{clockText(clock, now)}</strong><button type="button" disabled={locked} onClick={() => setClock({ add: 10 })}>+10 s</button>
        {!clockKey && <button type="button" className="c-commit" disabled={locked} onClick={() => control(clock.running ? 'clock_pause' : 'clock_start')}>{clock.running ? 'Pausar' : 'Iniciar'}</button>}</div>
      <Segments label="Período" options={periods} value={clock.period} disabled={locked} onChange={period => control('period', { period, ...(period === 'Descanso' ? {} : { status: 'en_vivo' }) })} />
      <div className="c-row"><button type="button" onClick={() => setSheet('clock')}>Corregir reloj</button>
        <span className="c-added"><button type="button" aria-label="Quitar un minuto añadido" disabled={locked || !clock.addedTime} onClick={() => control('added_time', { minutes: clock.addedTime - 1 })}>−</button><b>+{clock.addedTime || 0}′</b><button type="button" aria-label="Añadir un minuto" disabled={locked} onClick={() => control('added_time', { minutes: (clock.addedTime || 0) + 1 })}>+</button></span></div>
    </section>
    <div className="c-teams">{[['home', match.homeTeam], ['away', match.awayTeam]].map(([side, team]) => {
      const name = team?.shortName || team?.name || (side === 'home' ? 'Local' : 'Visitante');
      const cards = match.discipline?.[side] || {};
      return <section className="c-card" key={side} aria-label={name}>
        <header><span>{name}</span><strong>{match.score?.[side] || 0}</strong></header>
        {shootout && kicksOf(side, name)}
        {!skip.includes(`goal_${side}`) && <button type="button" className="c-goal" disabled={locked} onClick={() => onGoal(side)}>{inShootout(match) ? 'Penal' : 'Gol'}</button>}
        <div className="c-cards"><button type="button" aria-label={`Preparar tarjeta amarilla de ${name}`} disabled={locked} onClick={() => onCard('yellow_card', side)}><i className="is-yellow" />{cards.yellowCards || 0}</button><button type="button" aria-label={`Preparar tarjeta roja de ${name}`} disabled={locked} onClick={() => onCard('red_card', side)}><i className="is-red" />{cards.redCards || 0}</button></div>
        {correcting && <>{stepper(side, name, 'Marcador', match.score?.[side] || 0, delta => control('score_adjust', { side, delta }))}
          {stepper(side, name, 'Amarillas', cards.yellowCards || 0, delta => control('discipline', { side, field: 'yellowCards', delta }))}
          {stepper(side, name, 'Rojas', cards.redCards || 0, delta => control('discipline', { side, field: 'redCards', delta }))}</>}
      </section>;
    })}</div>
    {correcting && <p className="c-hint">Las correcciones se aplican al instante. Sumar una tarjeta aquí también la muestra al aire.{shootout ? ' Toca un penal cobrado para cambiar su resultado.' : ''}</p>}
    <div className="c-row"><button type="button" aria-pressed={correcting} onClick={() => setCorrecting(!correcting)}>{correcting ? 'Terminar corrección' : 'Corregir datos'}</button><button type="button" onClick={() => setSheet('stats')}>Estadísticas</button></div>
    <button type="button" className={`c-line ${scoreboard ? 'is-air' : ''}`} aria-pressed={scoreboard} disabled={locked} onClick={() => control('scoreboard', { visible: !scoreboard })}><span>Marcador en pantalla</span><b>{scoreboard ? 'Al aire, toca para retirar' : 'Oculto, toca para mostrar'}</b></button>
    <button type="button" className="c-line" aria-pressed={music} disabled={locked} onClick={() => control('layer', { field: 'screenMusic', visible: !music })}><span>Música en inicio, medio tiempo y final</span><b>{music ? 'Activada, toca para quitar' : 'Apagada, toca para activar'}</b></button>
    {onSwitch && <button type="button" className="c-line" onClick={onSwitch}><span>Cambiar partido</span><b>Elegir otro</b></button>}
    {sheet === 'clock' && <ClockSheet clock={clock} now={now} locked={locked} onClose={() => setSheet('')} onSave={async value => { if (await setClock({ total: value })) setSheet(''); }} onReset={async () => { if (await control('clock_reset')) setSheet(''); }} />}
    {sheet === 'stats' && <Sheet title="Estadísticas" subtitle="Cambian los datos; el gráfico se emite desde Gráficos." onClose={() => setSheet('')}>{stats}</Sheet>}
  </>;
}
