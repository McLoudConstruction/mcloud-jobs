// What happens when Stripe reports a payment. Kept apart from the route so it
// can be tested. sendReceipt is passed in.
export async function paymentSucceeded(supabase, intent, sendReceipt) {
  const { data: payment } = await supabase.from('payments').select('*').eq('stripe_payment_intent_id', intent.id).single();
  // The status change is claimed first, so a repeated delivery of the same
  // event cannot run this twice.
  const succeededAt = new Date().toISOString();
  const { data: claimed } = payment && payment.status !== 'succeeded'
    ? await supabase.from('payments').update({ status: 'succeeded', succeeded_at: succeededAt }).eq('id', payment.id).neq('status', 'succeeded').select('id')
    : { data: null };
  if (!claimed?.length) return;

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
  const notSent = why => supabase.from('notifications').insert({ job_id: payment.job_id, message: `The receipt email for a $${Number(payment.total_charged).toFixed(2)} payment did not send: ${why}` });
  try {
    const sent = await sendReceipt(supabase, { ...payment, status: 'succeeded', succeeded_at: succeededAt });
    if (sent === false) await notSent('there is no customer email on the job.');
  } catch (err) {
    console.error('Payment receipt failed:', err);
    await notSent(err.message);
  }
}
