import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import { sendPaymentReceipt } from '../../../../lib/receipts';

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function POST(request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const sig = request.headers.get('stripe-signature');
  const rawBody = await request.text();

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    // Signature didn't verify — this request didn't genuinely come from
    // Stripe. Reject it rather than trusting the payload.
    return Response.json({ error: `Webhook signature verification failed: ${err.message}` }, { status: 400 });
  }

  const supabase = serviceClient();

  if (event.type === 'payment_intent.succeeded') {
    const intent = event.data.object;
    const { data: payment } = await supabase.from('payments').select('*').eq('stripe_payment_intent_id', intent.id).single();
    // The status change is claimed first, so a repeated delivery of the same
    // event cannot run this twice.
    const succeededAt = new Date().toISOString();
    const { data: claimed } = payment && payment.status !== 'succeeded'
      ? await supabase.from('payments').update({ status: 'succeeded', succeeded_at: succeededAt }).eq('id', payment.id).neq('status', 'succeeded').select('id')
      : { data: null };
    if (claimed?.length) {

      if (payment.invoice_id) {
        await supabase.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', payment.invoice_id);
      } else {
        await supabase.from('job_financials').update({ invoice_status: 'paid' }).eq('job_id', payment.job_id);
      }

      await supabase.from('notifications').insert({
        job_id: payment.job_id,
        message: `Payment received: $${Number(payment.total_charged).toFixed(2)} via ${payment.payment_method.replace('_', ' ')}.`,
      });

      // The payment is recorded either way. If the receipt cannot be sent the
      // office is told, so it can be sent by hand.
      try {
        await sendPaymentReceipt(supabase, { ...payment, status: 'succeeded', succeeded_at: succeededAt });
      } catch (err) {
        console.error('Payment receipt failed:', err);
        await supabase.from('notifications').insert({ job_id: payment.job_id, message: `The receipt email for a $${Number(payment.total_charged).toFixed(2)} payment did not send: ${err.message}` });
      }
    }
  }

  if (event.type === 'payment_intent.payment_failed') {
    const intent = event.data.object;
    const declineReason = intent.last_payment_error?.message || null;
    const { data: payment } = await supabase.from('payments').select('*').eq('stripe_payment_intent_id', intent.id).single();
    if (payment) {
      await supabase.from('payments').update({ status: 'failed', failure_reason: declineReason }).eq('id', payment.id);

      // Staff bell (+ owner email, same as a successful payment already
      // does) — the office needs to know a payment didn't go through
      // just as much as they need to know one did.
      await supabase.from('notifications').insert({
        job_id: payment.job_id,
        message: `Payment failed: $${payment.total_charged.toFixed(2)} via ${payment.payment_method.replace('_', ' ')}${declineReason ? ` — ${declineReason}` : ''}.`,
      });

      // Customer-facing: portal_notifications' own AFTER INSERT trigger
      // (migration 126) emails the customer immediately — this is what
      // "shows to the customer immediately" instead of them only
      // noticing days later that the invoice never cleared.
      await supabase.from('portal_notifications').insert({
        recipient_kind: 'customer',
        job_id: payment.job_id,
        category: 'payment_failed',
        message: `A payment attempt of $${payment.total_charged.toFixed(2)} could not be processed${declineReason ? ` — ${declineReason}` : ''}.`,
        link_path: '/customerportal/invoices',
        meta: declineReason ? { decline_reason: declineReason } : {},
      });
    }
  }

  return Response.json({ received: true });
}
