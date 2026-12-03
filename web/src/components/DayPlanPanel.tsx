/**
 * DayPlanPanel: the Novaverse edition's one AI setting (it replaces AiCalibration there).
 * Once a morning Nova reads the member's due tasks and last week's results, picks the day and
 * leaves a short comment. Nothing is sent while the member has it off.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { AppSettings, SettingsResponse } from '../lib/api';
import { ToggleRow } from './AiCalibration';

type Patch = Partial<Pick<AppSettings, 'aiEnabled' | 'handlerEnabled' | 'aiAccessHealth' | 'aiAccessSocial'>>;

export function DayPlanPanel() {
  const qc = useQueryClient();
  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<SettingsResponse>('/api/settings').then(r => r.settings),
  });
  const save = useMutation({
    mutationFn: (patch: Patch) => api.put('/api/settings', patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['handler'] });
    },
  });
  const s = settingsQ.data;
  if (!s?.dayPlan) return null; // not connected on this server
  return (
    <div className="ncx-panel">
      <ToggleRow
        label="NOVA PLANS MY DAY"
        hint="ONCE EACH MORNING · AN AI READS YOUR TASKS, PICKS THE DAY AND COMMENTS ON YOUR WEEK"
        on={s.aiEnabled}
        readoutOn="ON"
        readoutOff="OFF"
        onSet={v => save.mutate({ aiEnabled: v, handlerEnabled: v })}
      />
      {s.aiEnabled && (
        <>
          <ToggleRow
            label="INCLUDE HEALTH"
            hint="WORKOUT AND HEALTH TASKS"
            on={s.aiAccessHealth}
            readoutOn="ON"
            readoutOff="OFF"
            onSet={v => save.mutate({ aiAccessHealth: v })}
          />
          <ToggleRow
            label="INCLUDE SOCIAL"
            hint="TASKS THAT NAME YOUR CONTACTS"
            on={s.aiAccessSocial}
            readoutOn="ON"
            readoutOff="OFF"
            onSet={v => save.mutate({ aiAccessSocial: v })}
          />
        </>
      )}
    </div>
  );
}
