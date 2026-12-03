import { afterEach, describe, expect, it } from 'vitest';
import { edgeMember, routeOpen, secretMatches } from './edition';

describe('Novaverse edition', () => {
  afterEach(() => { delete process.env.NOVA_EDGE_SECRET; });

  it('opens only the named routes', () => {
    for (const p of ['/api/quests/today', '/api/habits', '/api/settings', '/api/settings/', '/api/auth/me']) {
      expect(routeOpen('GET', p), p).toBe(true);
    }
    for (const p of [
      '/api/transactions', '/api/budgets', '/api/media', '/api/gifts/crew', '/api/admin/users', '/api/apikeys', '/api/v1/quests',
      '/api/ingest/health-connect', '/api/auth/login', '/api/auth/demo', '/api/auth/sso', '/api/hub/summary',
      '/api/settings/models', '/api/settings/ingest-token', '/API/Settings/Models', '/api/settings/%6dodels', '/api//settings//models',
      '/api/steam/games/440/add-to-media', '/api/questsx', '/', '/%E0%A4%A',
    ]) expect(routeOpen('GET', p), p).toBe(false);
    expect(routeOpen('PUT', '/api/auth/me')).toBe(false);
  });

  it('believes identity headers only with the edge secret', () => {
    const h = { 'x-nova-user-id': '7', 'x-nova-user-name': 'Ana%20B', 'x-edge-proof': 'a-long-edge-secret' };
    expect(edgeMember(h)).toBeNull(); // secret unset
    process.env.NOVA_EDGE_SECRET = 'a-long-edge-secret';
    expect(edgeMember(h)).toEqual({ id: '7', name: 'Ana B' });
    expect(edgeMember({ ...h, 'x-edge-proof': 'wrong' })).toBeNull();
    expect(edgeMember({ ...h, 'x-edge-proof': undefined })).toBeNull();
    expect(edgeMember({ ...h, 'x-nova-user-id': '7@x' })).toBeNull();
    expect(secretMatches('', '')).toBe(false);
  });
});
