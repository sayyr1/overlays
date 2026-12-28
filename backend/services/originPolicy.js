const localOrigins = ['http://localhost:3000', 'http://localhost:5000', 'http://127.0.0.1:3000', 'http://127.0.0.1:5000'];
const isPrivateDevelopmentOrigin = url => {
  if (!['http:', 'https:'].includes(url.protocol) || !['3000', '5000', ''].includes(url.port)) return false;
  const host = url.hostname;
  return /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) || /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host);
};

// Limits which web pages may use the admin session. It never looks at the
// visitor's IP: the app's own site works from any network.
export const createOriginPolicy = (env = process.env) => {
  const production = Boolean(env.VERCEL);
  const configured = [env.APP_BASE_URL, env.FRONTEND_URL, ...String(env.CORS_ORIGINS || '').split(',')].map(value => String(value || '').trim().replace(/\/+$/, '')).filter(Boolean);
  const allowed = new Set([...localOrigins, ...configured, ...(env.VERCEL_URL ? [`https://${env.VERCEL_URL}`] : [])]);
  return (origin, headers = {}) => {
    if (!origin || allowed.has(origin)) return true;
    try {
      const url = new URL(origin);
      if (!production) return isPrivateDevelopmentOrigin(url);
      return url.protocol === 'https:' && [headers.host, headers['x-forwarded-host']].includes(url.host);
    } catch { return false; }
  };
};
