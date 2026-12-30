import { useEffect, useRef } from 'react';

export const screenTracks = { presentacion: 'inicio', descanso: 'medio-tiempo', resultado_final: 'final' };
const VOLUME = 0.5, FADE_MS = 1200, STEP_MS = 50;

// Outside the graphic on purpose: the music fades out after the screen is gone.
export default function ScreenMusic({ graphic, enabled, paused = false }) {
  const track = enabled ? screenTracks[graphic?.type] : undefined;
  const startedAt = graphic?.activatedAt;
  const players = useRef({});
  useEffect(() => {
    if (!enabled) return;
    // Loaded ahead so the music starts with the screen.
    for (const name of Object.values(screenTracks)) {
      if (players.current[name]) continue;
      const audio = new Audio(`/media/music/${name}.ogg`);
      Object.assign(audio, { loop: true, preload: 'auto', volume: 0 });
      players.current[name] = audio;
    }
  }, [enabled]);
  useEffect(() => {
    const audio = track && players.current[track];
    if (!audio) return undefined;
    // Reloading OBS resumes at the same point instead of starting over.
    const place = () => {
      const elapsed = (Date.now() - new Date(startedAt).getTime()) / 1000;
      audio.currentTime = elapsed > 2 && audio.duration > 0 ? elapsed % audio.duration : 0;
    };
    if (audio.readyState > 0) { place(); return undefined; }
    audio.addEventListener('loadedmetadata', place, { once: true });
    return () => audio.removeEventListener('loadedmetadata', place);
  }, [track, startedAt]);
  useEffect(() => {
    const all = players.current;
    const wanted = paused ? undefined : track;
    if (wanted) all[wanted]?.play()?.catch(() => { /* A normal browser may ask for a click first; OBS does not. */ });
    const timer = setInterval(() => {
      let settled = true;
      for (const [name, audio] of Object.entries(all)) {
        const target = name === wanted ? VOLUME : 0, step = VOLUME * STEP_MS / FADE_MS;
        if (audio.volume === target) { if (!target && !audio.paused) audio.pause(); continue; }
        settled = false;
        audio.volume = audio.volume < target ? Math.min(target, audio.volume + step) : Math.max(target, audio.volume - step);
      }
      if (settled) clearInterval(timer);
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [track, paused, startedAt]);
  useEffect(() => () => { Object.values(players.current).forEach(audio => audio.pause()); players.current = {}; }, []);
  return null;
}
