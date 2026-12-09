/**
 * ImportListPanel — the Library's IMPORT LIST: paste or upload a CSV/text list, all of one
 * type (game by default). A CSV with a header (like the Rancor export: title, platform, genre,
 * developer, publisher, release_date, players) is read by column name; plain lines are
 * `title,platform` (platform optional). POST /api/media/import parses it and skips titles
 * already in the Library (same title and type, any case), filling in details they were
 * missing, then this shows how many were added, filled in and skipped.
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { MediaItem } from '../lib/api';
import { Icon } from './Icon';

interface ImportResult {
  addedCount: number;
  skippedCount: number;
  updatedCount: number;
  skipped: string[];
}

const MAX_LINES = 500;
const TYPES: Array<[MediaItem['type'], string]> = [['game', 'Game'], ['book', 'Book'], ['movie', 'Movie'], ['show', 'Show']];

/** Rough count for the button, not counting a header line (the server's parser has the final word). */
const countLines = (text: string) => {
  const lines = text.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#'));
  return lines.length - (lines.length > 0 && /^\W*(title|name)\W*(,|\t|$)/i.test(lines[0]) ? 1 : 0);
};

export function ImportListPanel({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [type, setType] = useState<MediaItem['type']>('game');
  const [fileErr, setFileErr] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);

  const run = useMutation({
    mutationFn: () => api.post<ImportResult>('/api/media/import', { text, type }),
    onSuccess: (r) => {
      setResult(r);
      setText('');
      qc.invalidateQueries({ queryKey: ['media'] });
    },
  });

  const onFile = async (file: File | undefined) => {
    setFileErr('');
    if (!file) return;
    if (file.size > 200_000) { setFileErr('That file is too big (200 KB at most).'); return; }
    setText(await file.text());
  };

  const lines = countLines(text);
  const tooMany = lines > MAX_LINES;

  return (
    <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="kicker">IMPORT LIST</span>
        <span style={{ color: 'var(--text-faint)', fontSize: '0.75rem' }}>
          One title per line, as <span className="mono">title,platform</span> (the platform is optional), or a CSV with a header row
          (<span className="mono">title,platform,genre,developer,publisher,release_date,players</span>, any order). Titles already in the Library are skipped, but get any details they were missing.
        </span>
      </div>

      <textarea
        value={text}
        onChange={e => { setText(e.target.value); setResult(null); }}
        placeholder={'title,platform,genre,developer,publisher,release_date,players\nChrono Trigger,SNES,RPG,Square,Square,1995-03-11,1\n"Warhammer 40,000: Boltgun",PC,Shooter,Auroch Digital,Focus,2023-05-23,1'}
        rows={8}
        spellCheck={false}
        style={{ ...input, resize: 'vertical', minHeight: 120 }}
      />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="kicker">EVERY LINE IS A</span>
          <select value={type} onChange={e => setType(e.target.value as MediaItem['type'])} style={input}>
            {TYPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
          <Icon name="file" size={13} /> UPLOAD CSV / TEXT
          <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" style={{ display: 'none' }}
            onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <button className="btn btn-primary" disabled={lines === 0 || tooMany || run.isPending} onClick={() => run.mutate()}>
          <Icon name="plus" size={13} /> {run.isPending ? 'IMPORTING…' : `IMPORT ${lines || ''}`.trim()}
        </button>
        <button className="btn btn-ghost" onClick={onClose}>CLOSE</button>
      </div>

      {tooMany && <Note color="var(--red)">That's {lines} lines; import {MAX_LINES} at a time.</Note>}
      {fileErr && <Note color="var(--red)">{fileErr}</Note>}
      {run.isError && <Note color="var(--red)">{(run.error as Error).message || 'Import failed'}</Note>}
      {result && (
        <Note color="var(--cyan)">
          Added {result.addedCount} · skipped {result.skippedCount} already in the Library
          {result.updatedCount > 0 && ` (${result.updatedCount} got missing details filled in)`}
          {result.skipped.length > 0 && (
            <details style={{ marginTop: 6, color: 'var(--text-faint)' }}>
              <summary style={{ cursor: 'pointer' }}>show skipped</summary>
              {result.skipped.join(' · ')}
            </details>
          )}
        </Note>
      )}
    </div>
  );
}

function Note({ color, children }: { color: string; children: React.ReactNode }) {
  return <div className="mono" style={{ fontSize: '0.6875rem', color, lineHeight: 1.5 }}>{children}</div>;
}

const input: React.CSSProperties = {
  padding: '8px 12px', background: '#070811', border: '1px solid var(--line-2)', borderRadius: 0,
  color: 'var(--text)', fontFamily: 'var(--font-mono)', fontSize: '0.8125rem', outline: 'none',
};
