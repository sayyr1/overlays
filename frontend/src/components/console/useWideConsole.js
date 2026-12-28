import { useEffect, useState } from 'react';

// Room for monitors, keys and a task panel at once. Anything smaller shows one task at a time.
const query = '(min-width: 1000px) and (min-height: 501px)';
const matches = () => window.matchMedia ? Boolean(window.matchMedia(query)?.matches) : true;

export default function useWideConsole() {
  const [wide, setWide] = useState(matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return undefined;
    const update = () => setWide(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return wide;
}
