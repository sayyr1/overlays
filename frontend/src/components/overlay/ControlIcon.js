import React from 'react';

const paths = {
  versus: <><path d="M3 5h7v7c0 4-2 6-3.5 7C5 18 3 16 3 12Zm11 0h7v7c0 4-2 6-3.5 7-1.5-1-3.5-3-3.5-7Z" /></>,
  second: <><circle cx="12" cy="13" r="8" /><path d="M9 2h6m-5 9a2 2 0 1 1 3.5 1.5L10 16h4" /></>,
  flag: <><path d="M5 21V4h14v10H5" /><path d="M5 9h14M10 4v10m4.5-10v10" /></>,
  scoreboard: <><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M12 6v12M6 10l1.5-1v6m8-6h2.5v2.5h-2.5V15H18" /></>,
  cardYellow: <rect x="7" y="3.5" width="10" height="17" rx="1.5" fill="#f4cf3a" stroke="none" />,
  cardRed: <rect x="7" y="3.5" width="10" height="17" rx="1.5" fill="#ff5a4f" stroke="none" />,
  var: <><rect x="2.5" y="5" width="19" height="13" rx="2" /><path d="m6 9 1.8 5L9.5 9m1.5 5 1.5-5 1.5 5m2 0V9h1.5a1.4 1.4 0 0 1 0 2.8H16m1.5 0L19 14M9 21h6" /></>,
  notice: <><path d="M4 5h16v11h-9l-4 4v-4H4Z" /><path d="M12 8v3m0 2.5v.1" /></>,
  person: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.5-4 3-6 7-6s6.5 2 7 6" /></>,
  lineup: <><circle cx="12" cy="5" r="1.8" /><circle cx="6" cy="11" r="1.8" /><circle cx="18" cy="11" r="1.8" /><circle cx="8.5" cy="18" r="1.8" /><circle cx="15.5" cy="18" r="1.8" /><circle cx="12" cy="11" r="1.8" /></>,
  stats: <path d="M5 20v-7m7 7V4m7 16V9" />,
  whistle: <><circle cx="9" cy="14" r="5.5" /><path d="M9 8.5h12v3.5h-6.8M12 5V3m4 2.5L17.5 4" /></>,
  favorites: <path d="m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" />,
  audio: <><path d="M4 9h4l5-4v14l-5-4H4Z" /><path d="M17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></>,
  save: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 16v4h16v-4" /></>,
  play: <path d="m9 5 11 7-11 7Z" />,
  back: <><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12h-3" /></>,
  capture: <><rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="12" r="4" /></>,
  match: <><circle cx="12" cy="12" r="9" /><path d="m12 7 5 4-2 6H9l-2-6Zm0-4v4m9 3-4 1m-1 8-1-2m-7 2 1-2m-6-7 4 1" /></>,
  graphics: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M7 9h10M7 13h6M7 17h4" /></>,
  ads: <><path d="m4 9 13-5v16L4 15Zm13 0h3v6h-3M7 16l2 5" /></>,
  replay: <><path d="M4 9a8 8 0 1 1 0 7M4 3v6h6" /><path d="m11 9 5 3-5 3Z" /></>,
  pause: <path d="M8 5v14m8-14v14" />,
  clear: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  events: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4m8-4v4" /></>,
  teams: <path d="M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6Z" />,
  settings: <><path d="M4 7h9m5 0h2M4 17h2m5 0h9" /><circle cx="15.5" cy="7" r="2.5" /><circle cx="8.5" cy="17" r="2.5" /></>,
  theme: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18M12 8h8M12 13h9M12 18h6" /></>,
  link: <path d="m10 14 4-4M8 11l-3 3a4 4 0 0 0 5 5l3-3m3-3 3-3a4 4 0 0 0-5-5l-3 3" />,
  exit: <path d="M10 4H5v16h5m4-4 4-4-4-4m4 4H9" />,
  output: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></>,
};
export default function ControlIcon({ name }) {
  return <svg className="control-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.graphics}</svg>;
}
