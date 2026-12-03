'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../../components/AppShell';
import AddressFields from '../../components/AddressFields';
import PopupModal from '../../components/PopupModal';
import DataTable from '../../components/DataTable';
import AddColumnButton from '../../components/AddColumnButton';
import MobileFab from '../../components/MobileFab';
import MobileOverflowMenu from '../../components/MobileOverflowMenu';
import CustomFieldCell from '../../components/CustomFieldCell';
import ComplianceVaultPanel from '../../components/ComplianceVaultPanel';
import AdminDeleteButton from '../../components/AdminDeleteButton';
import { COMPLIANCE_OVERALL } from '../../lib/compliance';
import { formatPhone, SERVICES_OFFERED } from '../../lib/constants';
import { buildSubInviteEmail, buildSubApplicationDeclinedEmail } from '../../lib/emailTemplates';
import { POLICY_NAMES, exemptPolicies, exemptDocTypes } from '../../lib/insurancePolicies';
import { useCustomColumns, updateCustomFieldValue } from '../../lib/customColumns';
import { exportToSheet, customColumnsToExport } from '../../lib/exportToSheet';
import { syncCompanyContact } from '../../lib/contactSync';
import { authedFetch } from '../../lib/aiFetch';
import { notify } from '../../lib/dialogs';
import { reviewBeforeSend } from '../../lib/sendPreview';
import { buildSubWelcomeEmail } from '../../lib/subOnboardingEmails';
import { requestSubDocuments } from '../../components/SubOnboardingPanel';
import LoadingScreen from '../../components/LoadingScreen';

const DECLINE_REASONS = [
  'COI information is incorrect or incomplete',
  'Liability coverage is insufficient',
  'W9 information is incorrect or incomplete',
  'Services offered don\u2019t match our current needs',
  'Unable to verify company information',
  'Other',
];

const SUBCONTRACTOR_TYPE = 'Subcontractor';

const EMPTY_FORM = {
  company_name: '', company_type: SUBCONTRACTOR_TYPE,
  street: '', unit: '', city: '', state: '', zip: '',
  contact_name: '', contact_phone: '', contact_email: '', crew_email: '', notes: '',
  w9_storage_path: '', coi_storage_path: '', coi_expires_at: '', services_offered: [],
};

const HEADER_MAP = {
  company_name: ['company', 'company name', 'name', 'subcontractor'],
  contact_name: ['contact', 'contact name'],
  contact_phone: ['phone', 'contact phone', 'phone number'],
  contact_email: ['email', 'contact email'],
  street: ['street', 'address', 'street address'],
  unit: ['unit', 'suite'],
  city: ['city'],
  state: ['state'],
  zip: ['zip', 'zip code', 'postal code'],
  notes: ['notes', 'note', 'comments'],
};
function normalizeHeader(h) { return (h || '').toString().trim().toLowerCase(); }
function mapRow(row) {
  const out = { company_type: SUBCONTRACTOR_TYPE };
  const keys = Object.keys(row);
  for (const [field, variants] of Object.entries(HEADER_MAP)) {
    const match = keys.find(k => variants.includes(normalizeHeader(k)));
    if (match && row[match] !== undefined && row[match] !== null) out[field] = String(row[match]).trim();
  }
  return out;
}

function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return '—';
  return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function coiStatus(expiresAt) {
  if (!expiresAt) return <span style={{ color: 'var(--ink-soft)' }}>Not on file</span>;
  const days = Math.floor((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24));
  if (days < 0) return <span style={{ color: '#a13f3f', fontWeight: 600 }}>Expired</span>;
  if (days <= 30) return <span style={{ color: '#a17c3f', fontWeight: 600 }}>Expires soon</span>;
  return <span style={{ color: '#3a6b45' }}>Current</span>;
}

// Plain text version of coiStatus for spreadsheets.
function coiStatusText(expiresAt) {
  if (!expiresAt) return 'Not on file';
  const days = Math.floor((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24));
  if (days < 0) return 'Expired';
  if (days <= 30) return 'Expires soon';
  return 'Current';
}

function subExportColumns(customColumns, complianceMap) {
  return [
    { label: 'Name', value: c => c.company_name },
    { label: 'Contact Name', value: c => c.contact_name },
    { label: 'Phone', value: c => (c.contact_phone ? formatPhone(c.contact_phone) : '') },
    { label: 'Email', value: c => c.contact_email },
    { label: 'Crew Email', value: c => c.crew_email },
    { label: 'Street', value: c => c.street },
    { label: 'Unit', value: c => c.unit },
    { label: 'City', value: c => c.city },
    { label: 'State', value: c => c.state },
    { label: 'Zip', value: c => c.zip },
    { label: 'Services Offered', value: c => c.services_offered },
    { label: 'Portal', value: c => (c.portal_invited_at ? 'Invited' : 'Not invited') },
    { label: 'Compliance', value: c => COMPLIANCE_OVERALL[complianceMap[c.id]]?.label || coiStatusText(c.coi_expires_at) },
    { label: 'COI Expires', value: c => c.coi_expires_at },
    { label: 'Notes', value: c => c.notes },
    ...customColumnsToExport(customColumns),
  ];
}

// A single green/red compliance signal for the mobile row list — expired,
// expiring within 30 days, or missing entirely all read as "needs
// attention" (red); anything else reads as compliant (green).
function coiCompliant(expiresAt) {
  if (!expiresAt) return false;
  const days = Math.floor((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24));
  return days > 30;
}

