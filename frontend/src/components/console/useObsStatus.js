import { useCallback, useEffect, useRef, useState } from 'react';
import pollWhileVisible from '../../utils/pollWhileVisible';

export default function useObsStatus(api) {
  const [state, setState] = useState({ output: null, obs: null, online: null, error: '', seenAt: null });
  const operation = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++operation.current;
    try {
      const [output, obs] = await Promise.all([api('/obs/output'), api('/obs/audio')]);
      if (version === operation.current) setState({ output, obs, online: true, error: '', seenAt: Date.now() });
    } catch (e) {
      if (version === operation.current) setState(previous => ({ ...previous, online: false, error: e.message }));
    }
  }, [api]);
  useEffect(() => {
    refresh();
    const stop = pollWhileVisible(refresh, 3000);
    return () => { stop(); operation.current += 1; };
  }, [refresh]);
  return { ...state, refresh };
}
