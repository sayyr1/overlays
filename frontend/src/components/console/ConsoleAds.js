import React, { useState } from 'react';
import { formatTime } from '../../utils/matchClock';
import ControlIcon from '../overlay/ControlIcon';
import { Segments } from './ConsoleParts';

// Cloudinary renders a still of the video when it is requested as an image.
export const videoStill = url => /\/video\/upload\//.test(url || '') ? url.replace('/video/upload/', '/video/upload/so_1,w_320,h_180,c_fill/').replace(/\.\w+(\?.*)?$/, '.jpg') : '';
export const isReady = brand => brand.active !== false && brand.confirmed !== false;
const hasLogo = brand => Boolean(brand.logo?.secureUrl || brand.mediaLogo);
const pieces = { video: 'video', motion: 'animación', logo: 'logo' };
const emit = { video: 'Emitir anuncio de', motion: 'Emitir animación de', logo: 'Mostrar logo de' };
const hasDetails = brand => ['headline', 'description', 'location', 'phone', 'url'].some(field => brand[field]);

function Thumb({ sources, name, badge }) {
  const [failed, setFailed] = useState(0);
  const source = sources.filter(Boolean)[failed];
  return <span className="c-thumb">{source ? <img src={source} alt="" loading="lazy" onError={() => setFailed(failed + 1)} /> : <span>{name.slice(0, 2).toUpperCase()}</span>}{badge && <b>{badge}</b>}</span>;
}

export default function ConsoleAds({ tournament, sponsors, loading, playback, obs, live, locked, api, run, onChanged, sendAd, assets, onConfigure }) {
  const [kind, setKind] = useState(null);
  const videos = sponsors.filter(brand => brand.mediaVideo);
  const motions = sponsors.filter(brand => brand.mediaMotion);
  const logos = sponsors.filter(hasLogo);
  const current = kind || (videos.length ? 'video' : 'logo');
  const list = { video: videos, motion: motions, logo: logos }[current];
  const asset = id => assets.find(item => item._id === id);
  const item = playback.active ? playback.item : null;
  const itemBrand = item && sponsors.find(brand => brand._id === item.sponsorId);
  const toggle = brand => run(`brand-${brand._id}`, async () => {
    await api(`/tournaments/${tournament._id}/sponsors/${brand._id}`, { method: 'PUT', body: JSON.stringify({ active: brand.active === false }) });
    await onChanged();
  });
  return <>
    <section className={`c-ad-now ${item ? live ? 'is-air' : 'is-active' : ''}`} aria-label="Publicidad actual">{item ? <>
      <div className="c-ad-main"><Thumb key={item.id} name={item.name} sources={item.kind === 'logo' ? [item.secureUrl] : [videoStill(item.secureUrl), itemBrand?.logo?.secureUrl]} />
        <span><b>{live ? 'Al aire' : 'Activa sin salida'}, {pieces[item.kind]} {playback.index + 1} de {playback.count}</b><strong>{item.name}</strong></span><time>{formatTime(playback.remaining)}</time></div>
      <div className="c-progress" role="progressbar" aria-label="Avance de la pieza" aria-valuemin={0} aria-valuemax={Math.round(item.duration)} aria-valuenow={Math.max(0, Math.round(item.duration - playback.remaining))}><i style={{ width: `${Math.min(100, Math.max(0, (1 - playback.remaining / item.duration) * 100))}%` }} /></div>
      <div className="c-ad-foot"><span>{item.kind === 'video' && !item.muted ? obs?.ducking ? `Con audio. Campo al ${obs.outputPercent} %.` : 'Con audio.' : 'Sin audio.'}{playback.mode === 'ads' && playback.logosRunning ? ' Después siguen los logos.' : ''}</span><button type="button" className="c-commit" disabled={locked} onClick={() => sendAd('stop')}>Detener</button></div>
    </> : <p>Sin publicidad al aire</p>}</section>
    <div className="c-row is-tabs"><Segments label="Tipo de pieza" options={[['video', `Videos (${videos.length})`], ...(motions.length ? [['motion', `Animaciones (${motions.length})`]] : []), ['logo', `Logos (${logos.length})`]]} value={current} onChange={setKind} /><button type="button" onClick={onConfigure}>Pauta</button></div>
    {loading ? <p className="c-hint" role="status">Cargando auspiciantes…</p> : !list.length && <p className="c-empty">{sponsors.length ? 'Ninguna marca de este evento tiene esta pieza.' : 'Este evento no tiene auspiciantes. Agrégalos en Pauta.'}</p>}
    {!loading && list.map(brand => {
      const video = current === 'logo' ? null : asset(current === 'video' ? brand.mediaVideo : brand.mediaMotion);
      const onAir = item?.sponsorId === brand._id && item.kind === current;
      const ready = isReady(brand);
      const logo = brand.logo?.secureUrl || asset(brand.mediaLogo)?.secureUrl;
      return <article className={`c-brand ${onAir ? live ? 'is-air' : 'is-active' : ''} ${ready ? '' : 'is-off'}`} key={brand._id}>
        <Thumb key={`${current}-${video?.secureUrl || logo}`} name={brand.name} badge={video?.duration ? formatTime(video.duration) : ''} sources={current === 'logo' ? [logo] : [videoStill(video?.secureUrl), logo]} />
        <span className="c-brand-copy"><strong>{brand.name}</strong><small>{brand.confirmed === false ? 'Sin confirmar' : brand.active === false ? 'Fuera de pauta' : current === 'motion' ? 'Sin audio' : current === 'video' ? brand.videoMuted ? 'Sin audio' : 'Con audio' : `${brand.durationSeconds || 10} s${hasDetails(brand) ? '' : ', solo logo y nombre'}`}</small></span>
        <button type="button" role="switch" aria-checked={ready} aria-label={`${brand.name} en pauta`} className="c-switch" disabled={locked || brand.confirmed === false} onClick={() => toggle(brand)}><i /></button>
        <button type="button" className="c-play" aria-label={`${emit[current]} ${brand.name}`} disabled={locked || !ready} onClick={() => sendAd(`manual_${current}`, brand._id)}><ControlIcon name="play" /></button>
      </article>;
    })}
    {!loading && list.length > 0 && <p className="c-hint">El interruptor cambia la próxima rotación o tanda, no la que ya está en curso.{current === 'logo' && list.some(brand => !hasDetails(brand)) ? ' El titular, el mensaje y el contacto de cada marca se completan en Auspiciantes.' : ''}</p>}
  </>;
}
