/**
 * Bulk add to the Library (MediaItem rows), shared by the Library's import list
 * (POST /api/media/import) and the v1 API (POST /api/v1/media).
 *
 * Every item lands in the backlog with no length estimate: the estimator calls the web once per
 * title, which a 500-line import can't wait on (AUTO-ESTIMATE on the card still works later).
 * Titles already in the Library (same title + type, any status) are skipped, see utils/mediaImport.
 * Quest rewards stay the server's own (buildMediaCandidates), so nothing here sets one.
 */
import type { PrismaClient } from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { DEFAULT_READING_MIN_PER_PAGE } from './MediaEstimator';
import { libraryKey, planImport, NewMediaItem } from '../utils/mediaImport';

export interface BulkAddResult<T> {
  added: { id: string; title: string; type: string }[];
  skipped: T[];
}

export async function addMediaItems<T extends NewMediaItem>(
  prisma: PrismaClient, userId: string, items: T[], source: 'import' | 'api',
): Promise<BulkAddResult<T>> {
  const mod = await prisma.module.findUnique({ where: { userId_key: { userId, key: 'media' } }, select: { id: true } });
  if (!mod) throw new AppError('module missing — re-run seed', 500);

  const existing = await prisma.mediaItem.findMany({ where: { userId }, select: { title: true, type: true } });
  const { add, skipped } = planImport(items, existing.map(e => libraryKey(e.title, e.type)));

  const rows = await prisma.$transaction(add.map(it => {
    const meta: Record<string, unknown> = { addedVia: source };
    if (it.platform) meta.platform = it.platform;
    if (it.notes) meta.notes = it.notes;
    if (it.type === 'book') meta.readingMinPerPage = DEFAULT_READING_MIN_PER_PAGE;
    return prisma.mediaItem.create({
      data: {
        userId, moduleId: mod.id, type: it.type, title: it.title, status: 'backlog',
        externalSource: 'manual', metaJson: JSON.stringify(meta),
      },
      select: { id: true, title: true, type: true },
    });
  }));

  return { added: rows, skipped };
}
