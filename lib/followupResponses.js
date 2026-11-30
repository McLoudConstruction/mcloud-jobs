// Anything a customer did after their estimate was sent stops the follow ups.
// Works with the server client and a signed in staff client. A failed read
// throws, so nothing is sent when we cannot tell.
const emails = job => [job.customer_email, job.billing_email].filter(Boolean).map(e => e.trim().toLowerCase());

async function read(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

// Returns the ids of the jobs whose customer has responded.
export async function respondedJobs(client, jobs) {
  const out = new Set();
  for (let i = 0; i < jobs.length; i += 50) {
    const batch = jobs.slice(i, i + 50);
    const ids = batch.map(j => j.id);
    const since = batch.map(j => j.proposal_sent_at).sort()[0];
    const [questions, calls, approvals, mail] = await Promise.all([
      read(client.from('job_questions').select('job_id, created_at').eq('sender', 'customer').in('job_id', ids).gt('created_at', since)),
      read(client.from('consult_bookings').select('job_id, created_at').in('job_id', ids).gt('created_at', since)),
      read(client.from('estimate_approvals').select('job_id').eq('status', 'active').in('job_id', ids)),
      read(client.from('email_messages').select('job_id, from_email, received_at').eq('direction', 'inbound').in('job_id', ids).gt('received_at', since)),
    ]);
    for (const job of batch) {
      const after = row => row.job_id === job.id && new Date(row.created_at || row.received_at) > new Date(job.proposal_sent_at);
      const theirs = emails(job);
      if (approvals.some(r => r.job_id === job.id)
        || questions.some(after) || calls.some(after)
        || mail.some(r => after(r) && theirs.some(e => String(r.from_email || '').toLowerCase().includes(e)))) out.add(job.id);
    }
  }
  return out;
}
