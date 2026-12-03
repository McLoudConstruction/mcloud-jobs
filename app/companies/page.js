'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../../components/AppShell';
import AddressFields from '../../components/AddressFields';
import PopupModal from '../../components/PopupModal';
import TouchTimeline from '../../components/TouchTimeline';
import AdminDeleteButton from '../../components/AdminDeleteButton';
import SendEmailButton from '../../components/SendEmailButton';
import DataTable from '../../components/DataTable';
import AddColumnButton from '../../components/AddColumnButton';
import CustomFieldCell from '../../components/CustomFieldCell';
import MobileFab from '../../components/MobileFab';
import MobileOverflowMenu from '../../components/MobileOverflowMenu';
import { formatPhone } from '../../lib/constants';
import { useCustomColumns, updateCustomFieldValue } from '../../lib/customColumns';
import { syncCompanyContact } from '../../lib/contactSync';
import { exportToSheet, customColumnsToExport } from '../../lib/exportToSheet';
import { notify } from '../../lib/dialogs';
import LoadingScreen from '../../components/LoadingScreen';

const COMPANY_TYPES = ['Management Company', 'Ownership Group', 'REIT', 'Developer', 'Other'];

const EMPTY_FORM = {
  company_name: '', company_type: '',
  street: '', unit: '', city: '', state: '', zip: '',
  contact_name: '', contact_phone: '', contact_email: '', notes: '',
  do_not_contact: false, do_not_contact_reason: '', is_test: false,
};

const HEADER_MAP = {
  company_name: ['company', 'company name', 'name', 'organization'],
  company_type: ['type', 'company type', 'category'],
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
  const out = {};
  const keys = Object.keys(row);
  for (const [field, variants] of Object.entries(HEADER_MAP)) {
    const match = keys.find(k => variants.includes(normalizeHeader(k)));
    if (match && row[match] !== undefined && row[match] !== null) out[field] = String(row[match]).trim();
  }
  return out;
}

function companyExportColumns(customColumns) {
  return [
    { label: 'Company Name', value: c => c.company_name },
    { label: 'Type', value: c => c.company_type },
    { label: 'Street', value: c => c.street },
    { label: 'Unit', value: c => c.unit },
    { label: 'City', value: c => c.city },
    { label: 'State', value: c => c.state },
    { label: 'Zip', value: c => c.zip },
    { label: 'Contact Name', value: c => c.contact_name },
    { label: 'Phone', value: c => (c.contact_phone ? formatPhone(c.contact_phone) : '') },
    { label: 'Email', value: c => c.contact_email },
    { label: 'Notes', value: c => c.notes },
    ...customColumnsToExport(customColumns),
  ];
}