function fmtMessageTime(v) {
  if (!v) return '';
  return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Company-scoped thread with a sub, same sub_messages table the Sub
// Portal's own Messages page reads/writes — staff replies are a plain
// insert (already covered by the admin "for all" policy), no RPC needed
// on this side.
function SubMessagesPanel({ companyId }) {
  const [messages, setMessages] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('sub_messages').select('*').eq('company_id', companyId).order('created_at', { ascending: false });
    setMessages(data || []);
  }, [companyId]);

  useEffect(() => {
    load();
    supabase.rpc('mark_sub_messages_read', { target_company_id: companyId }).then(() => {});
    const channel = supabase.channel(`staff-sub-messages-${companyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sub_messages', filter: `company_id=eq.${companyId}` }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [companyId, load]);

  async function sendReply(e) {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    setSendError('');
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('sub_messages').insert({
      company_id: companyId,
      sender: 'staff',
      sender_email: user?.email,
      message: reply.trim(),
    });
    setSending(false);
    if (error) { setSendError(error.message); return; }
    setReply('');
    // Don't rely solely on the realtime subscription — refresh directly
    // so the reply shows up immediately.
    await load();
  }

  if (messages === null) return null;

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <h3>Messages</h3>
      <form onSubmit={sendReply} style={{ marginBottom: 14 }}>
        <textarea value={reply} onChange={e => setReply(e.target.value)} rows={2} placeholder="Reply to this subcontractor…" />
        {sendError && <div style={{ fontSize: 12, color: '#a13f3f', marginBottom: 8 }}>{sendError}</div>}
        <div className="section-actions">
          <button className="btn btn-primary btn-sm" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send'}</button>
        </div>
      </form>
      {messages.length === 0 && <div className="empty-state">No messages yet.</div>}
      {messages.map(m => (
        <div key={m.id} style={{ padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 12, color: m.sender === 'sub' ? 'var(--gold)' : 'var(--ink)' }}>
              {m.sender === 'sub' ? 'Subcontractor' : 'You'}
            </span>
            <span style={{ fontSize: 11, color: 'var(--ink-soft)' }}>{fmtMessageTime(m.created_at)}</span>
          </div>
          <p style={{ fontSize: 13, lineHeight: 1.5, margin: '3px 0 0', whiteSpace: 'pre-wrap' }}>{m.message}</p>
        </div>
      ))}
    </div>
  );
}

function SubcontractorStats({ companyId }) {
  const [workOrders, setWorkOrders] = useState(null);

  useEffect(() => {
    let active = true;
    supabase.from('work_orders').select('*, jobs(project_number, project_address, customer_name)').eq('company_id', companyId).order('created_at', { ascending: false })
      .then(({ data }) => { if (active) setWorkOrders(data || []); });
    return () => { active = false; };
  }, [companyId]);

  if (workOrders === null) return <div className="card"><div className="empty-state">Loading history…</div></div>;

  const completedJobIds = new Set(workOrders.filter(wo => wo.status === 'paid').map(wo => wo.job_id));
  const lastFive = [];
  const seenJobs = new Set();
  for (const wo of workOrders) {
    if (wo.status === 'paid' && !seenJobs.has(wo.job_id)) {
      seenJobs.add(wo.job_id);
      lastFive.push(wo);
      if (lastFive.length >= 5) break;
    }
  }
  const outstanding = workOrders.filter(wo => ['issued', 'accepted', 'completed', 'invoiced'].includes(wo.status));
  const outstandingTotal = outstanding.reduce((s, wo) => s + Number(wo.invoiced_amount ?? wo.amount ?? 0), 0);

  return (
    <div className="card">
      <h3>History with McLoud Construction</h3>
      <div className="portal-info-grid" style={{ marginBottom: 16 }}>
        <div>
          <div className="portal-info-label">Jobs Completed</div>
          <div className="portal-info-value">{completedJobIds.size}</div>
        </div>
        <div>
          <div className="portal-info-label">Outstanding Invoices</div>
          <div className="portal-info-value">{outstanding.length}</div>
        </div>
        <div>
          <div className="portal-info-label">Outstanding Amount</div>
          <div className="portal-info-value">{fmtMoney(outstandingTotal)}</div>
        </div>
      </div>

      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-soft)', marginBottom: 6 }}>Last 5 completed projects</div>
      {lastFive.length === 0 && <div className="empty-state">No completed projects yet.</div>}
      {lastFive.map(wo => (
        <div key={wo.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
          {wo.jobs ? `#${wo.jobs.project_number} — ${wo.jobs.project_address || wo.jobs.customer_name}` : 'Job details unavailable'}
        </div>
      ))}
    </div>
  );
}

