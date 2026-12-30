// A panel left open in a hidden tab stops asking; it catches up as soon as it is seen again.
// Never use it in the overlay: OBS may report its browser source as hidden while on air.
export default function pollWhileVisible(refresh, ms) {
  const tick = () => { if (!document.hidden) refresh(); };
  const timer = setInterval(tick, ms);
  document.addEventListener('visibilitychange', tick);
  return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
}
