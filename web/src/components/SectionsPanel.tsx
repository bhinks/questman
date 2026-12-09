/** Settings: switch the optional sections on or off. Off hides the tab and keeps its tasks off Today; nothing is deleted. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Module } from '../lib/api';
import { ToggleRow } from './AiCalibration';

const SECTIONS: Record<string, string> = {
  social: 'PEOPLE TO KEEP UP WITH',
  media: 'LIBRARY: BOOKS, MOVIES, SHOWS AND GAMES',
  steam: 'LIBRARY: STEAM GAMES AND PLAYTIME',
};

export function SectionsPanel() {
  const qc = useQueryClient();
  const modulesQ = useQuery({
    queryKey: ['modules'],
    queryFn: () => api.get<{ modules: Module[] }>('/api/modules').then(r => r.modules),
  });
  const toggle = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) => api.put(`/api/modules/${id}`, { isEnabled }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ['modules'] }),
      qc.invalidateQueries({ queryKey: ['quests'] }),
    ]),
  });
  const optional = Object.keys(SECTIONS).flatMap(key => modulesQ.data?.find(m => m.key === key) ?? []);
  if (optional.length === 0) return null;
  return (
    <div className="panel">
      <div className="kicker" style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>SECTIONS</div>
      {optional.map(m => (
        <ToggleRow
          key={m.id} label={m.name} hint={SECTIONS[m.key]} on={m.isEnabled}
          readoutOn="SHOWN" readoutOff="HIDDEN"
          onSet={isEnabled => toggle.mutate({ id: m.id, isEnabled })}
        />
      ))}
    </div>
  );
}
