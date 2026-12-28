import React, { useEffect, useMemo, useRef, useState } from 'react';
import ControlIcon from '../overlay/ControlIcon';
import { teamCrest } from '../overlay/TeamBadge';
import { sponsorPlayback } from '../../utils/sponsorPlayback';
import { clockText } from '../../utils/matchClock';
import { cueWarning, mediaOnAir, previewSnapshot } from '../../utils/previewSnapshot';
import useObsStatus from './useObsStatus';
import useWideConsole from './useWideConsole';
import { HoldPad, Monitor, Pad, Sheet } from './ConsoleParts';
import ConsoleMatch from './ConsoleMatch';
import ConsoleGraphics, { graphicIcons } from './ConsoleGraphics';
import ConsoleScenes from './ConsoleScenes';
import ConsoleAds, { isReady } from './ConsoleAds';
import './tokens.css';
import './console.css';

const maxPads = 12;
const shortcuts = [['Espacio', 'Reloj'], ['H / V', 'Gol'], ['M', 'Marcador'], ['T', 'Emitir'], ['Z', 'Deshacer'], ['Esc', 'Ocultar']];
const sportsPads = ['goal_home', 'goal_away', 'clock', 'yellow_card', 'rotulo_jugador', 'var', 'logos', 'ads', 'replay_save', 'mute', 'undo', 'clear'];
const teamOf = (match, side) => match?.[`${side}Team`];
const short = (team, fallback) => team?.code || team?.shortName || team?.name || fallback;
const liveGraphic = (graphic, now) => graphic && (!graphic.expiresAt || new Date(graphic.expiresAt).getTime() > now) ? graphic : null;

