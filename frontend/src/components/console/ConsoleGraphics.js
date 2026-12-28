import React, { useEffect, useRef, useState } from 'react';
import { mediaOnAir, sceneLayer } from '../../utils/previewSnapshot';
import { HoldPad, Pad, Segments } from './ConsoleParts';

// In match order. The graphic, when there is one, tells whether that moment is on air.
export const presets = [['inicio', 'Inicio', 'versus', 'presentacion'], ['juego', 'En juego', 'play'], ['descanso', 'Medio tiempo', 'pause', 'descanso'], ['segundo_tiempo', 'Segundo tiempo', 'second'], ['final', 'Final', 'flag', 'resultado_final']];
export const graphicIcons = { scoreboard: 'scoreboard', gol: 'match', yellow_card: 'cardYellow', red_card: 'cardRed', var: 'var', aviso: 'notice', rotulo_jugador: 'person', alineacion_local: 'lineup', alineacion_visitante: 'lineup', estadisticas: 'stats', tabla_vivo: 'scoreboard', arbitros: 'whistle' };
const screens = ['scoreboard', 'alineacion_local', 'alineacion_visitante', 'estadisticas', 'tabla_vivo', 'arbitros'];
const events = ['gol', 'yellow_card', 'red_card', 'var', 'aviso', 'rotulo_jugador'];
const stateText = { air: 'Al aire', active: 'Activo', preview: 'En previa' };
const layerNames = { event: 'Aviso temporal', main: 'Pantalla completa', lower: 'Rótulo inferior', permanent: 'Permanente' };

