import React, { useEffect, useState } from 'react';
import { mediaOnAir, sceneLayer } from '../../utils/previewSnapshot';
import { HoldPad, Pad, Segments } from './ConsoleParts';

export const presets = [['inicio', 'Inicio', 'Pantalla completa'], ['juego', 'En juego', 'Solo marcador'], ['descanso', 'Medio tiempo', 'Pantalla completa'], ['segundo_tiempo', 'Segundo tiempo', 'Cambia el período'], ['final', 'Final', 'Detiene el reloj']];
const screens = ['scoreboard', 'alineacion_local', 'alineacion_visitante', 'estadisticas', 'tabla_vivo', 'arbitros'];
const events = ['gol', 'yellow_card', 'red_card', 'var', 'aviso', 'rotulo_jugador'];
const layerNames = { event: 'Aviso temporal', main: 'Pantalla completa', lower: 'Rótulo inferior', permanent: 'Permanente' };

export default function ConsoleGraphics({ general, snapshot, now, locked, deck, stateOf, prepare, prepareScene, cues, selectedCue, actions, airItems, api, onMedia, onConfigure }) {
  const [group, setGroup] = useState(general ? 'scenes' : 'events');
  const [library, setLibrary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (group !== 'media' || library) return undefined;
    let current = true;
    Promise.all([api('/media'), api('/media-presets')]).then(([assets, saved]) => { if (current) { setError(''); setLibrary({ assets, saved }); } }).catch(e => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [group, library, api]);
  const options = general ? [['scenes', 'Gráficos'], ['media', 'Media']] : [['events', 'Eventos'], ['screens', 'Pantallas'], ['presets', 'Escenas'], ['media', 'Media']];
  const scenes = snapshot?.broadcast?.scenes || [];
  const layers = Object.entries(snapshot?.mediaLayers || {}).filter(([, layer]) => mediaOnAir(layer, now));
  const deckPads = types => <div className="c-grid is-two">{types.map(type => deck.find(item => item[0] === type)).filter(Boolean).map(item => {
    const state = stateOf(item[0]);
    return <Pad key={item[0]} icon={item[0] === 'scoreboard' ? 'output' : 'graphics'} label={item[1]} state={state} detail={state === 'air' ? 'Al aire, toca para retirar' : state === 'preview' ? 'En previa' : layerNames[item[2]]} disabled={locked} onClick={() => prepare(item)} />;
  })}</div>;
  return <>
    <Segments label="Categorías de gráficos" options={options} value={group} onChange={setGroup} />
    {group === 'events' && deckPads(events)}
    {group === 'screens' && deckPads(screens)}
    {group === 'presets' && <div className="c-grid is-two">{presets.map(([key, label, detail]) => { const state = selectedCue?.preset === key ? 'preview' : ''; return <Pad key={key} icon="graphics" label={label} detail={state ? 'En previa' : detail} state={state} disabled={locked} onClick={() => prepare([`preset_${key}`, label, 'preset'], { preset: key })} />; })}</div>}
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