export default function CompaniesPage() {
  const { session, loading } = useRequireAuth();
  const [companies, setCompanies] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [search, setSearch] = useState('');
  const [showTest, setShowTest] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState('');
  const fileInputRef = useRef(null);
  const { customColumns, addColumn } = useCustomColumns('companies');
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    function checkSize() { setIsMobile(window.innerWidth < 900); }
    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, []);

  const loadCompanies = useCallback(async () => {
    const { data } = await supabase.from('companies').select('*').or('company_type.is.null,company_type.neq.Subcontractor').order('company_name', { ascending: true });
    if (data) setCompanies(data);
  }, []);

  useEffect(() => {
    if (!session) return;
    loadCompanies();
    const channel = supabase.channel('companies').on('postgres_changes', { event: '*', schema: 'public', table: 'companies' }, loadCompanies).subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, loadCompanies]);

  function update(field, value) {
    if (field === 'contact_phone') value = formatPhone(value);
    setForm(prev => ({ ...prev, [field]: value }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!form.company_name.trim()) return;
    setSaving(true);

    let companyId = editingId;
    let mutationError;
    // The date is stamped by the database when the flag changes, so never send it back.
    const payload = { ...form };
    delete payload.do_not_contact_at;
    if (!payload.do_not_contact) payload.do_not_contact_reason = '';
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

    // A contact name on this form becomes a real, linked Person in
    // People — but only if it's a genuinely new name for this company.
    // See lib/contactSync.js for why this never touches an existing
    // linked Person's details.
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
    setSaveError('');
    // Don't rely solely on the realtime subscription — refresh directly
    // so the change shows up immediately.
    await loadCompanies();
  }

  function startEdit(c) {
    setForm({ ...EMPTY_FORM, ...c, contact_phone: formatPhone(c.contact_phone) });
    setEditingId(c.id);
    setShowForm(true);
  }

  function cancelForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  }

  async function saveCustomField(company, key, value) {
    try {
      const nextFields = await updateCustomFieldValue('companies', company.id, company.custom_fields, key, value);
      setCompanies(prev => prev.map(c => (c.id === company.id ? { ...c, custom_fields: nextFields } : c)));
    } catch (err) {
      notify('Failed to save: ' + err.message);
    }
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
      setImportResult(`Imported ${mapped.length} compan${mapped.length === 1 ? 'y' : 'ies'}.`);
    } catch (err) {
      setImportResult(`Import failed: ${err.message}`);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  const testCount = companies.filter(c => c.is_test).length;
  const filtered = companies.filter(c => {
    if (c.is_test && !showTest) return false;
    if (!search.trim()) return true;
    return (c.company_name || '').toLowerCase().includes(search.toLowerCase());
  });

  // Rows the table currently shows (after column filters and sorting), so the
  // header Export button matches what is on screen. Only the count is kept in
  // state; the rows live in a ref so reporting them cannot cause a render loop.
  const visibleRowsRef = useRef(null);
  const [visibleCount, setVisibleCount] = useState(null);

  function exportCompanies() {
    exportToSheet({ fileName: 'companies', sheetName: 'Companies', columns: companyExportColumns(customColumns), rows: visibleRowsRef.current || filtered });
  }

  if (loading || !session) return <LoadingScreen />;

  return (
    <AppShell>
      <div className="container">
        <div className="top-actions">
          <h2 style={{ margin: 0, color: 'var(--heading)' }}>Company Database</h2>
          {!isMobile && (
            <div style={{ display: 'flex', gap: 10 }}>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} style={{ display: 'none' }} />
              <button className="btn" onClick={() => fileInputRef.current?.click()} disabled={importing}>
                {importing ? 'Importing…' : '↑ Import from Excel'}
              </button>
              <button className="btn" onClick={exportCompanies} disabled={filtered.length === 0}>
                ↓ Export to Excel ({visibleCount ?? filtered.length})
              </button>
              <AddColumnButton addColumn={addColumn} />
              <button className="btn btn-primary" onClick={() => setShowForm(true)}>+ Add company</button>
            </div>
          )}
          {isMobile && (
            <MobileOverflowMenu>
              <button className="btn btn-sm" onClick={exportCompanies}>↓ Export to Excel</button>
              <AddColumnButton addColumn={addColumn} />
            </MobileOverflowMenu>
          )}
        </div>

        {isMobile && (
          <MobileFab
            label="Add company"
            items={[{ label: '+ Add company', primary: true, onClick: () => setShowForm(true) }]}
          />
        )}

        {importResult && (
          <div className="card" style={{ fontSize: 13, color: importResult.startsWith('Import failed') ? '#a13f3f' : '#3a6b45' }}>
            {importResult}
            <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 6 }}>
              Recognized columns: Company Name, Type, Contact Name/Phone/Email, Street/Unit/City/State/Zip, Notes.
            </div>
          </div>
        )}

        <PopupModal open={showForm} onClose={cancelForm} maxWidth={960}>
            <h3>{editingId ? 'Edit company' : 'New company'}</h3>
            <form onSubmit={submit}>
            <div className="two-col">
              <div><label>Company name *</label><input value={form.company_name} onChange={e => update('company_name', e.target.value)} required /></div>
              <div>
                <label>Type</label>
                <select value={form.company_type} onChange={e => update('company_type', e.target.value)}>
                  <option value="">Select…</option>
                  {COMPANY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <label style={{ marginTop: 12 }}>Address</label>
            <AddressFields prefix="" values={form} onChange={update} placesEnabled />
            <div className="two-col" style={{ marginTop: 12 }}>
              <div><label>Contact name</label><input value={form.contact_name} onChange={e => update('contact_name', e.target.value)} /></div>
              <div><label>Contact phone</label><input value={form.contact_phone} onChange={e => update('contact_phone', e.target.value)} placeholder="(555) 555-5555" /></div>
              <div><label>Contact email</label><input type="email" value={form.contact_email} onChange={e => update('contact_email', e.target.value)} /></div>
            </div>
            <label style={{ marginTop: 12 }}>Notes</label>
            <textarea value={form.notes} onChange={e => update('notes', e.target.value)} />

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, fontWeight: 600 }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={Boolean(form.do_not_contact)} onChange={e => update('do_not_contact', e.target.checked)} />
              Do not contact this company
            </label>
            <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 2 }}>
              Applies to every property and person under this company. Automated email stops, and the bot will not reach out.
            </div>
            {form.do_not_contact && (
              <>
                <label style={{ marginTop: 8 }}>Reason</label>
                <input value={form.do_not_contact_reason || ''} onChange={e => update('do_not_contact_reason', e.target.value)} placeholder="e.g. Asked us to stop, has a preferred vendor" />
              </>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontWeight: 400, fontSize: 13 }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={Boolean(form.is_test)} onChange={e => update('is_test', e.target.checked)} />
              Test record (hidden from lists, routes and the bot)
            </label>
            {saveError && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{saveError}</div>}
            <div className="section-actions">
              <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Saving…' : (editingId ? 'Save changes' : 'Save company')}</button>
              {editingId && (
                <AdminDeleteButton
                  kind="company"
                  recordId={editingId}
                  name={form.company_name}
                  onDeleted={() => { cancelForm(); loadCompanies(); }}
                />
              )}
            </div>
            </form>
            {editingId && form.contact_email && (
              <div style={{ margin: '12px 0 4px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <SendEmailButton
                  to={form.contact_email}
                  name={form.contact_name}
                  company={form.company_name}
                  label="Email company contact"
                />
              </div>
            )}
            {editingId && <TouchTimeline kind="company" recordId={editingId} />}
        </PopupModal>

        <div className="search-bar">
          <input placeholder="Search by company name…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {testCount > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 400, margin: '0 0 8px' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={showTest} onChange={e => setShowTest(e.target.checked)} />
            Show test records ({testCount})
          </label>
        )}

        {filtered.length === 0 && <div className="empty-state">No companies yet.</div>}

        {filtered.length > 0 && isMobile && (
          <div className="entity-mobile-list">
            {filtered.map(c => (
              <button key={c.id} className="entity-mobile-row" onClick={() => startEdit(c)}>
                <span className="entity-mobile-row-text">
                  <span className="entity-mobile-row-title">{c.company_name}</span>
                  <span className="entity-mobile-row-sub">
                    {[c.contact_name, c.city].filter(Boolean).join(' · ') || c.company_type || 'No details on file'}
                  </span>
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
            onVisibleRowsChange={rows => { visibleRowsRef.current = rows; setVisibleCount(rows.length); }}
            columns={[
              { key: 'company_name', label: 'Company Name', defaultWidth: 240, render: c => (<span>{c.company_name}{c.do_not_contact ? <span style={{ marginLeft: 6, fontSize: 11, color: '#a13f3f' }}>Do not contact</span> : null}</span>) },
              { key: 'company_type', label: 'Type', defaultWidth: 170, render: c => c.company_type || '—' },
              { key: 'city', label: 'City', defaultWidth: 130, render: c => c.city || '—' },
              { key: 'contact_name', label: 'Contact Name', defaultWidth: 160, render: c => c.contact_name || '—' },
              { key: 'contact_phone', label: 'Phone', defaultWidth: 140, filterValue: c => formatPhone(c.contact_phone), render: c => c.contact_phone ? formatPhone(c.contact_phone) : '—' },
              { key: 'contact_email', label: 'Email', defaultWidth: 200, render: c => c.contact_email || '—' },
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
                key: 'actions', label: '', defaultWidth: 90, filterable: false, stopClickPropagation: true, sticky: true,
                render: c => <AdminDeleteButton kind="company" recordId={c.id} name={c.company_name} onDeleted={loadCompanies} />,
              },
            ]}
          />
        )}
      </div>
    </AppShell>
  );
}
