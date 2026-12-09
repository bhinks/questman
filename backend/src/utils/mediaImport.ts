/**
 * Library import helpers (pure: no DB). Used by POST /api/media/import (a pasted or uploaded
 * list) and POST /api/v1/media (Nova's bulk add); services/mediaLibrary.ts does the writing.
 *
 * A list is one item per line. With a header line naming a `title` column (the Rancor export:
 * `title,platform,genre,developer,publisher,release_date,players`), columns are read by name in
 * any order, unknown ones ignored and empty cells skipped. Without one, each line is
 * `title,platform` with the platform optional. Quoted CSV fields work ("Warhammer 40,000:
 * Boltgun",PC), and blank lines and `#` comments are skipped. Dedupe is by title + type,
 * case- and spacing-insensitive.
 */

export const MEDIA_TYPES = ['movie', 'show', 'game', 'book'] as const;
export type MediaKind = typeof MEDIA_TYPES[number];

export const MAX_IMPORT_ITEMS = 500;
export const MAX_TITLE = 300;
export const MAX_PLATFORM = 60;
export const MAX_DETAIL = 120;

/** Descriptive details kept on an item's meta JSON (not notes: those are the user's own). */
export const DETAIL_KEYS = ['platform', 'genre', 'developer', 'publisher', 'releaseDate', 'players'] as const;
export type DetailKey = typeof DETAIL_KEYS[number];
export type MediaDetails = Partial<Record<DetailKey, string>>;

/** Header names (lowercased, letters and digits only) → the field they fill. */
const HEADER_ALIASES: Record<string, DetailKey | 'title'> = {
  title: 'title', name: 'title',
  platform: 'platform', platforms: 'platform', system: 'platform', console: 'platform',
  genre: 'genre', genres: 'genre',
  developer: 'developer', developers: 'developer',
  publisher: 'publisher', publishers: 'publisher',
  releasedate: 'releaseDate', released: 'releaseDate', release: 'releaseDate',
  players: 'players', numplayers: 'players',
};

export type ImportLine = { title: string } & MediaDetails;
export type NewMediaItem = { title: string; type: MediaKind; notes?: string } & MediaDetails;

/** Squash runs of spaces and cap the length (platform keeps its older, shorter cap). */
export function cleanDetail(key: DetailKey, value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, key === 'platform' ? MAX_PLATFORM : MAX_DETAIL);
}

/** Just the details of an item, cleaned, with empty ones dropped. */
export function pickDetails(src: Partial<Record<DetailKey, unknown>>): MediaDetails {
  const out: MediaDetails = {};
  for (const k of DETAIL_KEYS) {
    const v = cleanDetail(k, src[k]);
    if (v) out[k] = v;
  }
  return out;
}

/**
 * Fill details that `meta` doesn't have yet from `details`; anything already set stays.
 * Returns the merged meta and the keys it filled (none means nothing to write).
 */
export function fillMissingDetails(meta: Record<string, unknown>, details: MediaDetails): { meta: Record<string, unknown>; filled: DetailKey[] } {
  const out = { ...meta };
  const filled: DetailKey[] = [];
  for (const k of DETAIL_KEYS) {
    const have = out[k];
    if (details[k] && !(typeof have === 'string' && have.trim())) { out[k] = details[k]; filled.push(k); }
  }
  return { meta: out, filled };
}

/** The dedupe key: same title and type, ignoring case and runs of spaces. */
export function libraryKey(title: string, type: string): string {
  return `${type}:${title.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

/** Split one CSV line into fields (double quotes, "" for a literal quote). Tabs count as commas. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"' && cur.trim() === '') { quoted = true; cur = ''; }
    else if (ch === ',' || ch === '\t') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(f => f.trim());
}

/**
 * A header line → which column holds what, or null when the line isn't a header (it must name
 * a `title` column). Columns it doesn't know are left out, so they're ignored.
 */
export function readHeader(fields: string[]): Map<number, DetailKey | 'title'> | null {
  const cols = new Map<number, DetailKey | 'title'>();
  fields.forEach((f, i) => {
    const key = HEADER_ALIASES[f.toLowerCase().replace(/[^a-z0-9]/g, '')];
    if (key && ![...cols.values()].includes(key)) cols.set(i, key);
  });
  return [...cols.values()].includes('title') ? cols : null;
}

/**
 * Text → lines to import. Without a header, an unquoted title with more commas than a platform
 * keeps them all but the last ("Hello, World, PC" → "Hello, World" on PC), so a stray comma
 * doesn't eat a title. With a header whose first column is the title, an unquoted line with
 * extra fields gives the extras back to the title the same way.
 */
export function parseImportList(text: string): ImportLine[] {
  const lines: ImportLine[] = [];
  let header: Map<number, DetailKey | 'title'> | null = null;
  let headerWidth = 0;
  let first = true;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let fields = splitCsvLine(line);
    if (first) {
      first = false;
      header = readHeader(fields);
      if (header) { headerWidth = fields.length; continue; }
    }

    const row: Partial<Record<DetailKey | 'title', string>> = {};
    if (header) {
      const extra = fields.length - headerWidth;
      if (extra > 0 && header.get(0) === 'title' && !line.startsWith('"')) {
        fields = [fields.slice(0, extra + 1).join(', '), ...fields.slice(extra + 1)];
      }
      header.forEach((key, i) => { if (fields[i]) row[key] = fields[i]; });
    } else if (fields.length <= 2 || line.startsWith('"')) {
      [row.title = '', row.platform = ''] = fields;
    } else {
      row.platform = fields[fields.length - 1];
      row.title = fields.slice(0, -1).join(', ');
    }

    const title = (row.title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
    if (!title) continue;
    lines.push({ title, ...pickDetails(row) });
  }
  return lines;
}

/**
 * Split a batch into what to add and what to skip: anything whose key is already in the
 * Library (`existingKeys`) or earlier in the same batch is skipped.
 */
export function planImport<T extends { title: string; type: string }>(items: T[], existingKeys: Iterable<string>): { add: T[]; skipped: T[] } {
  const seen = new Set(existingKeys);
  const add: T[] = [];
  const skipped: T[] = [];
  for (const it of items) {
    const key = libraryKey(it.title, it.type);
    if (seen.has(key)) { skipped.push(it); continue; }
    seen.add(key);
    add.push(it);
  }
  return { add, skipped };
}
