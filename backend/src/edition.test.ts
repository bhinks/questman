import { afterEach, describe, expect, it } from 'vitest';
import { edgeMember, routeOpen, secretMatches, siteAdminOnly } from './edition';

describe('Novaverse edition', () => {
  afterEach(() => { delete process.env.NOVA_EDGE_SECRET; });

  it('opens only the named routes', () => {
    for (const p of ['/api/quests/today', '/api/habits', '/api/settings', '/api/settings/', '/api/auth/me', '/api/v1/tasks', '/api/v1/today',
      '/api/media', '/api/media/pace', '/api/media/import', '/api/v1/media', '/api/steam/games/440/add-to-media']) {
      expect(routeOpen('GET', p), p).toBe(true);
    }
    for (const p of [
      '/api/transactions', '/api/budgets', '/api/mediax', '/api/gifts/crew', '/api/admin/users', '/api/v1', '/api/v1/quests',
      '/api/ingest/health-connect', '/api/auth/login', '/api/auth/demo', '/api/auth/sso', '/api/hub/summary',
      '/api/settings/models', '/api/settings/ingest-token', '/API/Settings/Models', '/api/settings/%6dodels', '/api//settings//models',
      '/api/v1/mediax', '/api/questsx', '/', '/%E0%A4%A',
    ]) expect(routeOpen('GET', p), p).toBe(false);
    expect(routeOpen('PUT', '/api/auth/me')).toBe(false);
  });

  it('lets only site admins make API keys', () => {
    process.env.NOVA_EDGE_SECRET = 'a-long-edge-secret';
    const allowed = (roles: string | undefined, proof = 'a-long-edge-secret') => {
      let ok = false;
      const res = { status: () => ({ json: () => undefined }) };
      siteAdminOnly({ headers: { 'x-nova-user-id': '1', 'x-edge-proof': proof, 'x-nova-user-roles': roles } } as never, res as never, () => { ok = true; });
      return ok;
    };
    expect(allowed('admin,member')).toBe(true);
    expect(allowed('member')).toBe(false);
    expect(allowed(undefined)).toBe(false);
    expect(allowed('admin', 'wrong')).toBe(false);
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
