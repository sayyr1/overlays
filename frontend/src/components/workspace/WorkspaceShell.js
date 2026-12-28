import React, { useState } from 'react';
import ControlIcon from '../overlay/ControlIcon';

const library = [['events', 'Eventos', 'events'], ['sponsors', 'Auspiciantes', 'ads'], ['teams', 'Equipos', 'teams']];
const eventSections = [['live', 'Control en vivo', 'output'], ['setup', 'Configurar evento', 'settings'], ['theme', 'Marca y tema', 'theme']];

// Sidebar on a computer; bottom bar plus the "Más" menu on a phone. `event` adds the selected event's sections.
export default function WorkspaceShell({ admin, section, title, detail, event, tournaments = [], online, received, notice, onNavigate, onSelectEvent, onCopyOutput, onCopyRemote, onLogout, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const general = Boolean(event?.mode && event.mode !== 'sports');
  const item = ([key, label, icon]) => <button type="button" key={key} data-section={key} className="ws-nav-item" aria-current={section === key ? 'page' : undefined} onClick={() => onNavigate(key)}><ControlIcon name={icon} /><span>{label}</span></button>;
  const events = tournaments.map(tournament => <option key={tournament._id} value={tournament._id}>{tournament.name} {tournament.season}</option>);
  const status = online === false ? ['is-warn', 'Sin conexión'] : !event ? null : received ? ['is-ready', 'Estado recibido'] : ['', 'Conectando…'];
  return <main className={`ws ${event ? 'has-event' : ''}`}>
    <aside className="ws-side">
      <div className="ws-brand"><strong>Transmisor by sAIri</strong><small>{admin.name}</small></div>
      <nav className="ws-nav" aria-label="Secciones">{library.map(item)}
        {event && <><label className="ws-event">Evento<select value={event._id} onChange={change => onSelectEvent(change.target.value)}>{events}</select></label>{eventSections.map(item)}</>}
      </nav>
      <div className="ws-side-foot">
        {event && <><button type="button" className="ws-nav-item" onClick={onCopyOutput}><ControlIcon name="link" /><span>Copiar enlace fijo de OBS</span></button><button type="button" className="ws-nav-item" onClick={onCopyRemote}><ControlIcon name="replay" /><span>Regenerar enlace remoto</span></button></>}
        <button type="button" className="ws-nav-item" onClick={onLogout}><ControlIcon name="exit" /><span>Cerrar sesión</span></button>
      </div>
    </aside>
    <div className="ws-main">
      {notice && <div className="ws-toast" role="status">{notice}</div>}
      <header className="ws-head"><div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>
        {status && <span className={`ws-status ${status[0]}`} role="status">{status[1]}</span>}
        <button type="button" className="outline ws-more" aria-expanded={menuOpen} aria-controls="workspace-menu" onClick={() => setMenuOpen(!menuOpen)}>Más</button></header>
      {menuOpen && <section id="workspace-menu" className="ws-menu" aria-label={!event ? 'Cuenta y sesión' : general ? 'Transmisión y sesión' : 'Torneo y sesión'}>
        {event ? <><label>{general ? 'Transmisión activa' : 'Torneo activo'}<select value={event._id} onChange={change => { onSelectEvent(change.target.value); setMenuOpen(false); }}>{events}</select></label>
          <p>Copiar el enlace de OBS mantiene la misma dirección. El enlace remoto tiene su propia configuración.</p>
          <button type="button" className="outline" onClick={onCopyOutput}>Copiar enlace fijo de OBS</button><button type="button" className="outline" onClick={onCopyRemote}>Regenerar enlace remoto</button></> : <strong>{admin.name}</strong>}
        <button type="button" className="outline" onClick={onLogout}>Cerrar sesión</button>
      </section>}
      {children}
    </div>
  </main>;
}