export default function SubcontractorsPage() {
  const { session, loading } = useRequireAuth();
  const [subs, setSubs] = useState([]);
  const { customColumns, addColumn } = useCustomColumns('companies');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [search, setSearch] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState('');
  const [docViewerUrl, setDocViewerUrl] = useState(null); // null | 'loading' | signedUrl
  const [docViewerError, setDocViewerError] = useState('');
  const fileInputRef = useRef(null);
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    function checkSize() { setIsMobile(window.innerWidth < 900); }
    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, []);


  const [applications, setApplications] = useState([]);
  // company_id -> 'compliant' | 'expiring' | 'noncompliant' | 'exempt', from the compliance vault (migration 133)
  const [complianceMap, setComplianceMap] = useState({});
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [applyEmail, setApplyEmail] = useState('');
  const [applyCompanyHint, setApplyCompanyHint] = useState('');
  const [applySending, setApplySending] = useState(false);
  const [applyResult, setApplyResult] = useState('');
  const [reviewingApp, setReviewingApp] = useState(null);
  const [approving, setApproving] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [declineReasonOther, setDeclineReasonOther] = useState('');
  const [photoUrls, setPhotoUrls] = useState([]);

  function toggleService(service) {
    setForm(prev => ({
      ...prev,
      services_offered: (prev.services_offered || []).includes(service)
        ? prev.services_offered.filter(s => s !== service)
        : [...(prev.services_offered || []), service],
    }));
  }

  async function viewDoc(path) {
    setDocViewerError('');
    setDocViewerUrl('loading');
    try {
      const { data, error } = await supabase.storage.from('subcontractor-docs').createSignedUrl(path, 300);
      if (error) throw error;
      if (data?.signedUrl) setDocViewerUrl(data.signedUrl);
      else throw new Error('No file found at that path.');
    } catch (err) {
      setDocViewerUrl(null);
      setDocViewerError('Could not open file: ' + err.message);
    }
  }

  const loadSubs = useCallback(async () => {
    const [{ data }, { data: overview }] = await Promise.all([
      supabase.from('companies').select('*').eq('company_type', SUBCONTRACTOR_TYPE).order('company_name', { ascending: true }),
      supabase.rpc('sub_compliance_overview'),
    ]);
    if (data) setSubs(data);
    setComplianceMap(Object.fromEntries((overview || []).map(o => [o.company_id, o.overall])));
  }, []);

  const loadApplications = useCallback(async () => {
    const { data } = await supabase.from('subcontractor_applications').select('*').order('created_at', { ascending: false });
    if (data) setApplications(data);
  }, []);

  useEffect(() => {
    if (!session) return;
    loadApplications();
    const channel = supabase.channel('subcontractor-applications').on('postgres_changes', { event: '*', schema: 'public', table: 'subcontractor_applications' }, loadApplications).subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, loadApplications]);

  // An alert's "Review application" button lands here with the company's name.
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (openedFromLink.current || !applications.length) return;
    const wanted = new URLSearchParams(window.location.search).get('applicant');
    if (!wanted) return;
    openedFromLink.current = true;
    const same = applications.filter(a => (a.company_name || '').trim().toLowerCase() === wanted.trim().toLowerCase());
    const waiting = same.find(a => a.status === 'submitted');
    if (waiting) setReviewingApp(waiting);
    else notify(same.length ? `${wanted}'s application has already been reviewed.` : `No application from ${wanted} was found.`);
  }, [applications]);

  useEffect(() => {
    setDeclineMode(false);
    setDeclineReason('');
    setDeclineReasonOther('');
    setPhotoUrls([]);
    if (!reviewingApp || !reviewingApp.photo_storage_paths?.length) return;
    Promise.all(
      reviewingApp.photo_storage_paths.map(async path => {
        const { data } = await supabase.storage.from('subcontractor-docs').createSignedUrl(path, 300);
        return data?.signedUrl || null;
      })
    ).then(urls => setPhotoUrls(urls.filter(Boolean)));
  }, [reviewingApp]);

  async function sendApplicationInvite(e) {
    e.preventDefault();
    if (!applyEmail.trim()) return;
    const go = await reviewBeforeSend({
      to: applyEmail.trim(), ...buildSubInviteEmail({ applyUrl: `${window.location.origin}/subcontractor-apply/preview`, companyHint: applyCompanyHint.trim() }),
      note: 'Their personal link is created when you press Send.',
    });
    if (go === false) return;
    setApplySending(true);
    setApplyResult('');
    try {
      const { data: app, error } = await supabase.from('subcontractor_applications').insert({
        invited_email: applyEmail.trim(),
        invited_company_hint: applyCompanyHint.trim() || null,
        invited_by: session?.user?.email || null,
      }).select().single();
      if (error) throw error;

      const applyUrl = `${window.location.origin}/subcontractor-apply/${app.token}`;
      const { subject, html, text } = buildSubInviteEmail({ applyUrl, companyHint: applyCompanyHint.trim() });
      const res = await authedFetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: applyEmail.trim(), subject, html, text, category: 'subcontractor_invite', sentBy: session?.user?.email || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send invite email.');

      setApplyResult(`Invite sent to ${applyEmail.trim()}.`);
      setApplyEmail('');
      setApplyCompanyHint('');
      await loadApplications();
    } catch (err) {
      setApplyResult(`Failed: ${err.message}`);
    } finally {
      setApplySending(false);
    }
  }

  async function viewApplicationDoc(path) {
    setDocViewerError('');
    setDocViewerUrl('loading');
    try {
      const { data, error } = await supabase.storage.from('subcontractor-docs').createSignedUrl(path, 300);
      if (error) throw error;
      if (data?.signedUrl) setDocViewerUrl(data.signedUrl);
      else throw new Error('No file found at that path.');
    } catch (err) {
      setDocViewerUrl(null);
      setDocViewerError('Could not open file: ' + err.message);
    }
  }

  async function approveApplication(app) {
    const to = app.contact_email || app.invited_email;
    const asks = ['w9', 'coi_gl', 'coi_wc', 'coi_auto', 'agreement', ...(app.has_license === false ? [] : ['license'])].filter(k => !exemptDocTypes(app.insurance_policies).includes(k));
    const preview = buildSubWelcomeEmail({ companyName: app.company_name, items: asks, hasAgent: Boolean(app.insurance_agent_email) });
    if (to && (await reviewBeforeSend({ to, ...preview, okLabel: 'Approve and send' })) === false) return;
    setApproving(true);
    try {
      const { data: company, error } = await supabase.from('companies').insert({
        company_name: app.company_name,
        company_type: SUBCONTRACTOR_TYPE,
        street: app.street, unit: app.unit, city: app.city, state: app.state, zip: app.zip,
        contact_name: app.contact_name, contact_phone: app.contact_phone, contact_email: app.contact_email,
        notes: app.notes,
        w9_storage_path: app.w9_storage_path,
        coi_storage_path: app.coi_storage_path,
        coi_expires_at: app.coi_expires_at,
        agent_name: app.insurance_agent_name,
        agent_email: app.insurance_agent_email,
        insurance_policies: app.insurance_policies || [],
        services_offered: app.services_offered,
      }).select().single();
      if (error) throw error;
      await syncCompanyContact({
        companyId: company.id,
        companyName: app.company_name,
        name: app.contact_name,
        phone: app.contact_phone,
        email: app.contact_email,
      });
      const { error: statusError } = await supabase.from('subcontractor_applications').update({
        status: 'approved', reviewed_at: new Date().toISOString(), created_company_id: company.id,
      }).eq('id', app.id);
      if (statusError) throw statusError;

      try {
        const result = await requestSubDocuments({
          companyId: company.id, needsLicense: app.has_license !== false,
          agentName: app.insurance_agent_name, agentEmail: app.insurance_agent_email,
        });
        if (result.failed.length) notify(`Approved, but an email did not send: ${result.failed.join('; ')}`);
      } catch (err) {
        notify(`Approved, but the documents were not requested: ${err.message} Open the subcontractor and press Request documents.`);
      }

      setReviewingApp(null);
      await Promise.all([loadApplications(), loadSubs()]);
    } catch (err) {
      notify('Failed to approve: ' + err.message);
    } finally {
      setApproving(false);
    }
  }

  async function submitDecline(app) {
    const reason = declineReason === 'Other' ? declineReasonOther.trim() : declineReason;
    if (!reason) return;
    const to = app.contact_email || app.invited_email;
    if (to && (await reviewBeforeSend({ to, ...buildSubApplicationDeclinedEmail({ companyName: app.company_name, reason }), okLabel: 'Decline and send' })) === false) return;
    setDeclining(true);
    try {
      const { error: statusError } = await supabase.from('subcontractor_applications').update({
        status: 'declined', reviewed_at: new Date().toISOString(), decline_reason: reason,
      }).eq('id', app.id);
      if (statusError) throw statusError;

      const toEmail = app.contact_email || app.invited_email;
      if (toEmail) {
        const { subject, html, text } = buildSubApplicationDeclinedEmail({ companyName: app.company_name, reason });
        authedFetch('/api/send-email', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: toEmail, subject, html, text, category: 'subcontractor_application_declined', sentBy: session?.user?.email || null }),
        }).catch(() => {});
      }

      setDeclineMode(false);
      setDeclineReason('');
      setDeclineReasonOther('');
      setReviewingApp(null);
      await loadApplications();
    } catch (err) {
      notify('Failed to decline: ' + err.message);
    } finally {
      setDeclining(false);
    }
  }

  useEffect(() => {
    if (!session) return;
    loadSubs();
    const channel = supabase.channel('subcontractors').on('postgres_changes', { event: '*', schema: 'public', table: 'companies' }, loadSubs).subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, loadSubs]);

  function update(field, value) {
    if (field === 'contact_phone') value = formatPhone(value);
    setForm(prev => ({ ...prev, [field]: value }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!form.company_name.trim()) return;
    setSaving(true);
    setSaveError('');
    // W-9/COI paths AND the COI date are owned by the compliance vault now
    // (migration 133). Writing this form's copy back would overwrite a newer
    // approved certificate with whatever was loaded when the popup opened.
    const { w9_storage_path, coi_storage_path, coi_expires_at, ...rest } = form;
    const payload = { ...rest, company_type: SUBCONTRACTOR_TYPE };
    let companyId = editingId;
    let mutationError;
    if (editingId) {
      ({ error: mutationError } = await supabase.from('companies').update(payload).eq('id', editingId));
    } else {
      const { data, error: insertError } = await supabase.from('companies').insert(payload).select().single();
      companyId = data ? data.id : null;
      mutationError = insertError;
    }
    if (mutationError) {
      setSaving(false);
      setSaveError(mutationError.message);
      return;
    }
    if (companyId) {
      await syncCompanyContact({
        companyId,
        companyName: form.company_name,
        name: form.contact_name,
        phone: form.contact_phone,
        email: form.contact_email,
      });
    }
    setSaving(false);
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
    // Don't rely solely on the realtime subscription — refresh directly
    // so the change shows up immediately.
    await loadSubs();
  }

  function startEdit(c) {
    setForm({ ...EMPTY_FORM, ...c, contact_phone: formatPhone(c.contact_phone), services_offered: c.services_offered || [] });
    setEditingId(c.id);
    setShowForm(true);
  }

  function cancelForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
    setInviteResult('');
  }

  async function saveCustomField(sub, key, value) {
    try {
      const nextFields = await updateCustomFieldValue('companies', sub.id, sub.custom_fields, key, value);
      setSubs(prev => prev.map(s => (s.id === sub.id ? { ...s, custom_fields: nextFields } : s)));
    } catch (err) {
      notify('Failed to save: ' + err.message);
    }
  }

  async function invitePortal(c) {
    if (!c.contact_email) { setInviteResult('Add a contact email before inviting.'); return; }
    setInviting(true);
    setInviteResult('');
    const emails = [c.contact_email];
    if (c.crew_email && c.crew_email !== c.contact_email) emails.push(c.crew_email);
    // Not supabase.auth.signInWithOtp() — that sends through Supabase
    // Auth's own built-in mailer, separate infrastructure from every
    // other email in this app, heavily rate-limited, and known to
    // silently drop sends without an error — the "says it worked, never
    // arrives" symptom, and it never showed up in Communications Log
    // either since it bypassed sendMail()/logCommunication() entirely.
    // /api/portal/send-invite (originally built for the customer-side
    // invite, see page.js's invitePortal) generates the link server-side
    // and sends it the same way every other email in the app does.
    const { data: { session: adminSession } } = await supabase.auth.getSession();
    for (const email of emails) {
      const res = await fetch('/api/portal/send-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: adminSession?.access_token,
          email,
          customerName: c.company_name,
          redirectTo: `${window.location.origin}/sub-portal/dashboard`,
          portalLabel: 'subcontractor portal',
          category: 'subcontractor_invite',
        }),
      });
      const data = await res.json();
      if (!res.ok) { setInviting(false); setInviteResult(`Failed to invite ${email}: ${data.error || 'unknown error'}`); return; }
    }
    const now = new Date().toISOString();
    const { error: upsertError } = await supabase.from('sub_portal_users').upsert(
      [
        { company_id: c.id, email: c.contact_email, role: 'admin', invited_at: now },
        ...(c.crew_email && c.crew_email !== c.contact_email ? [{ company_id: c.id, email: c.crew_email, role: 'crew', invited_at: now }] : []),
      ],
      { onConflict: 'company_id,email' }
    );
    if (upsertError) { setInviting(false); setInviteResult(`Invited via email, but failed to record portal access: ${upsertError.message}`); return; }
    const { error: updateError } = await supabase.from('companies').update({ portal_invited_at: now }).eq('id', c.id);
    setInviting(false);
    if (updateError) { setInviteResult(`Invited, but failed to update the invite timestamp: ${updateError.message}`); return; }
    setInviteResult(`Invited ${emails.join(' and ')}. Every future work order for this sub will show up automatically — no need to re-invite. They can add more logins themselves under Settings once inside the portal.`);
    await loadSubs();
  }

  async function handleImportFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setImporting(true);
    setImportResult('');
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const mapped = rows.map(mapRow).filter(c => c.company_name && c.company_name.trim());
      if (mapped.length === 0) {
        setImportResult('No rows with a recognizable company name column were found.');
        return;
      }
      const { error } = await supabase.from('companies').insert(mapped);
      if (error) throw error;
      setImportResult(`Imported ${mapped.length} subcontractor${mapped.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setImportResult(`Import failed: ${err.message}`);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  const filtered = subs.filter(c => !search.trim() || (c.company_name || '').toLowerCase().includes(search.toLowerCase()));

  function exportSubs() {
    exportToSheet({ fileName: 'subcontractors', sheetName: 'Subcontractors', columns: subExportColumns(customColumns, complianceMap), rows: filtered });
  }

  if (loading || !session) return <LoadingScreen />;

  return (
    <AppShell>
      <div className="container container-wide">
        <div className="top-actions">
          <h2 style={{ margin: 0, color: 'var(--heading)' }}>Subcontractors</h2>
          {!isMobile && (
            <div style={{ display: 'flex', gap: 10 }}>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} style={{ display: 'none' }} />
              <Link href="/subcontractors/compliance" className="btn">Compliance</Link>
              <button className="btn" onClick={() => fileInputRef.current?.click()} disabled={importing}>
                {importing ? 'Importing…' : '↑ Import from Excel'}
              </button>
              <button className="btn" onClick={() => { setApplyModalOpen(true); setApplyResult(''); }}>+ Invite a Subcontractor</button>
              <AddColumnButton addColumn={addColumn} />
              <button className="btn btn-primary" onClick={() => setShowForm(true)}>+ Add subcontractor</button>
            </div>
          )}
          {isMobile && (
            <MobileOverflowMenu>
              <Link href="/subcontractors/compliance" className="btn">Compliance</Link>
              <button className="btn btn-sm" onClick={exportSubs}>↓ Export to Excel</button>
              <AddColumnButton addColumn={addColumn} />
            </MobileOverflowMenu>
          )}
        </div>

        {isMobile && (
          <MobileFab
            label="Add subcontractor"
            items={[
              { label: '+ Invite a Subcontractor', primary: true, onClick: () => { setApplyModalOpen(true); setApplyResult(''); } },
              { label: '+ Add subcontractor manually', onClick: () => setShowForm(true) },
            ]}
          />
        )}

        {importResult && (
          <div className="card" style={{ fontSize: 13, color: importResult.startsWith('Import failed') ? '#a13f3f' : '#3a6b45' }}>
            {importResult}
            <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 6 }}>
              Recognized columns: Company Name, Contact Name/Phone/Email, Street/Unit/City/State/Zip, Notes.
            </div>
          </div>
        )}

        <PopupModal open={showForm} onClose={cancelForm} maxWidth={920}>
            <h3>{editingId ? 'Edit subcontractor' : 'New subcontractor'}</h3>
            <form onSubmit={submit}>
            <div className="sub-popup-grid">
              <div className="sub-popup-main">
                <label>Company / subcontractor name *</label>
                <input value={form.company_name} onChange={e => update('company_name', e.target.value)} required />
                <label style={{ marginTop: 12 }}>Address</label>
                <AddressFields prefix="" values={form} onChange={update} placesEnabled />
                <div className="two-col" style={{ marginTop: 12 }}>
                  <div><label>Contact name</label><input value={form.contact_name} onChange={e => update('contact_name', e.target.value)} /></div>
                  <div><label>Contact phone</label><input value={form.contact_phone} onChange={e => update('contact_phone', e.target.value)} placeholder="(555) 555-5555" /></div>
                  <div><label>Admin email (login)</label><input type="email" value={form.contact_email} onChange={e => update('contact_email', e.target.value)} /></div>
                  <div><label>Crew email (optional, read-only login)</label><input type="email" value={form.crew_email} onChange={e => update('crew_email', e.target.value)} placeholder="shared crew inbox, if any" /></div>
                </div>
                <label style={{ marginTop: 12 }}>Notes</label>
                <textarea className="sub-popup-notes" value={form.notes} onChange={e => update('notes', e.target.value)} />
              </div>

              <div className="sub-popup-sidebar">
                {editingId && (
                  <div className="sub-popup-invite-row">
                    <button type="button" className="btn btn-sm" onClick={() => invitePortal(form)} disabled={inviting}>
                      {inviting ? 'Inviting…' : (form.portal_invited_at ? 'Re-send Portal Invite' : 'Invite to Subcontractor Portal')}
                    </button>
                  </div>
                )}
                <div className="sub-popup-sidebar-block">
                  <div className="sub-popup-sidebar-title">Compliance</div>
                  {editingId ? (
                    <ComplianceVaultPanel companyId={editingId} onViewDoc={viewDoc} onChanged={loadSubs} />
                  ) : (
                    <div style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>Save this subcontractor first, then compliance documents can be uploaded here.</div>
                  )}
                </div>

                <div className="sub-popup-sidebar-block sub-popup-services-block">
                  <div className="sub-popup-sidebar-title">Services offered</div>
                  <div className="sub-popup-services">
                    {SERVICES_OFFERED.map(service => (
                      <label key={service} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 400, cursor: 'pointer', marginBottom: 5 }}>
                        <input type="checkbox" style={{ width: 'auto' }} checked={(form.services_offered || []).includes(service)} onChange={() => toggleService(service)} />
                        {service}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {saveError && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{saveError}</div>}
            <div className="section-actions">
              <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Saving…' : (editingId ? 'Save changes' : 'Save subcontractor')}</button>
              {editingId && (
                <AdminDeleteButton
                  kind="company"
                  recordId={editingId}
                  name={form.company_name}
                  onDeleted={() => { cancelForm(); loadSubs(); }}
                />
              )}
            </div>
            {inviteResult && <div style={{ fontSize: 12, color: inviteResult.startsWith('Failed') ? '#a13f3f' : '#3a6b45', marginTop: 8 }}>{inviteResult}</div>}
            </form>
            {editingId && <div style={{ marginTop: 24 }}><SubcontractorStats companyId={editingId} /></div>}
            {editingId && <SubMessagesPanel companyId={editingId} />}
        </PopupModal>

        <PopupModal open={applyModalOpen} onClose={() => setApplyModalOpen(false)} maxWidth={460}>
          <h3 style={{ margin: '0 0 4px', color: 'var(--heading)' }}>Invite a Subcontractor</h3>
          <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '0 0 16px' }}>
            Send a link so a prospective subcontractor can submit their company info, W9, and COI themselves — no account needed.
            You'll review it here before they're added.
          </p>
          <form onSubmit={sendApplicationInvite}>
            <label>Email *</label>
            <input type="email" value={applyEmail} onChange={e => setApplyEmail(e.target.value)} required />
            <label style={{ marginTop: 10 }}>Company name (optional)</label>
            <input value={applyCompanyHint} onChange={e => setApplyCompanyHint(e.target.value)} placeholder="If you already know it" />
            {applyResult && <div style={{ fontSize: 12.5, marginTop: 10, color: applyResult.startsWith('Failed') ? '#a13f3f' : '#3a6b45' }}>{applyResult}</div>}
            <div className="section-actions">
              <button className="btn btn-primary btn-sm" type="submit" disabled={applySending}>{applySending ? 'Sending…' : 'Send Invite'}</button>
            </div>
          </form>
        </PopupModal>

        <PopupModal open={!!reviewingApp} onClose={() => setReviewingApp(null)} maxWidth={640}>
          {reviewingApp && (
            <div className="sub-review-modal">
              <h3 style={{ margin: '0 0 6px', color: 'var(--heading)', fontSize: 20 }}>{reviewingApp.company_name || reviewingApp.invited_email}</h3>
              <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '0 0 22px' }}>Submitted application — review before adding as a subcontractor.</p>

              <div className="sub-review-grid">
                <div className="sub-review-field">
                  <div className="sub-review-label">Contact</div>
                  <div className="sub-review-value">{reviewingApp.contact_name || '—'}</div>
                  <div className="sub-review-subvalue">{reviewingApp.contact_email}{reviewingApp.contact_phone ? ` · ${formatPhone(reviewingApp.contact_phone)}` : ''}</div>
                </div>
                <div className="sub-review-field">
                  <div className="sub-review-label">Address</div>
                  <div className="sub-review-value">{[reviewingApp.street, reviewingApp.unit].filter(Boolean).join(' ') || '—'}</div>
                  <div className="sub-review-subvalue">{[reviewingApp.city, reviewingApp.state, reviewingApp.zip].filter(Boolean).join(', ')}</div>
                </div>
                <div className="sub-review-field">
                  <div className="sub-review-label">Services Offered</div>
                  <div className="sub-review-value">{(reviewingApp.services_offered || []).join(', ') || '—'}</div>
                </div>
                {!reviewingApp.insurance_policies?.length && (
                  <div className="sub-review-field">
                    <div className="sub-review-label">Insurance Agent</div>
                    <div className="sub-review-value">{reviewingApp.insurance_agent_name || 'Not given'}</div>
                    <div className="sub-review-subvalue">{[reviewingApp.insurance_agent_email, reviewingApp.insurance_agent_phone && formatPhone(reviewingApp.insurance_agent_phone)].filter(Boolean).join(' · ')}</div>
                  </div>
                )}
                <div className="sub-review-field">
                  <div className="sub-review-label">Trade License</div>
                  <div className="sub-review-value">{reviewingApp.has_license === false ? 'Says they hold none' : 'Will be requested'}</div>
                </div>
                {exemptPolicies(reviewingApp.insurance_policies).length > 0 && (
                  <div className="sub-review-field" style={{ gridColumn: '1 / -1', borderLeft: '3px solid #b7791f', paddingLeft: 10 }}>
                    <div className="sub-review-label">Follow up: says exempt</div>
                    {exemptPolicies(reviewingApp.insurance_policies).map(p => <div key={p.type} className="sub-review-value">{POLICY_NAMES[p.type]}{p.exempt_reason ? `: ${p.exempt_reason}` : ''}</div>)}
                    <div className="sub-review-subvalue">Ask for proof, such as the state exemption or rejection form. We will not email anyone for these certificates, and they stay required until you change this company&apos;s requirements.</div>
                  </div>
                )}
                {reviewingApp.insurance_policies?.some(p => p.carried) && (
                  <div className="sub-review-field" style={{ gridColumn: '1 / -1' }}>
                    <div className="sub-review-label">Policies</div>
                    {reviewingApp.insurance_policies.filter(p => p.carried).map((p, i) => (
                      <div key={i} style={{ marginBottom: 8 }}>
                        <div className="sub-review-value">{p.description || POLICY_NAMES[p.type]}: {p.carrier}, {p.policy_number}{p.same_policy_as ? ` (same policy as ${POLICY_NAMES[p.same_policy_as].toLowerCase()})` : ''}</div>
                        <div className="sub-review-subvalue">Effective {p.effective_date}, expires {p.expiry_date}</div>
                        <div className="sub-review-subvalue">{[p.agent_name, p.agency, p.agent_email, p.agent_phone && formatPhone(p.agent_phone)].filter(Boolean).join(' · ')}</div>
                      </div>
                    ))}
                  </div>
                )}
                {reviewingApp.notes && (
                  <div className="sub-review-field" style={{ gridColumn: '1 / -1' }}>
                    <div className="sub-review-label">Notes</div>
                    <div className="sub-review-value">{reviewingApp.notes}</div>
                  </div>
                )}
              </div>

              <div className="section-actions" style={{ marginTop: 20 }}>
                {reviewingApp.w9_storage_path && <button type="button" className="btn btn-sm" onClick={() => viewApplicationDoc(reviewingApp.w9_storage_path)}>View W9</button>}
                {reviewingApp.coi_storage_path && <button type="button" className="btn btn-sm" onClick={() => viewApplicationDoc(reviewingApp.coi_storage_path)}>View COI</button>}
              </div>

              {photoUrls.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <div className="sub-review-label" style={{ marginBottom: 8 }}>Photos of Previous Work</div>
                  <div className="sub-review-photo-grid">
                    {photoUrls.map((url, i) => (
                      <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="sub-review-photo">
                        <img src={url} alt={`Previous work ${i + 1}`} />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {!declineMode ? (
                <div className="section-actions" style={{ marginTop: 26, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
                  <button className="btn btn-primary btn-sm" onClick={() => approveApplication(reviewingApp)} disabled={approving}>
                    {approving ? 'Adding…' : 'Approve & Add as Subcontractor'}
                  </button>
                  <button className="btn btn-sm btn-danger" onClick={() => setDeclineMode(true)}>Decline</button>
                </div>
              ) : (
                <div style={{ marginTop: 26, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
                  <label>Reason for declining</label>
                  <select value={declineReason} onChange={e => setDeclineReason(e.target.value)}>
                    <option value="">Select a reason…</option>
                    {DECLINE_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  {declineReason === 'Other' && (
                    <>
                      <label>Details</label>
                      <textarea value={declineReasonOther} onChange={e => setDeclineReasonOther(e.target.value)} rows={2} />
                    </>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--ink-soft)', marginTop: 8 }}>
                    We'll include this reason in the email letting them know, so they have a baseline to work from.
                  </div>
                  <div className="section-actions" style={{ marginTop: 12 }}>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => submitDecline(reviewingApp)}
                      disabled={declining || !declineReason || (declineReason === 'Other' && !declineReasonOther.trim())}
                    >
                      {declining ? 'Sending…' : 'Confirm Decline & Send Email'}
                    </button>
                    <button className="btn btn-sm" onClick={() => setDeclineMode(false)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </PopupModal>

        <style jsx>{`
          .sub-mobile-list{ display: flex; flex-direction: column; }
          .sub-mobile-row{
            display: flex; align-items: center; gap: 12px; width: 100%;
            padding: 16px 4px; border: none; border-bottom: 1px solid var(--line);
            background: transparent; text-align: left; cursor: pointer; font-family: inherit;
          }
          .sub-mobile-row:active{ background: var(--panel); }
          .sub-coi-dot{
            flex-shrink: 0; width: 10px; height: 10px; border-radius: 50%;
          }
          .sub-coi-dot.ok{ background: #3a6b45; }
          .sub-coi-dot.warn{ background: #a13f3f; }
          .sub-mobile-row-text{ display: flex; flex-direction: column; gap: 2px; min-width: 0; }
          .sub-mobile-row-name{ font-size: 14.5px; font-weight: 600; color: var(--heading); }
          .sub-mobile-row-contact{ font-size: 12.5px; color: var(--ink-soft); }
        `}</style>

        <style jsx global>{`
          .sub-review-grid{ display: grid; grid-template-columns: 1fr 1fr; gap: 20px 28px; }
          @media (max-width: 560px){ .sub-review-grid{ grid-template-columns: 1fr; } }
          .sub-review-label{ font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-soft); margin-bottom: 5px; }
          .sub-review-value{ font-size: 14px; color: var(--heading); line-height: 1.5; }
          .sub-review-subvalue{ font-size: 12px; color: var(--ink-soft); margin-top: 2px; }
          .sub-review-photo-grid{ display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
          .sub-review-photo{ display: block; border-radius: 6px; overflow: hidden; border: 1px solid var(--panel-line); }
          .sub-review-photo img{ width: 100%; height: 90px; object-fit: cover; display: block; }
        `}</style>

        {applications.filter(a => a.status === 'submitted').length > 0 && (
          <div className="card">
            <h3>Pending Applications</h3>
            {applications.filter(a => a.status === 'submitted').map(a => {
              const label = a.company_name || a.invited_company_hint || a.invited_email || 'Untitled application';
              return (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
                  <div>
                    <b>{label}</b>{' '}
                    {a.invited_email && a.invited_email !== label && <span style={{ color: 'var(--ink-soft)' }}>{a.invited_email}</span>}
                    <span className="badge badge-active" style={{ marginLeft: 10 }}>Submitted — needs review</span>
                  </div>
                  <button className="btn btn-sm" onClick={() => setReviewingApp(a)}>Review</button>
                </div>
              );
            })}
          </div>
        )}

        <div className="search-bar">
          <input placeholder="Search subcontractors…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {filtered.length === 0 && <div className="empty-state">No subcontractors yet.</div>}
        {filtered.length > 0 && isMobile && (
          <div className="sub-mobile-list">
            {filtered.map(c => (
              <button
                key={c.id}
                className="sub-mobile-row"
                onClick={() => startEdit(c)}
              >
                <span className={`sub-coi-dot ${(complianceMap[c.id] ? ['compliant', 'exempt'].includes(complianceMap[c.id]) : coiCompliant(c.coi_expires_at)) ? 'ok' : 'warn'}`} aria-hidden="true" />
                <span className="sub-mobile-row-text">
                  <span className="sub-mobile-row-name">{c.company_name}</span>
                  <span className="sub-mobile-row-contact">{c.contact_name || 'No contact on file'}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {filtered.length > 0 && !isMobile && (
          <DataTable
            getRowKey={c => c.id}
            onRowClick={startEdit}
            rows={filtered}
            exportFileName="subcontractors"
            exportSheetName="Subcontractors"
            exportColumns={subExportColumns(customColumns, complianceMap)}
            columns={[
              { key: 'company_name', label: 'Name', defaultWidth: 220, render: c => c.company_name },
              { key: 'city', label: 'City', defaultWidth: 150, render: c => c.city || '—' },
              { key: 'contact_name', label: 'Contact Name', defaultWidth: 160, render: c => c.contact_name || '—' },
              { key: 'contact_phone', label: 'Phone', defaultWidth: 150, filterValue: c => formatPhone(c.contact_phone), render: c => c.contact_phone ? formatPhone(c.contact_phone) : '—' },
              { key: 'contact_email', label: 'Email', defaultWidth: 220, render: c => c.contact_email || '—' },
              { key: 'portal', label: 'Portal', defaultWidth: 110, filterable: false, render: c => c.portal_invited_at ? <span style={{ color: '#3a6b45', fontWeight: 600 }}>Invited</span> : <span style={{ color: 'var(--ink-soft)' }}>Not invited</span> },
              {
                key: 'coi', label: 'Compliance', defaultWidth: 140, filterable: false,
                render: c => {
                  const def = COMPLIANCE_OVERALL[complianceMap[c.id]];
                  return def ? <span style={{ color: def.color, fontWeight: 600 }}>{def.label}</span> : coiStatus(c.coi_expires_at);
                },
              },
              ...customColumns.map(col => ({
                key: `custom:${col.column_key}`,
                label: col.label,
                defaultWidth: 150,
                stopClickPropagation: true,
                filterValue: c => c.custom_fields?.[col.column_key] ?? '',
                sortValue: c => c.custom_fields?.[col.column_key] ?? '',
                render: c => (
                  <CustomFieldCell
                    column={col}
                    value={c.custom_fields?.[col.column_key]}
                    onSave={value => saveCustomField(c, col.column_key, value)}
                  />
                ),
              })),
              {
                key: 'actions', label: '', defaultWidth: 90, filterable: false, stopClickPropagation: true,
                render: c => <AdminDeleteButton kind="company" recordId={c.id} name={c.company_name} onDeleted={loadSubs} />,
              },
            ]}
          />
        )}
      </div>

      <DocViewerOverlay
        url={docViewerUrl}
        error={docViewerError}
        onClose={() => { setDocViewerUrl(null); setDocViewerError(''); }}
      />
    </AppShell>
  );
}

function DocViewerOverlay({ url, error, onClose }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  if (!mounted || (!url && !error)) return null;

  return createPortal(
    <div className="doc-viewer-overlay" onClick={onClose}>
      <div className="doc-viewer-box" onClick={e => e.stopPropagation()}>
        <button className="doc-viewer-close" onClick={onClose} aria-label="Close">×</button>
        {url === 'loading' && <div className="doc-viewer-status">Loading…</div>}
        {error && <div className="doc-viewer-status doc-viewer-error">{error}</div>}
        {url && url !== 'loading' && <iframe src={url} title="Document viewer" className="doc-viewer-frame" />}
      </div>

      <style jsx global>{`
        .doc-viewer-overlay{
          position: fixed; inset: 0; background: rgba(0,0,0,0.65); z-index: 1200;
          display: flex; align-items: center; justify-content: center; padding: 30px;
        }
        .doc-viewer-box{
          position: relative; width: 100%; height: 100%; max-width: 1000px; background: #fff;
          border-radius: 8px; overflow: hidden; box-shadow: 0 20px 60px rgba(0,0,0,0.4);
          display: flex; align-items: center; justify-content: center;
        }
        .doc-viewer-frame{ width: 100%; height: 100%; border: none; }
        .doc-viewer-status{ font-size: 14px; color: #444; padding: 40px; text-align: center; }
        .doc-viewer-error{ color: #a13f3f; max-width: 360px; }
        .doc-viewer-close{
          position: absolute; top: 12px; right: 12px; width: 32px; height: 32px; border-radius: 50%;
          border: none; background: rgba(20,18,14,0.75); color: #fff; font-size: 18px; line-height: 1;
          cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 1;
        }
        .doc-viewer-close:hover{ background: rgba(20,18,14,0.9); }
      `}</style>
    </div>,
    document.body
  );
}
