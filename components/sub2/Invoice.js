'use client';
import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { openStorageDoc, checkComplianceFile, COMPLIANCE_FILE_ACCEPT, safeFileName } from '../../lib/compliance';
import { fmtDayFull } from '../../lib/sub/i18n';
import { useSub } from './SubShell';
import { FileButton } from './ui';

export function fileProblem(check, file, t) {
  if (check.ok) return '';
  if (file && file.size === 0) return t('fileEmpty');
  if (file && file.size > 25 * 1024 * 1024) return t('fileBig');
  return t('fileType');
}

export default function Invoice({ workOrder }) {
  const { t, lang, reload } = useSub();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canUpload = ['accepted', 'completed', 'invoiced'].includes(workOrder.status);

  async function upload([file]) {
    const check = checkComplianceFile(file);
    if (!check.ok) { setError(fileProblem(check, file, t)); return; }
    setBusy(true);
    setError('');
    try {
      const path = `invoices/${workOrder.id}/${Date.now()}-${safeFileName(file.name)}`;
      const { error: upErr } = await supabase.storage.from('subcontractor-docs').upload(path, file, { contentType: check.contentType });
      if (upErr) throw upErr;
      const { error: rpcErr } = await supabase.rpc('upload_sub_invoice', { target_work_order_id: workOrder.id, storage_path: path, invoice_filename: file.name });
      if (rpcErr) { await supabase.storage.from('subcontractor-docs').remove([path]); throw rpcErr; }
      reload();
    } catch (err) {
      setError(`${t('uploadFailed')} ${err.message || ''}`);
    }
    setBusy(false);
  }

  async function view() {
    try { await openStorageDoc(supabase, 'subcontractor-docs', workOrder.sub_invoice_storage_path); } catch (err) { setError(err.message); }
  }

  return (
    <>
      {workOrder.sub_invoice_filename && (
        <ul className="sb-rows"><li>
          <button type="button" className="sb-row" onClick={view}>
            <span className="sb-main">{workOrder.sub_invoice_filename}</span>
            <span className="sb-meta">{t('uploadedOn', { date: fmtDayFull(lang, workOrder.sub_invoice_uploaded_at) })}</span>
            <span className="sb-side"><span className="sb-state tan">{t('view')}</span></span>
          </button>
        </li></ul>
      )}
      {canUpload && (
        <>
          <p className="sb-muted sb-small" style={{ marginTop: 10 }}>{t('invoiceHelp')}</p>
          <div className="sb-actions">
            <FileButton className={`sb-btn${workOrder.sub_invoice_filename ? ' small' : ' primary'}`} accept={COMPLIANCE_FILE_ACCEPT} disabled={busy} onFiles={upload}>
              {busy ? t('uploading') : t(workOrder.sub_invoice_filename ? 'replaceInvoice' : 'uploadInvoice')}
            </FileButton>
          </div>
        </>
      )}
      {error && <p className="sb-error" role="alert">{error}</p>}
    </>
  );
}
