/**
 * Bulk add to the Library (MediaItem rows), shared by the Library's import list
 * (POST /api/media/import) and the v1 API (POST /api/v1/media).
 *
 * Every item lands in the backlog with no length estimate: the estimator calls the web once per
 * title, which a 500-line import can't wait on (AUTO-ESTIMATE on the card still works later).
 * Titles already in the Library (same title + type, any status) are skipped, see utils/mediaImport,
 * but their details (platform, genre, developer, publisher, release date, players) fill in any
 * the existing item is missing; a detail it already has is never overwritten.
 * Quest rewards stay the server's own (buildMediaCandidates), so nothing here sets one.
 */
import type { PrismaClient } from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { DEFAULT_READING_MIN_PER_PAGE } from './MediaEstimator';
import { fillMissingDetails, libraryKey, pickDetails, planImport, NewMediaItem } from '../utils/mediaImport';

export interface BulkAddResult<T> {
  added: { id: string; title: string; type: string }[];
  skipped: T[];
  /** Items already in the Library that got missing details filled in. */
  updated: { id: string; title: string; type: string }[];
}

function parseMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export async function addMediaItems<T extends NewMediaItem>(
  prisma: PrismaClient, userId: string, items: T[], source: 'import' | 'api',
): Promise<BulkAddResult<T>> {
  const mod = await prisma.module.findUnique({ where: { userId_key: { userId, key: 'media' } }, select: { id: true } });
  if (!mod) throw new AppError('module missing — re-run seed', 500);

  const existing = await prisma.mediaItem.findMany({ where: { userId }, select: { id: true, title: true, type: true, metaJson: true } });
  const byKey = new Map(existing.map(e => [libraryKey(e.title, e.type), e]));
  const { add, skipped } = planImport(items, byKey.keys());

  // Details per key across the whole batch, first non-empty value wins, so a repeat line
  // can still fill what an earlier one left blank.
  const batchDetails = new Map<string, Record<string, string>>();
  for (const it of items) {
    const key = libraryKey(it.title, it.type);
    batchDetails.set(key, { ...pickDetails(it), ...(batchDetails.get(key) ?? {}) });
  }

  const creates = add.map(it => {
    const meta: Record<string, unknown> = { addedVia: source, ...batchDetails.get(libraryKey(it.title, it.type)) };
    if (it.notes) meta.notes = it.notes;
    if (it.type === 'book') meta.readingMinPerPage = DEFAULT_READING_MIN_PER_PAGE;
    return prisma.mediaItem.create({
      data: {
        userId, moduleId: mod.id, type: it.type, title: it.title, status: 'backlog',
        externalSource: 'manual', metaJson: JSON.stringify(meta),
      },
      select: { id: true, title: true, type: true },
    });
  });

  const fills: { id: string; metaJson: string }[] = [];
  const updated: BulkAddResult<T>['updated'] = [];
  for (const [key, details] of batchDetails) {
    const row = byKey.get(key);
    if (!row) continue;
    const { meta, filled } = fillMissingDetails(parseMeta(row.metaJson), details);
    if (filled.length === 0) continue;
    fills.push({ id: row.id, metaJson: JSON.stringify(meta) });
    updated.push({ id: row.id, title: row.title, type: row.type });
  }

  const rows = await prisma.$transaction([
    ...creates,
    ...fills.map(f => prisma.mediaItem.update({ where: { id: f.id }, data: { metaJson: f.metaJson }, select: { id: true, title: true, type: true } })),
  ]);

  return { added: rows.slice(0, creates.length), skipped, updated };
}
