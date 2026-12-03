'use client';
// The insurance policies on the application: one short row each. General
// liability comes first and starts open; the rows under it can borrow from it.
import { SPECIALTY_TYPES, MAIN_POLICIES, EXEMPT_POLICIES, EXEMPT_REASONS, blankRow, isBlank, sourcesFor, resolveRow } from '../../lib/insurancePolicies';

export default function PolicyList({ t, rows, onChange, open, onOpen }) {
  const set = (i, patch) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const name = r => (r.type === 'other' && r.description) || t(`pol_${r.type}`);

  return (
    <div className="sb-policies">
      {rows.map((row, i) => {
        const main = MAIN_POLICIES.includes(row.type);
        const sources = sourcesFor(rows, i);
        const [kind, from] = row.sameAs.split(':');
        const source = sources.find(r => r.id === from);
        const same = source ? kind : '';
        const shown = resolveRow(rows, i);
        const field = (key, label, extra = {}, needed = true) => (
          <div>
            <label htmlFor={`pol-${row.id}-${key}`}>{t(label)}{needed ? ' *' : ''}</label>
            <input id={`pol-${row.id}-${key}`} value={row[key]} onChange={e => set(i, { [key]: e.target.value })} {...extra} />
          </div>
        );
        const state = row.exempt ? t('polExempt') : shown.policy_number || (main ? t('polNeeded') : t('polOptional'));
        const isOpen = open === row.id;
        return (
          <div key={row.id} className="sb-policy">
            <button type="button" className="sb-policy-head" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : row.id)}>
              <span>{t(`pol_${row.type}`)}{main ? ' *' : ''}</span>
              <small>{state}</small>
              <i aria-hidden="true">{isOpen ? '−' : '+'}</i>
            </button>
            {isOpen && (
              <div className="sb-policy-body">
                {EXEMPT_POLICIES.includes(row.type) && (
                  <label className="sb-check plain">
                    <input type="checkbox" checked={row.exempt} onChange={e => set(i, { exempt: e.target.checked })} />
                    {t('polExemptClaim')}
                  </label>
                )}
                {row.exempt ? (
                  <div className="sb-policy-same">
                    <label htmlFor={`pol-${row.id}-exempt_code`}>{t('polExemptWhy')} *</label>
                    <select id={`pol-${row.id}-exempt_code`} value={row.exempt_code} onChange={e => set(i, { exempt_code: e.target.value })}>
                      <option value="" disabled>{t('polChoose')}</option>
                      {EXEMPT_REASONS[row.type].map(code => <option key={code} value={code}>{t(`exr_${code}`)}</option>)}
                    </select>
                    {row.exempt_code === 'other' && field('exempt_note', 'polExplain', { maxLength: 300 })}
                  </div>
                ) : (
                  <>
                    {sources.length > 0 && (
                      <div className="sb-policy-same">
                        <label htmlFor={`pol-${row.id}-same`}>{t('polSameAs')}</label>
                        <select id={`pol-${row.id}-same`} value={source ? row.sameAs : ''} onChange={e => set(i, { sameAs: e.target.value })}>
                          <option value="">{t('polOwn')}</option>
                          {sources.map(r => <option key={`p${r.id}`} value={`policy:${r.id}`}>{t('polSamePolicy')} {name(r)}</option>)}
                          {sources.map(r => <option key={`a${r.id}`} value={`agent:${r.id}`}>{t('polSameAgent')} {name(r)}</option>)}
                        </select>
                      </div>
                    )}
                    {row.type === 'other' && <div className="sb-three">{field('description', 'polDescribe', {}, false)}</div>}
                    {same !== 'policy' && (
                      <>
                        <div className="sb-three">
                          {field('policy_number', 'policy')}
                          {field('carrier', 'carrier')}
                        </div>
                        <div className="sb-three">
                          {field('issue_date', 'polIssued', { type: 'date' }, false)}
                          {field('effective_date', 'polEffective', { type: 'date' })}
                          {field('expiry_date', 'polExpiry', { type: 'date' })}
                        </div>
                        {same !== 'agent' && (
                          <div className="sb-three">
                            {field('agent_name', 'agentName')}
                            {field('agent_email', 'agentEmail', { type: 'email' })}
                            {field('agent_phone', 'agentPhone', { type: 'tel' })}
                            {field('agency', 'agency', {}, false)}
                            {field('fax', 'fax', { type: 'tel' }, false)}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
                {SPECIALTY_TYPES.includes(row.type) && (
                  <button type="button" className="sb-link" onClick={() => { onChange(rows.filter((_, n) => n !== i)); onOpen(null); }}>{t('polRemove')}</button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <select
        className="sb-policy-add" aria-label={t('polAdd')} value=""
        onChange={e => { const id = `x${Date.now()}`; onChange([...rows, blankRow(e.target.value, id)]); onOpen(id); }}
      >
        <option value="" disabled>{t('polAdd')}</option>
        {SPECIALTY_TYPES.filter(type => type === 'other' || !rows.some(r => r.type === type)).map(type => <option key={type} value={type}>{t(`pol_${type}`)}</option>)}
      </select>
    </div>
  );
}
