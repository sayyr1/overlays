import test from 'node:test';
import assert from 'node:assert/strict';
import { createOriginPolicy } from '../services/originPolicy.js';

test('production accepts its own site and configured domains, never other vercel.app sites', () => {
  const allowed = createOriginPolicy({ VERCEL: '1', VERCEL_URL: 'app-abc123.vercel.app', CORS_ORIGINS: 'https://panel.example.com/' });
  const headers = { host: 'mi-app.vercel.app' };
  assert.equal(allowed('https://mi-app.vercel.app', headers), true);
  assert.equal(allowed('https://mi-app.vercel.app', { host: 'interno', 'x-forwarded-host': 'mi-app.vercel.app' }), true);
  assert.equal(allowed('https://app-abc123.vercel.app', headers), true);
  assert.equal(allowed('https://panel.example.com', headers), true);
  assert.equal(allowed(undefined, headers), true, 'the OBS bridge sends no Origin');
  for (const origin of ['https://sitio-ajeno.vercel.app', 'http://mi-app.vercel.app', 'https://mi-app.vercel.app.evil.example', 'http://192.168.1.5:3000', 'null']) assert.equal(allowed(origin, headers), false, origin);
});
test('local development keeps accepting phones on the private network', () => {
  const allowed = createOriginPolicy({});
  assert.equal(allowed('http://192.168.1.5:3000'), true);
  assert.equal(allowed('https://sitio-ajeno.vercel.app'), false);
});
