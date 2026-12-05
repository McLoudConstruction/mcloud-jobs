'use client';
import { COMPLIANCE_DOC_TYPES, ENFORCEMENT_MODES } from '../../lib/compliance';
import { WAIVER_ENFORCEMENT_MODES } from '../../lib/lienWaivers';
import { readAmount } from '../../lib/amountInput';
import { useSection, SettingsCard } from './SettingsCard';

const COMPLIANCE_FIELDS = ['compliance_required_types', 'compliance_enforcement', 'compliance_expiring_days', 'compliance_min_gl_amount'];

const parseCompliance = row => ({ ...row, compliance_min_gl_amount: row.compliance_min_gl_amount == null ? '' : Number(row.compliance_min_gl_amount).toLocaleString('en-US') });
const prepareCompliance = v => ({ ...Object.fromEntries(COMPLIANCE_FIELDS.map(f => [f, v[f]])), compliance_min_gl_amount: readAmount(v.compliance_min_gl_amount, 'Minimum General Liability coverage') });

export function ComplianceSettings() {
  const s = useSection(COMPLIANCE_FIELDS, { parse: parseCompliance, prepare: prepareCompliance });
  const v = s.values || {};
  const required = v.compliance_required_types || [];

  function toggle(key) {
    s.set('compliance_required_types', required.includes(key) ? required.filter(k => k !== key) : [...required, key]);
  }

  return (
    <SettingsCard
      title="Compliance documents"
      intro="Which documents every subcontractor must keep on file, how early to warn about expirations, and what happens when a sub isn't compliant. You can override the list for an individual company from its Compliance panel."
      section={s}
    >
      <label>Required documents (all subcontractors)</label>
      <div style={{ marginBottom: 12 }}>
        {COMPLIANCE_DOC_TYPES.filter(t => t.key !== 'other').map(t => (
          <label key={t.key} style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, cursor: 'pointer' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={required.includes(t.key)} onChange={() => toggle(t.key)} />
            {t.label}
          </label>
        ))}
      </div>

      <div className="two-col">
        <div>
          <label>Start warning this many days before expiry</label>
          <input type="number" min="1" max="120" value={v.compliance_expiring_days ?? 30} onChange={e => s.set('compliance_expiring_days', Number(e.target.value) || 30)} />
        </div>
        <div>
          <label>Minimum General Liability coverage ($, optional)</label>
          <input inputMode="decimal" value={v.compliance_min_gl_amount ?? ''} placeholder="No minimum" onChange={e => s.set('compliance_min_gl_amount', e.target.value)} />
        </div>
      </div>

      <label style={{ marginTop: 12 }}>When a sub isn&apos;t compliant</label>
      {ENFORCEMENT_MODES.map(m => (
        <label key={m.key} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontWeight: 400, cursor: 'pointer', marginBottom: 4 }}>
          <input type="radio" name="compliance_enforcement" style={{ width: 'auto', marginTop: 3 }} checked={v.compliance_enforcement === m.key} onChange={() => s.set('compliance_enforcement', m.key)} />
          <span>{m.label}</span>
        </label>
      ))}
    </SettingsCard>
  );
}

export function AgreementSettings() {
  const s = useSection(['sub_agreement_text']);
  const v = s.values || {};
  return (
    <SettingsCard
      title="Subcontractor agreement"
      intro="What new subcontractors read and sign in their portal. Start each section with ## and its title. Saving a change makes a new version, and everyone asked to sign must sign again. Signed copies keep the wording that was signed."
      section={s}
    >
      <label htmlFor="subAgreement">Agreement text</label>
      <textarea id="subAgreement" rows={18} value={v.sub_agreement_text ?? ''} onChange={e => s.set('sub_agreement_text', e.target.value)} />
    </SettingsCard>
  );
}

const WAIVER_FIELDS = ['default_retainage_percent', 'waiver_enforcement', 'waiver_auto_unconditional', 'waiver_due_days'];

function prepareWaivers(v) {
  const retainage = readAmount(v.default_retainage_percent, 'Default retainage') ?? 0;
  if (retainage > 100) throw new Error('Default retainage cannot be more than 100%.');
  return { ...Object.fromEntries(WAIVER_FIELDS.map(f => [f, v[f]])), default_retainage_percent: retainage };
}

export function WaiverSettings() {
  const s = useSection(WAIVER_FIELDS, { prepare: prepareWaivers });
  const v = s.values || {};
  return (
    <SettingsCard
      title="Lien waivers and pay applications"
      intro="The retainage new pay applications start with, and whether a sub can be paid without a signed waiver. The legal name printed on waivers is under Company. The waiver wording is generic and has not been reviewed by an attorney. Have a Missouri construction attorney check it before you rely on it."
      section={s}
    >
      <div className="two-col">
        <div>
          <label>Default retainage on new pay applications (%)</label>
          <input inputMode="decimal" value={v.default_retainage_percent ?? ''} onChange={e => s.set('default_retainage_percent', e.target.value)} />
        </div>
        <div>
          <label>Days a sub has to sign a waiver</label>
          <input type="number" min="1" max="60" value={v.waiver_due_days ?? 5} onChange={e => s.set('waiver_due_days', Number(e.target.value) || 5)} />
        </div>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, cursor: 'pointer', margin: '12px 0' }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={v.waiver_auto_unconditional !== false} onChange={e => s.set('waiver_auto_unconditional', e.target.checked)} />
        When a sub who signed a conditional waiver is marked paid, automatically request the matching unconditional waiver
      </label>
      <label>Paying a sub without a signed waiver</label>
      {WAIVER_ENFORCEMENT_MODES.map(m => (
        <label key={m.key} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontWeight: 400, cursor: 'pointer', marginBottom: 4 }}>
          <input type="radio" name="waiver_enforcement" style={{ width: 'auto', marginTop: 3 }} checked={v.waiver_enforcement === m.key} onChange={() => s.set('waiver_enforcement', m.key)} />
          <span>{m.label}</span>
        </label>
      ))}
    </SettingsCard>
  );
}

export default function SubcontractorSettings() {
  return (<><ComplianceSettings /><AgreementSettings /><WaiverSettings /></>);
}
