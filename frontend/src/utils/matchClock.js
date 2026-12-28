export const clockSeconds = (clock, now) =>
  (clock?.elapsedSeconds || 0) +
  (clock?.running && clock?.startedAt
    ? Math.max(0, Math.floor((now - new Date(clock.startedAt).getTime()) / 1000))
    : 0);
export const formatTime = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
export const clockText = (clock, now) => formatTime(clockSeconds(clock, now));
