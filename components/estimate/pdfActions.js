'use client';
// The PDF maker is only loaded when someone asks for a PDF.
async function make(doc) {
  const { renderEstimatePdf, estimatePdfName } = await import('../../lib/pdf/estimatePdf');
  return { bytes: await renderEstimatePdf(doc), name: estimatePdfName(doc) };
}

export function saveBytes(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadEstimatePdf(doc) {
  const { bytes, name } = await make(doc);
  saveBytes(bytes, name);
}

export async function estimatePdfBase64(doc) {
  const { bytes } = await make(doc);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// A PDF as a File, for the phone's share sheet.
export async function estimatePdfFile(doc) {
  const { bytes, name } = await make(doc);
  return new File([bytes], name, { type: 'application/pdf' });
}

// Whether this browser can hand a PDF file to its share sheet.
export function canSharePdf() {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [new File([''], 'estimate.pdf', { type: 'application/pdf' })] });
  } catch { return false; }
}
