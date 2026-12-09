/**
 * PersonaPanel — the Handler's voice (and its ONLINE/MUTED switch) in Calibration, for the
 * Novaverse edition, where the Handler page is gone (Brent 2026-12-09). The Handler still speaks:
 * its newest line shows on Today, written in the voice picked here. Locked voices are bought in
 * the Shop (Night Market), same as before.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { HandlerPersona, PersonaResponse } from '../lib/api';
import { personaMeta } from '../lib/market';
import { Icon } from './Icon';

type PersonaOptionEx = PersonaResponse['options'][number] & { owned?: boolean; priceEddies?: number };

export function PersonaPanel() {
  const qc = useQueryClient();
  const personaQ = useQuery({
    queryKey: ['handler', 'persona'],
    queryFn: () => api.get<PersonaResponse>('/api/handler/persona'),
  });
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['handler', 'persona'] });
    qc.invalidateQueries({ queryKey: ['handler', 'latest'] });
  };
  const setPersona = useMutation({
    mutationFn: (p: HandlerPersona) => api.put('/api/handler/persona', { persona: p }),
    onSuccess: invalidate,
  });
  const toggleEnabled = useMutation({
    mutationFn: (e: boolean) => api.put('/api/handler/persona', { enabled: e }),
    onSuccess: invalidate,
  });
  if (personaQ.isLoading || personaQ.isError || !personaQ.data) return null;

  const { persona, enabled } = personaQ.data;
  const options = personaQ.data.options as PersonaOptionEx[];
  const busy = setPersona.isPending || toggleEnabled.isPending;
  const current = options.find(o => o.key === persona);

  return (
    <div className="panel hud" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 13 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Icon name="bell" size={16} style={{ color: personaMeta(persona).accent }} />
        <span className="mono" style={{ fontSize: '0.625rem', letterSpacing: '0.26em', color: 'var(--text-dim)' }}>HANDLER VOICE</span>
        <span className="ncx-serial">THE DAILY NOTE ON TODAY</span>
        <button
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => toggleEnabled.mutate(!enabled)}
          title={enabled ? 'Silence the Handler' : 'Bring the Handler online'}
          style={{
            marginLeft: 'auto', padding: '5px 13px', fontSize: '0.6875rem',
            color: enabled ? 'var(--lime)' : 'var(--text-faint)',
            boxShadow: `inset 0 0 0 1px ${enabled ? 'color-mix(in srgb, var(--lime) 45%, transparent)' : 'var(--line-2)'}`,
          }}
        >
          {enabled ? 'ONLINE' : 'MUTED'}
        </button>
      </div>
      {current?.blurb && (
        <div style={{ fontSize: '0.8125rem', color: 'var(--text-dim)' }}>{current.blurb}</div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {options.map(opt => {
          const sel = opt.key === persona;
          const locked = opt.owned === false;
          const c = personaMeta(opt.key).accent;
          return (
            <button
              key={opt.key}
              disabled={locked || busy}
              onClick={() => { if (!locked && !sel) setPersona.mutate(opt.key); }}
              title={locked ? 'Unlock in the Shop' : opt.blurb}
              className="mono"
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '5px 11px', fontSize: '0.6562rem', letterSpacing: '0.06em',
                cursor: locked ? 'not-allowed' : (sel ? 'default' : 'pointer'), borderRadius: 0,
                border: sel ? `1px solid ${c}` : locked ? '1px dashed var(--line-2)' : '1px solid var(--line-2)',
                background: sel ? `color-mix(in srgb, ${c} 14%, transparent)` : 'var(--panel-2)',
                color: sel ? c : locked ? 'var(--text-faint)' : 'var(--text-dim)', opacity: locked ? 0.6 : 1,
              }}
            >
              {locked && <Icon name="lock" size={10} style={{ color: 'var(--text-faint)' }} />}
              {sel && <Icon name="check" size={11} style={{ color: c }} />}
              {opt.label}
              {locked && opt.priceEddies != null && (
                <span style={{ color: 'var(--amber)', marginLeft: 2 }}>€${opt.priceEddies.toLocaleString()}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