export default function ConsoleGraphics({ general, snapshot, now, locked, deck, stateOf, prepare, prepareScene, cues, selectedCue, actions, airItems, api, onMedia, onConfigure, group: savedGroup, onGroup }) {
  const group = savedGroup || (general ? 'scenes' : 'events');
  const tabs = useRef(null);
  // Each tab starts at its top; otherwise the list would open halfway down.
  const setGroup = next => { onGroup(next); const body = tabs.current?.closest('.c-body'); if (body) body.scrollTop = 0; };
  const [library, setLibrary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (group !== 'media' || library) return undefined;
    let current = true;
    Promise.all([api('/media'), api('/media-presets')]).then(([assets, saved]) => { if (current) { setError(''); setLibrary({ assets, saved }); } }).catch(e => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [group, library, api]);
  const scenes = snapshot?.broadcast?.scenes || [];
  const layers = Object.entries(snapshot?.mediaLayers || {}).filter(([, layer]) => mediaOnAir(layer, now));
  const onAir = ids => ids.some(id => stateOf(id) === 'air');
  const files = ['media', 'Archivos', layers.length > 0];
  const options = general ? [['scenes', 'Gráficos', onAir(scenes.map(scene => `scene:${scene.id}`))], files]
    : [['events', 'Jugadas', onAir(events)], ['screens', 'Pantallas', onAir([...screens, ...presets.map(item => item[3]).filter(Boolean)])], files];
  const deckPads = types => <div className="c-grid">{types.map(type => deck.find(item => item[0] === type)).filter(Boolean).map(item => {
    const state = stateOf(item[0]);
    return <Pad key={item[0]} icon={graphicIcons[item[0]]} label={item[1]} state={state} detail={stateText[state]} disabled={locked} onClick={() => prepare(item)} />;
  })}</div>;
  return <>
    <div className="c-tabs" ref={tabs}><Segments label="Categorías de gráficos" options={options} value={group} onChange={setGroup} /></div>
    {group === 'events' && deckPads(events)}
    {group === 'screens' && <>
      <section aria-label="Momento del partido"><h2 className="c-title">Momento del partido</h2><div className="c-moments">{presets.map(([key, label, icon, type]) => {
        const shown = type ? stateOf(type) : '', state = ['air', 'active'].includes(shown) ? shown : selectedCue?.preset === key ? 'preview' : '';
        return <Pad key={key} icon={icon} label={label} detail={stateText[state]} state={state} disabled={locked} onClick={() => ['air', 'active'].includes(state) ? prepare([type, label, 'main']) : prepare([`preset_${key}`, label, 'preset'], { preset: key })} />;
      })}</div></section>
      <section aria-label="Información"><h2 className="c-title">Información</h2>{deckPads(screens)}</section>
    </>}
    {group === 'scenes' && (scenes.length ? <div className="c-grid is-two">{scenes.map(scene => { const state = stateOf(`scene:${scene.id}`); return <Pad key={scene.id} icon="graphics" label={scene.label} state={state} detail={!scene.title?.trim() ? 'Falta el texto' : state === 'air' ? 'Al aire, toca para retirar' : state === 'preview' ? 'En previa' : layerNames[sceneLayer(scene.type)] || 'Aviso'} disabled={locked || !scene.title?.trim()} onClick={() => prepareScene(scene)} />; })}</div> : <p className="c-empty">Este evento no tiene gráficos guardados.</p>)}
    {group === 'media' && <>
      {error && <p className="c-error" role="alert">{error} <button type="button" onClick={() => { setError(''); setLibrary(null); }}>Reintentar</button></p>}
      {!library && !error && <p className="c-hint" role="status">Cargando presets…</p>}
      {library && (library.saved.length ? <div className="c-grid is-two">{library.saved.map(saved => {
        const asset = library.assets.find(item => item._id === saved.assetId);
        const state = selectedCue?.media?.presetId === saved._id ? 'preview' : '';
        return <Pad key={saved._id} icon={asset?.kind === 'video' ? 'play' : 'graphics'} image={asset?.kind === 'image' ? asset.secureUrl : undefined} label={saved.name} state={state} detail={!asset ? 'Archivo retirado' : state ? 'En previa' : asset.kind === 'video' ? 'Video' : 'Imagen'} disabled={locked || !asset} onClick={() => prepare([`media_${saved._id}`, saved.name, 'media'], { media: { presetId: saved._id, assetId: asset._id, name: asset.name, kind: asset.kind, secureUrl: asset.secureUrl, mediaDuration: asset.duration || 0, config: saved.config } })} />;
      })}</div> : <p className="c-empty">Aún no hay presets. Guárdalos en Archivos y capas para tenerlos aquí.</p>)}
      <button type="button" className="c-line" onClick={onConfigure}><span>Archivos y capas</span><b>Abrir</b></button>
    </>}
    {(airItems.length > 0 || layers.length > 0) && <section aria-label="Gráficos al aire"><h2 className="c-title">Al aire</h2>
      {airItems.map(item => <div className="c-item is-air" key={item.key}><span>{item.label}</span><button type="button" aria-label={`Retirar ${item.label}`} disabled={locked} onClick={item.remove}>Retirar</button></div>)}
      {layers.map(([slot, layer]) => <div className="c-item is-air" key={`media-${slot}`}><span>{layer.name}<small>Capa {Number(slot) + 1}</small></span><button type="button" aria-label={`Retirar ${layer.name}`} disabled={locked} onClick={() => onMedia('hide', slot)}>Retirar</button></div>)}
    </section>}
    {cues.length > 0 && <section aria-label="Cola de gráficos"><h2 className="c-title">En cola <button type="button" onClick={actions.clearCues}>Vaciar</button></h2>
      {cues.map(cue => <div className={`c-item ${selectedCue?.id === cue.id ? 'is-preview' : ''}`} key={cue.id}><button type="button" className="c-item-main" aria-pressed={selectedCue?.id === cue.id} onClick={() => actions.selectCue(cue.id)}>{cue.label}<small>{cue.data?.playerName || (cue.duration ? `${cue.duration} segundos` : 'Hasta retirarlo')}</small></button><button type="button" aria-label={`Quitar ${cue.label} de la cola`} onClick={() => actions.removeCue(cue.id)}>×</button></div>)}
    </section>}
    <div className="c-grid is-two">
      <HoldPad icon="back" label="Limpiar gráficos" question="¿Limpiar los gráficos?" disabled={locked} onHold={actions.clear} />
      {!general && <HoldPad icon="output" label="Ocultar todo" question="¿Ocultar todas las capas sin borrar datos?" disabled={locked} onHold={() => actions.control('hide_all')} />}
    </div>
  </>;
}
