import React from 'react';
import { Pad } from './ConsoleParts';

// OBS confirms every change: a scene is shown on air only when the home bridge reports it.
export default function ConsoleScenes({ obs, busy, locked, replaying, onSelect }) {
  const scenes = obs?.scenes;
  const changing = name => busy === `obs:${name}` || scenes.pending === name;
  const detail = name => {
    if (changing(name)) return 'Cambiando…';
    if (name === scenes.current) return 'En OBS ahora';
    return replaying ? 'Corta la repetición' : 'Cambiar';
  };
  return <section aria-label="Escenas de OBS"><h2 className="c-title">Escenas de OBS</h2>
    {scenes?.error && <p className="c-error" role="alert">{scenes.error}</p>}
    {!obs?.connected ? <p className="c-hint">Las escenas aparecen cuando OBS está conectado.</p>
      : !scenes ? <p className="c-hint">El puente de casa necesita actualizarse y reiniciarse para mostrar las escenas.</p>
        : !scenes.list.length ? <p className="c-hint">OBS no tiene escenas para mostrar.</p>
          : <div className="c-grid c-scenes">{scenes.list.map(name => <Pad key={name} icon="capture" label={name} detail={detail(name)} state={changing(name) ? 'warn' : name === scenes.current ? 'air' : ''} aria-pressed={name === scenes.current} disabled={locked || Boolean(scenes.pending) || name === scenes.current} onClick={() => onSelect(name)} />)}</div>}
  </section>;
}
