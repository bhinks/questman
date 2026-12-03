/**
 * What a member pastes as "my Steam profile": the 17-digit ID, either kind of profile address, or
 * just their custom name. Custom names are looked up on Steam's public profile page (no API key).
 */
export type SteamProfile = { id: string } | { name: string } | null;

export function parseSteamProfile(text: string): SteamProfile {
  const t = text.trim();
  const url = t.match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([^/?#]+)/i);
  const part = url ? url[2] : t;
  if (/^\d{17}$/.test(part) && url?.[1].toLowerCase() !== 'id') return { id: part };
  if (url?.[1].toLowerCase() === 'profiles') return null;
  return /^[A-Za-z0-9_-]{2,32}$/.test(part) ? { name: part } : null;
}

/** The Steam64 ID for what was pasted; null when Steam has no such profile. Throws if Steam is unreachable. */
export async function findSteamId(text: string): Promise<string | null> {
  const p = parseSteamProfile(text);
  if (!p) return null;
  if ('id' in p) return p.id;
  const res = await fetch(`https://steamcommunity.com/id/${encodeURIComponent(p.name)}/?xml=1`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Steam answered ${res.status}`);
  return (await res.text()).match(/<steamID64>(\d{17})<\/steamID64>/)?.[1] ?? null;
}
