'use client';
import { companyProfile, warrantyText } from '../../lib/companyProfile';
import { useSettings } from '../../lib/useSettings';
import { useSection, SettingsCard } from './SettingsCard';

const HOLD_FIELDS = ['feature_job_hold'];

function JobHoldSettings() {
  const s = useSection(HOLD_FIELDS);
  const v = s.values || {};
  return (
    <SettingsCard title="Job hold and Completed table" intro="Off until you turn it on." section={s}>
      <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontWeight: 400, cursor: 'pointer' }}>
        <input type="checkbox" style={{ width: 'auto', marginTop: 3 }} checked={!!v.feature_job_hold} onChange={e => s.set('feature_job_hold', e.target.checked)} />
        <span>Let staff put a job on hold, and show the Completed table<br /><span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>A hold has a reason and a follow up date. The Completed table lists jobs with the punch list done and final invoice paid, with warranty end dates.</span></span>
      </label>
    </SettingsCard>
  );
}

const WARRANTY_FIELDS = ['warranty_default_months', 'warranty_auto_create', 'estimate_warranty_text'];
const prepareWarranty = v => ({
  warranty_default_months: v.warranty_default_months ?? 12,
  warranty_auto_create: v.warranty_auto_create !== false,
  estimate_warranty_text: (v.estimate_warranty_text || '').trim() || null,
});

function WarrantySettings() {
  const { settings } = useSettings();
  const s = useSection(WARRANTY_FIELDS, { prepare: prepareWarranty });
  const v = s.values || {};
  return (
    <SettingsCard
      title="Warranty"
      intro="A warranty period is created automatically when a job is marked Completed. Customers can file claims from their portal while it is active. Only jobs completed from now on get one. You can start one by hand from an older job's Closeout tab."
      section={s}
    >
      <label htmlFor="warrantyMonths">Default warranty length (months)</label>
      <input id="warrantyMonths" type="number" min="0" max="120" style={{ maxWidth: 160 }} value={v.warranty_default_months ?? 12} onChange={e => s.set('warranty_default_months', Math.max(0, Number(e.target.value) || 0))} />
      <label className="set-choice">
        <input type="checkbox" checked={v.warranty_auto_create !== false} onChange={e => s.set('warranty_auto_create', e.target.checked)} />
        <span>Start a warranty automatically when a job is completed</span>
      </label>
      <label htmlFor="warrantyWording">Warranty wording on estimates</label>
      <textarea id="warrantyWording" rows={3} value={v.estimate_warranty_text || ''} onChange={e => s.set('estimate_warranty_text', e.target.value)} placeholder={warrantyText(v.warranty_default_months || 12, companyProfile(settings).brandName)} />
      <div className="set-note">Leave blank to use the sentence shown, which follows the warranty length above.</div>
    </SettingsCard>
  );
}

const REVIEW_FIELDS = ['review_auto_request', 'review_request_delay_days', 'review_reminder_days', 'review_google_min_rating', 'review_hold_if_open_punch', 'review_hold_if_unpaid', 'review_max_hold_days', 'review_google_url'];

function ReviewSettings() {
  const s = useSection(REVIEW_FIELDS);
  const v = s.values || {};
  const num = (k, min, max) => e => s.set(k, Math.min(max, Math.max(min, Number(e.target.value) || 0)));
  return (
    <SettingsCard
      title="Customer reviews"
      intro="Every completed job gets a private review request. Reviews always come to you first; the Google link is only offered afterwards, to customers who rated you at or above the threshold below. Only jobs completed from now on are included — past customers are never emailed."
      section={s}
    >
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, cursor: 'pointer', marginBottom: 12 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={v.review_auto_request !== false} onChange={e => s.set('review_auto_request', e.target.checked)} />
        Send review requests automatically
      </label>
      <div className="two-col">
        <div>
          <label>Days after completion</label>
          <input type="number" min="0" max="60" value={v.review_request_delay_days ?? 3} onChange={num('review_request_delay_days', 0, 60)} />
        </div>
        <div>
          <label>Reminder after (days, 0 = none)</label>
          <input type="number" min="0" max="60" value={v.review_reminder_days ?? 5} onChange={num('review_reminder_days', 0, 60)} />
        </div>
      </div>
      <div className="two-col" style={{ marginTop: 10 }}>
        <div>
          <label>Offer Google when the rating is at least</label>
          <select value={v.review_google_min_rating ?? 4} onChange={e => s.set('review_google_min_rating', Number(e.target.value))}>
            <option value={5}>5 stars</option>
            <option value={4}>4 stars (recommended)</option>
            <option value={3}>3 stars</option>
            <option value={1}>Everyone</option>
          </select>
        </div>
        <div>
          <label>Stop holding after (days)</label>
          <input type="number" min="1" max="365" value={v.review_max_hold_days ?? 45} onChange={num('review_max_hold_days', 1, 365)} />
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Google review link</label>
        <input value={v.review_google_url || ''} placeholder="Leave blank to use the built-in link" onChange={e => s.set('review_google_url', e.target.value)} />
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, cursor: 'pointer', marginTop: 12 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={v.review_hold_if_open_punch !== false} onChange={e => s.set('review_hold_if_open_punch', e.target.checked)} />
        Wait while punch list or warranty items are still open
      </label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, cursor: 'pointer', marginTop: 6 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={!!v.review_hold_if_unpaid} onChange={e => s.set('review_hold_if_unpaid', e.target.checked)} />
        Wait until the job is paid
      </label>
      <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 12, maxWidth: 640, lineHeight: 1.55 }}>
        Requests also wait automatically when the customer has an unanswered message or has opted out of automated emails. A heads-up: Google&rsquo;s policy discourages selectively asking only happy customers for reviews, and the FTC treats suppressing negative reviews as deceptive. Choosing &ldquo;Everyone&rdquo; is the safest setting; the default only decides who sees the Google button after they&rsquo;ve already given you feedback here. Every review you receive here is counted in the rating shown on your website, whether or not you publish it.
      </div>
    </SettingsCard>
  );
}

export default function JobSettings() {
  return (<><JobHoldSettings /><WarrantySettings /><ReviewSettings /></>);
}
