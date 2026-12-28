const replayScene = name => String(name).startsWith('WEB_REPLAY_');

// OBS lists scenes bottom to top; the panel shows them as the operator sees them.
export async function sceneReport(call, error = '') {
  const { scenes, currentProgramSceneName } = await call('GetSceneList');
  return {
    current: replayScene(currentProgramSceneName) ? '' : currentProgramSceneName || '',
    list: scenes.map(scene => scene.sceneName).filter(name => !replayScene(name)).reverse(),
    error,
  };
}

export function cleanSceneReport(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.list)) return undefined;
  const list = input.list.filter(name => typeof name === 'string' && name && name.length <= 200).slice(0, 100);
  return { current: list.includes(input.current) ? input.current : '', list, error: String(input.error || '').slice(0, 400) };
}
