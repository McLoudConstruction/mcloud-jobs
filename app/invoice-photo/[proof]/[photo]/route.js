// A photo on an invoice, at our own address. It opens without signing in so the
// person paying can see it from the PDF: the invoice's long random id in the
// link is what lets them in. Taking the photo off the invoice ends the link.
import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { findInvoicePhoto } from '../../../../lib/invoicePhotoLink';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const plain = (message, status) => new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export async function GET(request, { params }) {
  try {
    const db = getAdminClient();
    const photo = await findInvoicePhoto(db, params.proof, params.photo);
    if (!photo) return plain('This photo is no longer available.', 404);
    const { data, error } = await db.storage.from(photo.bucket).download(photo.path);
    if (error) throw error;
    if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(data.type)) return plain('This file cannot be shown.', 415);
    return new Response(data.stream(), {
      headers: {
        'Content-Type': data.type,
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch (err) {
    console.error('invoice photo', err);
    return plain('The photo did not load. Try again in a moment.', 500);
  }
}
