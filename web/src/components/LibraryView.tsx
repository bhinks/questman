/**
 * LibraryView — the one Library tab (Brent 2026-12-09): everything to play, read or watch.
 *
 *   - BACKLOG (the media module): books, movies, shows and games with type and status
 *     filters, the WHAT NOW planner, R&R, the import list and the media quest loop (MediaView).
 *   - STEAM (the steam module): a source for the game side, with sync, playtime and
 *     "add to backlog" (SteamView).
 *
 * Either module opens the tab (AppShell's MODULE_TO_TABS); each section shows only for its
 * own module, and the switcher only when both are on.
 */
import { useState } from 'react';
import { MediaView } from './MediaView';
import { SteamView } from './SteamView';
import { useModuleAccess } from './AppShell';
import type { FocusSeed } from './FocusView';

type Section = 'backlog' | 'steam';
const SECTIONS: [Section, string][] = [['backlog', 'BACKLOG'], ['steam', 'STEAM']];

export function LibraryView({ onJackIn }: { onJackIn?: (seed: FocusSeed | null) => void }) {
  const { ready, moduleKeys } = useModuleAccess();
  const hasMedia = !ready || moduleKeys.includes('media');
  const hasSteam = !ready || moduleKeys.includes('steam');
  const [picked, setPicked] = useState<Section>('backlog');
  const section: Section = !hasMedia ? 'steam' : !hasSteam ? 'backlog' : picked;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {hasMedia && hasSteam && (
        <div style={{ display: 'flex', gap: 6 }} role="tablist" aria-label="Library sections">
          {SECTIONS.map(([id, label]) => {
            const on = section === id;
            return (
              <button key={id} role="tab" aria-selected={on} className="mono" onClick={() => setPicked(id)}
                style={{
                  fontSize: '0.625rem', letterSpacing: '0.1em', padding: '6px 16px', cursor: 'pointer', borderRadius: 0,
                  border: on ? '1px solid rgba(var(--accent-rgb),0.55)' : '1px solid var(--line-2)',
                  background: on ? 'rgba(var(--accent-rgb),0.12)' : 'var(--panel-2)',
                  color: on ? 'var(--cyan)' : 'var(--text-dim)',
                }}>{label}</button>
            );
          })}
        </div>
      )}
      {section === 'backlog' ? <MediaView onJackIn={onJackIn} /> : <SteamView canAddToBacklog={hasMedia} />}
    </div>
  );
}
