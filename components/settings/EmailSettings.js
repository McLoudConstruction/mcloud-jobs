'use client';
import EmailTemplatesCard from '../EmailTemplatesCard';
import EmailLoggingCard from '../EmailLoggingCard';
import { useSection, SettingsCard, Check, Radio } from './SettingsCard';

const ALERT_FIELDS = ['notification_email'];
const prepareAlerts = v => ({ notification_email: (v.notification_email || '').trim() || null });

function OfficeAlerts() {
  const s = useSection(ALERT_FIELDS, { prepare: prepareAlerts });
  const v = s.values || {};
  return (
    <SettingsCard
      title="Office alerts"
      intro="Where alerts such as a signed contract or an accepted work order are emailed the moment they happen. Leave blank to turn these emails off and keep the alerts in the app. This address is also copied on the email the app sends to customers and subcontractors, except sign in links and codes."
      section={s}
    >
      <label htmlFor="officeEmail">Send to</label>
      <input id="officeEmail" type="email" value={v.notification_email || ''} onChange={e => s.set('notification_email', e.target.value)} placeholder="you@example.com" />
    </SettingsCard>
  );
}

const SEND_FIELDS = ['feature_send_preview'];

function Sending() {
  const s = useSection(SEND_FIELDS);
  const v = s.values || {};
  return (
    <SettingsCard title="Sending" section={s}>
      <Check checked={!!v.feature_send_preview} onChange={on => s.set('feature_send_preview', on)} help="Estimates and other documents, work orders, material selections, review requests, requests for proposal and subcontractor emails. Replies you type yourself send as before.">
        Show the email before it sends
      </Check>
    </SettingsCard>
  );
}

const FOLLOW_FIELDS = ['feature_followup_schedule', 'proposal_followup_count', 'proposal_followup_interval_days'];

function FollowUps() {
  const s = useSection(FOLLOW_FIELDS);
  const v = s.values || {};
  const scheduled = !!v.feature_followup_schedule;
  return (
    <SettingsCard
      title="Estimate follow ups"
      intro="Emails sent while an estimate waits on a decision. The follow ups 2 and 4 days after a new lead comes in are separate and not set here."
      section={s}
    >
      <Radio name="followups" checked={!scheduled} onChange={() => s.set('feature_followup_schedule', false)}>A set number, evenly spaced</Radio>
      <Radio name="followups" checked={scheduled} onChange={() => s.set('feature_followup_schedule', true)} help="For estimates sent from the day you turn this on. Stops on any reply or signature. Estimate links also last 90 days from sending.">
        On days 1, 3, 7, 14 and 25
      </Radio>
      {scheduled && <div className="set-note">Estimates sent before the schedule was turned on still use the numbers below.</div>}
      <div className="two-col">
        <div>
          <label htmlFor="followCount">Number of follow ups</label>
          <input id="followCount" type="number" min="0" max="10" value={v.proposal_followup_count ?? 3} onChange={e => s.set('proposal_followup_count', parseInt(e.target.value, 10) || 0)} />
        </div>
        <div>
          <label htmlFor="followGap">Days between each</label>
          <input id="followGap" type="number" min="1" max="30" value={v.proposal_followup_interval_days ?? 4} onChange={e => s.set('proposal_followup_interval_days', parseInt(e.target.value, 10) || 1)} />
        </div>
      </div>
    </SettingsCard>
  );
}

export default function EmailSettings() {
  return (<><OfficeAlerts /><Sending /><FollowUps /><EmailTemplatesCard /><EmailLoggingCard /></>);
}
