'use client';
import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '../../../../../lib/supabaseClient';
import { useDocumentAuth } from '../../../../../lib/useDocumentAuth';
import SendDocModal from '../../../../../components/SendDocModal';
import { docFilename } from '../../../../../lib/docFilename';
import ImageDropzone from '../../../../../components/ImageDropzone';
import MaterialOptionCard from '../../../../../components/MaterialOptionCard';
import DocBackLink from '../../../../../components/DocBackLink';
import { jobHref } from '../../../../../lib/links';
import { askConfirm, notify } from '../../../../../lib/dialogs';
import LoadingScreen from '../../../../../components/LoadingScreen';

const EMPTY_OPTION = { brand: '', item: '', model_number: '', color: '', price_delta: '' };

export default function MaterialSelectionPage() {
  const { session, loading } = useDocumentAuth();
  const { id, selectionId } = useParams();
  const [selection, setSelection] = useState(null);
  const [options, setOptions] = useState([]);
  const [job, setJob] = useState(null);
  const [siblingSelections, setSiblingSelections] = useState([]);
  const [optionsBySelection, setOptionsBySelection] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_OPTION);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoUrls, setPhotoUrls] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false); // locks the Send button to "Sent" for this page visit
  const [choosing, setChoosing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const isAdmin = session?.user?.app_metadata?.role === 'admin';

  const load = useCallback(async () => {
    const { data: sel } = await supabase.from('material_selections').select('*').eq('id', selectionId).single();
    const { data: opts } = await supabase.from('material_selection_options').select('*').eq('selection_id', selectionId).order('display_order');
    if (sel) setSelection(sel);
    if (opts) setOptions(opts);
  }, [selectionId]);

  const loadSiblings = useCallback(async () => {
    const { data } = await supabase.from('material_selections').select('id, title, notes, status, selected_option_id').eq('job_id', id).not('sent_at', 'is', null).order('created_at', { ascending: true });
    setSiblingSelections(data || []);

    const ids = (data || []).map(s => s.id);
    if (ids.length === 0) { setOptionsBySelection({}); return; }
    const { data: opts } = await supabase.from('material_selection_options').select('*').in('selection_id', ids).order('display_order');
    const grouped = {};
    (opts || []).forEach(o => { (grouped[o.selection_id] = grouped[o.selection_id] || []).push(o); });
    setOptionsBySelection(grouped);
  }, [id]);

  useEffect(() => {
    if (!session) return;
    load();
    loadSiblings();
    supabase.from('jobs').select('project_number, customer_name, customer_email, billing_email').eq('id', id).single().then(({ data }) => { if (data) setJob(data); });
    const channel = supabase.channel(`material-selection-${selectionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'material_selection_options', filter: `selection_id=eq.${selectionId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'material_selections', filter: `id=eq.${selectionId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'material_selections', filter: `job_id=eq.${id}` }, loadSiblings)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, selectionId, id, load, loadSiblings]);

  // Resolve signed URLs for each option's photo, since job-photos is a private bucket.
  // Covers the current sheet's options (admin single-sheet view) plus every
  // sibling sheet's options (customer scroll-through-everything view).
  useEffect(() => {
    const all = [...options, ...Object.values(optionsBySelection).flat()];
    all.forEach(async opt => {
      if (!opt.photo_storage_path || photoUrls[opt.id]) return;
      const { data } = await supabase.storage.from('job-photos').createSignedUrl(opt.photo_storage_path, 3600);
      if (data) setPhotoUrls(prev => ({ ...prev, [opt.id]: data.signedUrl }));
    });
  }, [options, optionsBySelection, photoUrls]);

  async function addOption(e) {
    e.preventDefault();
    if (!form.item.trim()) return;
    setSaving(true);
    setError('');
    let photo_storage_path = null;
    if (photoFile) {
      const path = `selections/${selectionId}/${Date.now()}-${photoFile.name}`;
      const { error: uploadErr } = await supabase.storage.from('job-photos').upload(path, photoFile);
      if (!uploadErr) photo_storage_path = path;
    }
    const { error: insertError } = await supabase.from('material_selection_options').insert({
      selection_id: selectionId,
      brand: form.brand.trim() || null,
      item: form.item.trim(),
      model_number: form.model_number.trim() || null,
      color: form.color.trim() || null,
      price_delta: Number(form.price_delta) || 0,
      photo_storage_path,
      display_order: options.length,
    });
    setSaving(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setForm(EMPTY_OPTION);
    setPhotoFile(null);
    setShowForm(false);
    // Don't rely solely on the realtime subscription — refresh directly
    // so the new option shows up immediately.
    await load();
  }

  async function deleteOption(optionId) {
    if (!(await askConfirm('Remove this option?'))) return;
    const { error } = await supabase.from('material_selection_options').delete().eq('id', optionId);
    if (error) { setError(error.message); return; }
    await load();
  }

  async function sendToCustomer() {
    const { error } = await supabase.from('material_selections').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', selectionId);
    setJustSent(true);
    if (error) notify("The email sent, but recording it as sent didn't save: " + error.message + ". If you reload this page, it may look unsent — that's just this tracking flag, not the email itself.");
  }

  // Records a tentative pick — doesn't finalize anything. The customer
  // can change their mind or pick on other sheets before the final
  // "Submit All Selections" action below. Works against any sheet, not
  // just the one in the URL, since customers see every sheet stacked on
  // one page rather than navigating between them individually.
  async function chooseOption(targetSelectionId, optionId) {
    setChoosing(true);
    const { error } = await supabase.rpc('pick_material_selection_option', { target_selection_id: targetSelectionId, chosen_option_id: optionId });
    setChoosing(false);
    if (error) {
      notify('Failed to record your pick: ' + error.message);
      return;
    }
    // Update immediately rather than waiting on the realtime round-trip.
    if (targetSelectionId === selectionId) {
      setSelection(prev => prev && { ...prev, selected_option_id: optionId });
    }
    setSiblingSelections(prev => prev.map(s => s.id === targetSelectionId ? { ...s, selected_option_id: optionId } : s));
  }

  const totalSent = siblingSelections.length;
  const pickedCount = siblingSelections.filter(s => s.selected_option_id).length;
  const allPicked = totalSent > 0 && pickedCount === totalSent;
  const jobFullyApproved = totalSent > 0 && siblingSelections.every(s => s.status === 'approved');

  async function submitAllSelections() {
    if (!allPicked) return;
    setSubmitting(true);
    const { error } = await supabase.rpc('submit_material_selections', { target_job_id: id });
    if (!error) {
      const titles = siblingSelections.map(s => s.title).join(', ');
      await supabase.from('notifications').insert({
        job_id: id,
        message: `${job?.customer_name || 'Customer'} submitted material selections${job?.project_number ? ` for Project #${job.project_number}` : ''}: ${titles}.`,
      });
      setSiblingSelections(prev => prev.map(s => ({ ...s, status: 'approved' })));
      setSelection(prev => prev && { ...prev, status: 'approved', approved_at: new Date().toISOString() });
    } else {
      notify('Failed to submit your selections: ' + error.message);
    }
    setSubmitting(false);
  }

  if (loading || !session || !selection) return <LoadingScreen />;

  const isDraft = selection.status === 'draft';
  const isApproved = selection.status === 'approved';

  return (
    <div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={isAdmin ? jobHref(id, 'selections') : '/customerportal/projects'} className="btn btn-sm" />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {isAdmin ? (
            <>
              <span className={`badge badge-${isApproved ? 'paid' : selection.status === 'sent' ? 'active' : 'draft'}`}>
                {isApproved ? 'Approved' : selection.status === 'sent' ? 'Awaiting Customer' : 'Draft'}
              </span>
              {!isDraft && (
                <>
                  <label style={{ fontSize: 12, color: 'var(--header-text)' }}>Decide by{' '}
                    <input type="date" value={selection.decide_by || ''} onChange={async e => { await supabase.from('material_selections').update({ decide_by: e.target.value || null }).eq('id', selectionId); load(); }} />
                  </label>
                  <button className="btn btn-sm" onClick={async () => { await supabase.from('material_selections').update({ ordered_at: selection.ordered_at ? null : new Date().toISOString() }).eq('id', selectionId); load(); }}>
                    {selection.ordered_at ? 'Ordered ✓ (undo)' : 'Mark ordered'}
                  </button>
                </>
              )}
              {isDraft && options.length > 0 && (
                <button className="btn btn-sm" onClick={() => setModalOpen(true)}>{justSent ? '✓ Sent' : 'Send to Customer'}</button>
              )}
            </>
          ) : totalSent > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: jobFullyApproved ? '#7fbf8f' : 'var(--header-text)' }}>
                {jobFullyApproved ? '✓ All materials submitted' : `${pickedCount}/${totalSent} Materials Selected`}
              </span>
              {!jobFullyApproved && (
                <button
                  className="btn btn-primary btn-sm no-print"
                  onClick={submitAllSelections}
                  disabled={!allPicked || submitting}
                  title={!allPicked ? 'Pick an option on every sheet before submitting' : undefined}
                >
                  {submitting ? 'Submitting…' : allPicked ? 'Submit All Selections' : `Pick ${totalSent - pickedCount} more`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="container" style={{ paddingTop: 24, maxWidth: 900 }} id="doc-preview">
        {!isAdmin ? (
          // Customer view: every sent sheet stacked on one scrollable page,
          // instead of navigating between sheets one at a time.
          <>
            {siblingSelections.length === 0 && (
              <div className="card"><div className="empty-state">Nothing to review yet.</div></div>
            )}
            {siblingSelections.map(sib => {
              const sibOptions = optionsBySelection[sib.id] || [];
              return (
                <div key={sib.id} className="card" style={{ marginBottom: 20 }}>
                  <h2 style={{ margin: 0, color: 'var(--heading)' }}>{sib.title}</h2>
                  {job && <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 4 }}>{job.customer_name} — Project #{job.project_number}</div>}
                  {sib.notes && <p style={{ fontSize: 13, marginTop: 10 }}>{sib.notes}</p>}

                  <div className="material-options-grid" style={{ marginTop: 18 }}>
                    {sibOptions.map(opt => (
                      <MaterialOptionCard
                        key={opt.id}
                        opt={opt}
                        isChosen={sib.selected_option_id === opt.id}
                        photoUrl={photoUrls[opt.id] || opt.photo_external_url || null}
                        onExpandPhoto={setLightboxUrl}
                        isAdmin={false}
                        isDraft={false}
                        selectionStatus={sib.status}
                        onChoose={optionId => chooseOption(sib.id, optionId)}
                        onDelete={() => {}}
                        choosing={choosing}
                      />
                    ))}
                  </div>
                  {sibOptions.length === 0 && <div className="empty-state">No options added yet.</div>}
                </div>
              );
            })}
          </>
        ) : (
          // Admin view: unchanged — one sheet at a time, with editing tools.
          <>
            <div className="card">
              <h2 style={{ margin: 0, color: 'var(--heading)' }}>{selection.title}</h2>
              {job && <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 4 }}>{job.customer_name} — Project #{job.project_number}</div>}
              {selection.notes && <p style={{ fontSize: 13, marginTop: 10 }}>{selection.notes}</p>}

              <div className="material-options-grid" style={{ marginTop: 18 }}>
                {options.map(opt => (
                  <MaterialOptionCard
                    key={opt.id}
                    opt={opt}
                    isChosen={selection.selected_option_id === opt.id}
                    photoUrl={photoUrls[opt.id] || opt.photo_external_url || null}
                    onExpandPhoto={setLightboxUrl}
                    isAdmin={isAdmin}
                    isDraft={isDraft}
                    selectionStatus={selection.status}
                    onChoose={optionId => chooseOption(selectionId, optionId)}
                    onDelete={deleteOption}
                    choosing={choosing}
                  />
                ))}
              </div>

              {options.length === 0 && <div className="empty-state">No options added yet.</div>}
            </div>

            {isDraft && (
              <div className="card no-print">
                <div className="section-actions" style={{ marginTop: 0 }}>
                  <button className="btn btn-sm" onClick={() => setShowForm(s => !s)}>{showForm ? 'Cancel' : '+ Add Option'}</button>
                </div>
                {showForm && (
                  <form onSubmit={addOption} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 14, marginTop: 12 }}>
                    <div className="two-col">
                      <div><label>Brand</label><input value={form.brand} onChange={e => setForm(prev => ({ ...prev, brand: e.target.value }))} /></div>
                      <div><label>Item *</label><input value={form.item} onChange={e => setForm(prev => ({ ...prev, item: e.target.value }))} placeholder="e.g. Dishwasher" required /></div>
                      <div><label>Model Number</label><input value={form.model_number} onChange={e => setForm(prev => ({ ...prev, model_number: e.target.value }))} /></div>
                      <div><label>Color</label><input value={form.color} onChange={e => setForm(prev => ({ ...prev, color: e.target.value }))} /></div>
                      <div><label>Price effect ($, blank = included)</label><input type="number" step="0.01" value={form.price_delta} onChange={e => setForm(prev => ({ ...prev, price_delta: e.target.value }))} placeholder="e.g. 36 or -20" /></div>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <ImageDropzone file={photoFile} onFileSelected={setPhotoFile} />
                    </div>
                    {error && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{error}</div>}
                    <div className="section-actions">
                      <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add Option'}</button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {isAdmin && (
        <SendDocModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          docLabel={selection.title}
          docType="material selection"
          customerName={job?.customer_name}
          defaultEmail={job?.billing_email || job?.customer_email || ''}
          docElementId="doc-preview"
          pdfFilename={docFilename(`Selections-${selection.title}`, job?.customer_name)}
          jobId={id}
          projectType={job?.project_type}
          onSendSuccess={sendToCustomer}
        />
      )}

      {lightboxUrl && (
        <div className="photo-lightbox-overlay no-print" onClick={() => setLightboxUrl(null)}>
          <div className="photo-lightbox-inner" onClick={e => e.stopPropagation()}>
            <img src={lightboxUrl} alt="Expanded selection photo" />
            <button className="photo-lightbox-close" onClick={() => setLightboxUrl(null)} aria-label="Close">×</button>
          </div>
        </div>
      )}
    </div>
  );
}
