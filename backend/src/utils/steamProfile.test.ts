import { describe, expect, it } from 'vitest';
import { parseSteamProfile } from './steamProfile';

describe('parseSteamProfile', () => {
  it('reads an ID, either address and a custom name', () => {
    const id = '76561197960287930';
    for (const t of [id, ` ${id} `, `https://steamcommunity.com/profiles/${id}/`, `steamcommunity.com/profiles/${id}?l=en`]) {
      expect(parseSteamProfile(t), t).toEqual({ id });
    }
    for (const t of ['gabe-n', 'https://steamcommunity.com/id/gabe-n/', 'www.steamcommunity.com/id/gabe-n/games?tab=all']) {
      expect(parseSteamProfile(t), t).toEqual({ name: 'gabe-n' });
    }
  });
  it('refuses anything else', () => {
    for (const t of ['', 'x', 'https://evil.example/id/gabe', 'a/../b', 'steamcommunity.com/profiles/123', 'two words']) {
      expect(parseSteamProfile(t), t).toBeNull();
    }
  });
});
