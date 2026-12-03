// Saves a copy of the agreement from the browser. Loaded only when asked for,
// since the PDF fonts are large.
import { companyProfile } from './companyProfile';

export async function downloadSubAgreement({ settings, company, signature, text }) {
  const { layoutSubAgreement } = await import('./pdf/subAgreementPdf');
  const { bytes } = await layoutSubAgreement({
    text, signature, company: companyProfile(settings),
    sub: {
      name: company?.company_name, contact: company?.contact_name, email: company?.contact_email, phone: company?.contact_phone,
      address: [company?.street, company?.unit, company?.city, company?.state, company?.zip].filter(Boolean).join(', '),
    },
  });
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `Subcontractor Agreement ${String(company?.company_name || '').replace(/[^A-Za-z0-9 ]+/g, '').trim()}.pdf`.replace(/ \.pdf$/, '.pdf');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
