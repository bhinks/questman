/**
 * Library import helpers (pure: no DB). Used by POST /api/media/import (a pasted or uploaded
 * list) and POST /api/v1/media (Nova's bulk add); services/mediaLibrary.ts does the writing.
 *
 * A list is one item per line, `title,platform` with the platform optional. Quoted CSV fields
 * work ("Warhammer 40,000: Boltgun",PC), a `title,platform` header line is skipped, and so are
 * blank lines and `#` comments. Dedupe is by title + type, case- and spacing-insensitive.
 */

export const MEDIA_TYPES = ['movie', 'show', 'game', 'book'] as const;
export type MediaKind = typeof MEDIA_TYPES[number];

export const MAX_IMPORT_ITEMS = 500;
export const MAX_TITLE = 300;
export const MAX_PLATFORM = 60;

export interface ImportLine { title: string; platform?: string }
export interface NewMediaItem { title: string; type: MediaKind; notes?: string; platform?: string }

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
 * Text → lines to import. An unquoted title with more commas than a platform keeps them all
 * but the last ("Hello, World, PC" → "Hello, World" on PC), so a stray comma doesn't eat a title.
 */
export function parseImportList(text: string): ImportLine[] {
  const lines: ImportLine[] = [];
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const fields = splitCsvLine(line);
    let title: string;
    let platform: string;
    if (fields.length <= 2 || line.startsWith('"')) {
      [title = '', platform = ''] = fields;
    } else {
      platform = fields[fields.length - 1];
      title = fields.slice(0, -1).join(', ');
    }
    title = title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
    platform = platform.replace(/\s+/g, ' ').trim().slice(0, MAX_PLATFORM);
    if (!title) continue;
    if (lines.length === 0 && title.toLowerCase() === 'title' && /^(platform)?$/i.test(platform)) continue; // header
    lines.push(platform ? { title, platform } : { title });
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