export default function ProductionConsole({ tournament, tournaments, general, snapshot, overlayOnline, apiOnline, notice, sponsors, sponsorsLoading, events, deck, cues, selectedCue, actions, api, stats, replayPanel, audioPanel, createdLink, onReload, onConfigure, onNavigate, onSelectEvent, onCopyOutput, onCopyRemote, onLogout }) {
  const wide = useWideConsole();
  const [selectedScreen, setScreen] = useState('live');
  // The wide layout always shows the keys, so its side panel opens on the main task instead.
  const screen = wide && selectedScreen === 'live' ? general ? 'graphics' : 'match' : selectedScreen;
  const [graphicsGroup, setGraphicsGroup] = useState('');
  const [sheet, setSheet] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [assets, setAssets] = useState([]);
  const working = useRef(false);
  const { output, obs, online, error: connectionError, seenAt, refresh } = useObsStatus(api);
  const storageKey = `overlay-favorites:${tournament._id}`;
  const [saved, setSaved] = useState(() => { try { const value = JSON.parse(localStorage.getItem(storageKey)); return Array.isArray(value) ? [...new Set(value)] : null; } catch { return null; } });

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, []);
  // Durations are extra detail: advertising keeps working if the library does not load.
  useEffect(() => { let current = true; api('/media').then(data => { if (current && Array.isArray(data)) setAssets(data); }).catch(() => {}); return () => { current = false; }; }, [api]);
  // Keep the device awake while operating; the browser drops the lock when the page is hidden.
  useEffect(() => {
    let lock = null, ended = false;
    const request = async () => { try { if (document.visibilityState === 'visible') { const next = await navigator.wakeLock?.request('screen'); if (ended) next?.release(); else lock = next; } } catch { /* Battery saver may refuse it. */ } };
    request();
    document.addEventListener('visibilitychange', request);
    return () => { ended = true; document.removeEventListener('visibilitychange', request); lock?.release?.().catch(() => {}); };
  }, []);

  const match = snapshot?.match;
  const graphics = snapshot?.graphics || {};
  const layers = { main: liveGraphic(graphics.main, now), temporary: liveGraphic(graphics.temporary, now), lower: liveGraphic(graphics.lowerThird, now) };
  const offline = online === false || apiOnline === false;
  const assigned = output?.tournament?.id === tournament._id && output.tournament.active !== false;
  // Events may also use their own OBS link, which does not depend on the permanent output.
  const live = Boolean(assigned || overlayOnline);
  const locked = Boolean(busy || offline || online === null || !snapshot);
  const homePending = Boolean(obs?.pending || obs?.replay?.pending);
  const confirmed = assigned && output?.stateConfirmed && (snapshot?.revision ?? 0) <= output.seenStateRevision;
  const playback = sponsorPlayback(snapshot?.sponsorDeck, now);
  const replaying = Boolean(obs?.replay?.playingClipId);
  const ready = sponsors.filter(isReady);
  const adVideos = ready.filter(brand => brand.mediaVideo);
  const adLogos = ready.filter(brand => brand.logo?.secureUrl || brand.mediaLogo);
  const undoable = events.find(event => event.reversible !== false && !event.undoneAt);
  const preview = useMemo(() => previewSnapshot(snapshot, selectedCue), [snapshot, selectedCue]);
  const labels = Object.fromEntries(deck.map(item => [item[0], item[1]]));

  const run = async (id, task) => {
    if (working.current) return false;
    working.current = true; setBusy(id); setError('');
    navigator.vibrate?.(12);
    try { return await task(); }
    catch (e) { setError(e.message); return false; }
    finally { working.current = false; setBusy(''); refresh(); }
  };
  const control = (action, extra) => run(action, () => actions.control(action, extra));
  // The server pauses the clock on every correction, so a running clock is started again.
  const setClock = ({ add, total }) => run('clock', async () => {
    const running = Boolean(match?.clock?.running);
    if (!await actions.control(add === undefined ? 'clock_correct' : 'clock_add', { seconds: add === undefined ? total : add })) return false;
    if (running && !await actions.control('clock_start')) { setError('El tiempo se corrigió, pero el reloj quedó en pausa. Pulsa Iniciar.'); return false; }
    return true;
  });
  const post = (url, body, method = 'POST') => api(url, { method, body: JSON.stringify(body) });
  const sendAd = (action, sponsorId) => run(action, async () => { actions.applySnapshot((await post(`/tournaments/${tournament._id}/sponsors/control`, { action, sponsorId })).snapshot); return true; });
  const hideLayer = layer => run(`hide-${layer}`, () => general ? actions.sendBroadcast('hide', { layer }) : actions.control('hide_graphic', { layer: layer === 'temporary' ? 'event' : layer }));
  const sendMedia = (action, slot) => run('media', async () => { actions.applySnapshot((await post(`/tournaments/${tournament._id}/media/control`, { action, slot })).snapshot); return true; });
  const clear = () => run('clear', () => general ? actions.sendBroadcast('clear') : actions.control('clear_graphics'));
  const layerOf = id => {
    if (id.startsWith('scene:')) return Object.keys(layers).find(key => layers[key]?.data?.sceneId === id.slice(6));
    return Object.keys(layers).find(key => layers[key]?.type === id);
  };
  const stateOf = id => {
    if (id === 'scoreboard' ? graphics.scoreboardVisible : layerOf(id)) return live ? 'air' : 'active';
    return selectedCue && (selectedCue.scene ? `scene:${selectedCue.scene.id}` : selectedCue.type) === id ? 'preview' : '';
  };
  const prepare = (item, extra) => {
    const [type, label, layer] = item;
    setError('');
    if (type === 'scoreboard' && graphics.scoreboardVisible) return control('scoreboard', { visible: false });
    if (!extra && layerOf(type)) return hideLayer(layerOf(type));
    const queued = cues.find(cue => cue.type === type);
    if (queued) return selectedCue?.id === queued.id ? actions.removeCue(queued.id) : actions.selectCue(queued.id);
    if (['gol', 'yellow_card', 'red_card', 'rotulo_jugador'].includes(type)) return actions.pick({ type, label, queueItem: item });
    return actions.addCue([type, label, layer], undefined, extra);
  };
  const prepareScene = scene => {
    const layer = layerOf(`scene:${scene.id}`);
    if (layer) return hideLayer(layer);
    return prepare([`scene:${scene.id}`, scene.label, 'scene'], { scene });
  };
  const goal = side => actions.pick({ type: 'gol', label: 'Gol', team: teamOf(match, side)?.id || teamOf(match, side)?._id });
  const prepareCard = (type, side) => actions.pick({ type, label: labels[type], team: teamOf(match, side)?.id || teamOf(match, side)?._id, queueItem: deck.find(item => item[0] === type) });

  const deckPad = type => ({ id: type, label: labels[type], icon: graphicIcons[type] || 'graphics', state: stateOf(type), detail: { air: 'Al aire', active: 'Activo', preview: 'En previa' }[stateOf(type)] || 'Preparar', press: () => prepare(deck.find(item => item[0] === type)) });
  const activeState = on => on ? live ? 'air' : 'active' : '';
  const home = homePending ? 'Esperando a casa…' : null;
  const pads = [
    ...(general ? (snapshot?.broadcast?.scenes || []).map(scene => { const state = stateOf(`scene:${scene.id}`); return { id: `scene:${scene.id}`, label: scene.label, icon: 'graphics', state, detail: !scene.title?.trim() ? 'Falta el texto' : { air: 'Al aire', active: 'Activo', preview: 'En previa' }[state] || 'Preparar', disabled: !scene.title?.trim(), press: () => prepareScene(scene) }; }) : [
      ...['home', 'away'].map(side => ({ id: `goal_${side}`, label: `Gol ${short(teamOf(match, side), side === 'home' ? 'local' : 'visitante')}`, name: side === 'home' ? 'Gol local' : 'Gol visitante', image: teamOf(match, side) && teamCrest(teamOf(match, side)), icon: 'match', detail: 'Pide confirmar', press: () => goal(side) })),
      { id: 'clock', label: match?.clock?.running ? 'Pausar' : 'Iniciar', name: 'Reloj', icon: match?.clock?.running ? 'pause' : 'play', detail: match?.clock?.running ? 'Reloj en marcha' : 'Reloj en pausa', press: () => control(match.clock.running ? 'clock_pause' : 'clock_start') },
      ...deck.map(item => item[0]).filter(type => type !== 'sponsors').map(deckPad),
      { id: 'undo', label: 'Deshacer', icon: 'back', detail: undoable ? undoable.type?.replace(/_/g, ' ') : 'Nada que deshacer', disabled: !undoable, press: () => run('undo', actions.undo) },
    ].map(pad => ({ ...pad, disabled: pad.disabled || !match }))),
    { id: 'logos', label: 'Logos', name: 'Rotar logos', icon: 'replay', state: activeState(playback.active && playback.mode === 'logos'), detail: playback.active && playback.mode === 'logos' ? 'Toca para detener' : `${adLogos.length} marcas`, disabled: !adLogos.length, press: () => sendAd(playback.active && playback.mode === 'logos' ? 'stop' : 'logos') },
    { id: 'ads', label: 'Tanda', name: 'Tanda de anuncios', icon: 'ads', state: activeState(playback.active && playback.mode === 'ads'), detail: playback.active && playback.mode === 'ads' ? `Quedan ${playback.remaining} s` : `${adVideos.length} videos`, disabled: !adVideos.length || (playback.active && playback.mode === 'ads'), press: () => sendAd('ads') },
    { id: 'stop_ads', label: 'Quitar pauta', name: 'Ocultar publicidad', icon: 'back', detail: 'Detiene la publicidad', disabled: !playback.active, press: () => sendAd('stop') },
    { id: 'replay_save', label: 'Guardar', name: 'Guardar jugada', icon: 'save', detail: home || (obs?.replay?.bufferActive ? 'Jugada' : 'Captura detenida'), disabled: !assigned || homePending || !obs?.connected || !obs?.replay?.bufferActive || replaying, press: () => run('replay_save', () => post('/obs/replay/control', { action: 'save', tournamentId: tournament._id })) },
    { id: 'replay_stop', label: 'Al directo', name: 'Volver al directo', icon: 'back', detail: home || 'Sale de repetición', disabled: homePending || !obs?.connected || !replaying, press: () => stopReplay() },
    { id: 'mute', label: obs?.muted ? 'Activar' : 'Silenciar', name: 'Silenciar campo', icon: 'audio', state: obs?.muted ? 'warn' : '', detail: home || (obs?.muted ? 'Campo silenciado' : obs?.outputPercent !== undefined ? `Campo ${obs.outputPercent} %` : 'Audio del campo'), disabled: homePending || !obs?.connected || obs?.sourceAvailable === false, press: () => run('mute', () => post('/obs/audio', { muted: !obs.muted }, 'PATCH')) },
    { id: 'obs_scenes', label: 'Escenas', name: 'Escenas de OBS', icon: 'capture', detail: home || obs?.scenes?.current || 'Abrir', always: true, press: () => setScreen('replay') },
    { id: 'clear', label: 'Limpiar', name: 'Limpiar gráficos', icon: 'clear', hold: clear, question: general ? '¿Limpiar toda la salida?' : '¿Limpiar los gráficos?' },
    { id: 'graphics', label: 'Gráficos', icon: 'graphics', detail: 'Abrir', always: true, press: () => setScreen('graphics') },
    { id: 'output', label: 'Salida', name: 'Ver salida', icon: 'output', detail: 'Ampliar', always: true, press: () => setSheet('zoom') },
  ];
  const stopReplay = () => run('replay_stop', () => post('/obs/replay/control', { action: 'stop', tournamentId: tournament._id }));
  const defaults = general ? [...(snapshot?.broadcast?.scenes || []).slice(0, 6).map(scene => `scene:${scene.id}`), 'logos', 'ads', 'replay_save', 'mute', 'stop_ads', 'clear'] : sportsPads;
  const chosen = (saved || defaults).filter(id => pads.some(pad => pad.id === id)).slice(0, maxPads);
  const choose = next => { setSaved(next); try { if (next) localStorage.setItem(storageKey, JSON.stringify(next)); else localStorage.removeItem(storageKey); } catch { /* This session still works. */ } };

  const airItems = Object.entries(layers).filter(([, graphic]) => graphic).map(([layer, graphic]) => ({ key: layer, label: labels[graphic.type] || { presentacion: 'Presentación', descanso: 'Medio tiempo', resultado_final: 'Resultado final' }[graphic.type] || graphic.data?.title || graphic.type.replace(/_/g, ' '), remove: () => hideLayer(layer) }));
  const airNames = [!general && graphics.scoreboardVisible && 'Marcador', ...airItems.map(item => item.label), playback.active && `Pauta: ${playback.item.name}`, ...Object.values(snapshot?.mediaLayers || {}).filter(layer => mediaOnAir(layer, now)).map(layer => layer.name)].filter(Boolean);
  const airLabel = airNames.length > 1 ? `${airNames.length} capas` : airNames[0] || 'Limpio';
  const warning = cueWarning(selectedCue, { adActive: playback.active });
  const status = offline ? ['warn', 'Reconectando'] : online === null ? ['idle', 'Conectando'] : obs?.connected ? ['ready', 'OBS en línea'] : ['warn', 'OBS sin conexión'];
  const signal = offline ? '' : !output ? '' : assigned ? output.connected ? confirmed ? 'Overlay confirmado' : 'Overlay actualizando' : 'Enlace fijo sin señal' : live ? 'Enlace propio activo' : 'No asignado a OBS';
  const nav = [['live', 'Vivo', 'output'], ...(general ? [] : [['match', 'Partido', 'match']]), ['graphics', 'Gráficos', 'graphics'], ['ads', 'Publicidad', 'ads'], ['replay', 'OBS', 'capture']].filter(([key]) => !wide || key !== 'live');
  const assign = () => run('assign', async () => { await post('/obs/output/event', { tournamentId: tournament._id, expectedRevision: output.revision }, 'PUT'); setSheet(''); return true; });
  const go = next => { setScreen(next); setError(''); };
  const adsLength = adVideos.map(brand => assets.find(item => item._id === brand.mediaVideo)?.duration);
  const adsTotal = adsLength.length && adsLength.every(value => value > 0) ? Math.round(adsLength.reduce((sum, value) => sum + value, 0)) : 0;
  const showTake = wide || (screen !== 'ads' && screen !== 'replay' && (screen !== 'match' || selectedCue));
  // With a keyboard, Space stays assigned to the clock even after clicking a key.
  const onKeyDown = event => { if (!wide && [' ', 'Enter'].includes(event.key) && event.target.closest('button,input,select')) event.stopPropagation(); };

  const teamLabel = (side, fallback) => wide ? teamOf(match, side)?.shortName || teamOf(match, side)?.name || fallback : short(teamOf(match, side), fallback);

  const header = <header className="c-head">{wide && <button type="button" className="c-back" onClick={() => onNavigate('events')}>← Eventos</button>}<div><h1>{tournament.name}</h1>{signal && <small>{signal}</small>}</div><span className={`c-status is-${status[0]}`} role="status">{status[1]}</span>{wide && <button type="button" onClick={() => onNavigate('setup')}>Configurar evento</button>}<button type="button" className="c-quiet" aria-label="Más opciones" onClick={() => setSheet('more')}>⋯</button></header>;
  const side = <div className="c-side">
    {(wide || ['live', 'graphics'].includes(screen)) && <div className="c-monitors"><Monitor kind="preview" label={selectedCue?.label} snapshot={preview} empty="Elige un gráfico" onOpen={() => setSheet('zoom')} /><Monitor kind="program" live={live} label={snapshot ? wide ? airNames.join(', ') || 'Limpio' : airLabel : ''} snapshot={snapshot} empty="Esperando estado" onOpen={() => setSheet('zoom')} /></div>}
    {!wide && !['live', 'graphics', 'ads'].includes(screen) && <div className={`c-air ${live && airNames.length ? 'is-air' : ''}`}><b>{live ? 'Al aire' : 'Sin salida'}</b><span>{airNames.join(', ') || 'Limpio'}</span></div>}
    {match && (wide || screen !== 'match') && <button type="button" className="c-score" aria-label={`Abrir partido. ${teamOf(match, 'home')?.name || 'Local'} ${match.score?.home || 0}, ${teamOf(match, 'away')?.name || 'Visitante'} ${match.score?.away || 0}`} onClick={() => go('match')}>
      {teamOf(match, 'home') && <img src={teamCrest(teamOf(match, 'home'))} alt="" />}<span>{teamLabel('home', 'LOC')}</span><strong>{match.score?.home || 0} - {match.score?.away || 0}</strong><span>{teamLabel('away', 'VIS')}</span>{teamOf(match, 'away') && <img src={teamCrest(teamOf(match, 'away'))} alt="" />}
      <time>{clockText(match.clock, now)}<small>{match.clock?.running ? match.clock?.period : 'En pausa'}</small></time></button>}
  </div>;
  const alerts = <div className="c-alerts">
    {offline && <section className="c-alert" role="alert"><strong>Sin conexión con la web</strong><p>OBS conserva lo último que recibió. Las teclas se activan al reconectar y no se reenvía ninguna orden.{seenAt ? ` Última respuesta hace ${Math.max(0, Math.round((now - seenAt) / 1000))} s.` : ''}</p>{connectionError && <p>{connectionError}</p>}<button type="button" onClick={refresh}>Reintentar ahora</button></section>}
    {replaying && <section className="c-alert is-air" role="status"><strong>Repetición al aire</strong><button type="button" className="c-commit" disabled={locked || homePending} onClick={stopReplay}>Volver al directo</button></section>}
    {!offline && output && !assigned && <section className="c-alert is-info"><p>OBS muestra <b>{output.tournament?.name || 'ningún evento'}</b>. Abrir este evento no cambia la salida.</p><button type="button" disabled={locked} onClick={() => output.tournament ? setSheet('assign') : assign()}>Enviar a OBS</button></section>}
  </div>;
  const keys = <><h2 className="c-sr">Teclas</h2><div className="c-grid is-pads">{chosen.map(id => pads.find(pad => pad.id === id)).map(({ id, name, press, hold, always, disabled, question, ...pad }) => hold
    ? <HoldPad key={id} {...pad} question={question} disabled={locked || disabled} onHold={hold} />
    : <Pad key={id} {...pad} detail={busy === id ? 'Enviando…' : pad.detail} disabled={!always && (locked || disabled)} onClick={press} />)}</div>{!chosen.length && <p className="c-empty">Elige tus teclas en «Más → Editar teclas».</p>}</>;
  const adButtons = <><button type="button" aria-pressed={playback.mode === 'logos'} disabled={locked || !adLogos.length} onClick={() => sendAd('logos')}>Rotar {adLogos.length} {adLogos.length === 1 ? 'logo' : 'logos'}</button><button type="button" disabled={locked || !adVideos.length} onClick={() => sendAd('ads')}>Tanda, {adVideos.length} {adVideos.length === 1 ? 'video' : 'videos'}{adsTotal ? ` ${Math.floor(adsTotal / 60)}:${String(adsTotal % 60).padStart(2, '0')}` : ''}</button></>;
  const history = <section aria-label="Acciones recientes"><h2 className="c-title">Acciones recientes <button type="button" disabled={locked || !undoable} onClick={() => run('undo', actions.undo)}>Deshacer</button></h2>
    {events.length ? <ul className="c-history">{events.slice(0, 7).map(event => <li key={event._id}><span>{event.type?.replace(/_/g, ' ')}{event.undoneAt ? ' (deshecho)' : ''}</span><b>{event.minute ?? 0}′</b></li>)}</ul> : <p className="c-hint">Aún no hay acciones en este partido.</p>}
    <p className="c-keys" aria-label="Atajos de teclado">{shortcuts.map(([key, label]) => <span key={key}><kbd>{key}</kbd> {label}</span>)}</p></section>;
  const body = <main className="c-body" key={screen}>
    {screen === 'live' && keys}
    {screen === 'match' && <><ConsoleMatch snapshot={snapshot} now={now} locked={locked} control={control} setClock={setClock} onGoal={goal} onCard={prepareCard} stats={stats} />{wide && match && history}</>}
    {screen === 'graphics' && <ConsoleGraphics general={general} snapshot={snapshot} now={now} locked={locked || (!general && !match)} deck={deck} stateOf={stateOf} prepare={prepare} prepareScene={prepareScene} cues={cues} selectedCue={selectedCue} actions={{ ...actions, control, clear }} airItems={airItems} api={api} onMedia={sendMedia} onConfigure={() => onConfigure('media')} group={graphicsGroup} onGroup={setGraphicsGroup} />}
    {screen === 'ads' && <>{wide && <div className="c-row">{adButtons}</div>}<ConsoleAds tournament={tournament} sponsors={sponsors} loading={sponsorsLoading} playback={playback} obs={obs} live={live} locked={locked} api={api} run={run} onChanged={onReload} sendAd={sendAd} assets={assets} onConfigure={() => onConfigure('sponsors')} /></>}
    {screen === 'replay' && <><ConsoleScenes obs={obs} busy={busy} locked={locked || homePending} replaying={replaying} onSelect={sceneName => run(`obs:${sceneName}`, () => post('/obs/scene', { sceneName }))} /><div className="c-home">{replayPanel}{audioPanel}</div></>}
  </main>;
  const footer = <footer className="c-foot">
    {showTake && <><div className="c-next"><strong>{selectedCue?.data?.playerName ? `${selectedCue.label}, ${selectedCue.data.playerName}` : selectedCue?.label || 'Nada en previa'}</strong><small className={warning ? 'is-warn' : ''}>{selectedCue ? warning || `En previa, ${selectedCue.duration ? `${selectedCue.duration} segundos` : 'hasta retirarlo'}` : 'Prepara un gráfico para emitirlo'}</small></div><button type="button" className="c-commit c-take" disabled={locked || !selectedCue || (!general && !match)} onClick={() => run('take', actions.takeCue)}>{busy === 'take' ? 'Enviando…' : 'Emitir'}</button></>}
    {!wide && screen === 'match' && !selectedCue && <button type="button" disabled={locked || !undoable} onClick={() => run('undo', actions.undo)}>{undoable ? `Deshacer ${undoable.type?.replace(/_/g, ' ') || 'última acción'}` : 'Nada que deshacer'}</button>}
    {!wide && screen === 'ads' && adButtons}
  </footer>;
  const navigation = <nav className="c-nav" aria-label="Consola">{nav.map(([key, label, icon]) => <button type="button" key={key} aria-current={screen === key ? 'page' : undefined} onClick={() => go(key)}><ControlIcon name={icon} /><span>{label}</span>{key === 'ads' && playback.active && <i aria-label="Publicidad activa" />}</button>)}</nav>;

  return <div className={`console ${wide ? 'is-wide' : ''}`} data-screen={screen} data-offline={offline || undefined} onKeyDown={onKeyDown}>
    {error ? <p className="c-toast c-error" role="alert"><span>{error}</span><button type="button" aria-label="Cerrar aviso" onClick={() => setError('')}>×</button></p> : notice && <p className="c-toast c-notice" role="status">{notice}</p>}
    {header}
    {wide ? <>{alerts}<div className="c-stage">{side}<div className="c-pads">{keys}</div>{footer}</div><div className="c-panel">{navigation}{body}</div></>
      : <>{side}<div className="c-main">{alerts}{body}</div>{footer}{navigation}</>}
    {sheet === 'assign' && <Sheet title="Cambiar el evento en OBS" subtitle={`La salida pasará de ${output?.tournament?.name} a ${tournament.name}.`} onClose={() => setSheet('')}>{error && <p className="c-error" role="alert">{error}</p>}<button type="button" className="c-commit" disabled={locked} onClick={assign}>Confirmar cambio de evento</button></Sheet>}
    {sheet === 'pads' && <Sheet title="Editar teclas" subtitle={`${chosen.length} de ${maxPads}. Se guardan en este dispositivo para este evento.`} onClose={() => setSheet('')}><div className="c-choices">{pads.map(pad => <label key={pad.id}><input type="checkbox" checked={chosen.includes(pad.id)} disabled={!chosen.includes(pad.id) && chosen.length >= maxPads} onChange={() => choose(chosen.includes(pad.id) ? chosen.filter(id => id !== pad.id) : [...chosen, pad.id])} />{pad.name || pad.label}</label>)}</div><button type="button" onClick={() => choose(null)}>Restablecer teclas</button></Sheet>}
    {sheet === 'zoom' && <Sheet title="Previa y salida" subtitle="Solo gráficos. El video y el sonido se supervisan en OBS." onClose={() => setSheet('')}><div className="c-zoom"><Monitor kind="preview" label={selectedCue?.label} snapshot={preview} empty="Nada en previa" /><Monitor kind="program" live={live} label={airLabel} snapshot={snapshot} empty="Esperando estado" /></div></Sheet>}
    {sheet === 'more' && <Sheet title="Más opciones" onClose={() => setSheet('')}>
      <label className="c-field">Evento que preparas<select value={tournament._id} onChange={event => onSelectEvent(event.target.value)}>{tournaments.map(item => <option key={item._id} value={item._id}>{item.name} {item.season}</option>)}</select></label>
      <div className="c-links"><button type="button" onClick={() => setSheet('pads')}>Editar teclas</button><button type="button" onClick={() => setSheet('zoom')}>Ver salida de OBS</button><button type="button" onClick={() => onNavigate('setup')}>Configurar evento</button><button type="button" onClick={() => onNavigate('events')}>Eventos</button><button type="button" onClick={() => onNavigate('sponsors')}>Auspiciantes</button><button type="button" onClick={() => onNavigate('teams')}>Equipos</button><button type="button" onClick={onCopyOutput}>Copiar enlace fijo de OBS</button><button type="button" onClick={() => onConfigure('output')}>Salida y conexión</button><button type="button" onClick={onCopyRemote}>Regenerar enlace remoto</button><button type="button" onClick={onLogout}>Cerrar sesión</button></div>
      {createdLink && <label className="c-field">Enlace permanente de OBS<input readOnly value={createdLink} onFocus={event => event.target.select()} /></label>}
      {notice && <p className="c-notice" role="status">{notice}</p>}
    </Sheet>}
  </div>;
}
