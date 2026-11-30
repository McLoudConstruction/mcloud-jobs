'use client';
// Everything you can do to a lead, and the popups that go with it. Use
// open(id), create() and the other actions, and render {popups} once.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { askConfirm, notify } from '../../lib/dialogs';
import { appHref } from '../../lib/links';
import { LEAD_LABELS, LEAD_BADGES } from '../../lib/leads';
import PopupModal from '../PopupModal';
import LeadPopup from '../LeadPopup';
import LeadForm from './LeadForm';
import BidWalkScheduler from '../BidWalkScheduler';
import LossReasonPicker from '../LossReasonPicker';

export function useLeadDesk(leads, onChanged, initial = {}) {
  const router = useRouter();
  const [openId, setOpenId] = useState(initial.openId || null);
  const [editing, setEditing] = useState(initial.create ? {} : null); // {} is a new lead
  const [losing, setLosing] = useState(null);
  const [reason, setReason] = useState('');
  const [walkFor, setWalkFor] = useState(null);

  const convert = id => router.push(`${appHref('newJob')}?opp=${id}`);

  async function write(request) {
    const { error } = await request;
    if (error) { notify(`Not saved: ${error.message}`); return false; }
    await onChanged?.();
    return true;
  }
  const setStage = (id, stage) => {
    if (stage === 'lost') { setOpenId(null); setReason(''); setLosing(id); return; }
    write(supabase.from('opportunities').update({ stage }).eq('id', id));
  };
  const confirmLoss = async () => {
    if (await write(supabase.from('opportunities').update({ stage: 'lost', loss_reason: reason }).eq('id', losing))) setLosing(null);
  };
  const remove = async id => {
    if (!(await askConfirm('Delete this lead?'))) return;
    if (await write(supabase.from('opportunities').delete().eq('id', id))) setOpenId(null);
  };
  // Booking the walk is what qualifies a lead, so it goes straight on to the new job.
  const bookWalk = async value => {
    const id = walkFor;
    setWalkFor(null);
    if (!value) return;
    if (await write(supabase.from('opportunities').update({ bid_walk_scheduled_at: new Date(value).toISOString() }).eq('id', id))) convert(id);
  };

  const lead = leads.find(l => l.id === openId) || null;
  const popups = (
    <>
      <LeadPopup lead={lead} stageLabels={LEAD_LABELS} badgeClass={lead ? LEAD_BADGES[lead.stage] || 'badge-new' : ''}
        onClose={() => setOpenId(null)} onStageChange={setStage} onConvert={convert}
        onScheduleWalk={id => { setOpenId(null); setWalkFor(id); }}
        onEdit={l => { setOpenId(null); setEditing(l); }} onDelete={remove} />
      <PopupModal open={!!editing} onClose={() => setEditing(null)} maxWidth={640} align="top">
        {editing && <LeadForm key={editing.id || 'new'} lead={editing.id ? editing : null} onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged?.(); }} />}
      </PopupModal>
      <PopupModal open={!!losing} onClose={() => setLosing(null)} maxWidth={520}>
        {losing && (
          <div>
            <h3 style={{ marginTop: 0 }}>Reason for loss</h3>
            <LossReasonPicker value={reason} onChange={setReason} />
            <div className="section-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={confirmLoss}>Save and mark lost</button>
              <button type="button" className="btn btn-sm" onClick={() => setLosing(null)}>Cancel</button>
            </div>
          </div>
        )}
      </PopupModal>
      <BidWalkScheduler open={!!walkFor} onCancel={() => setWalkFor(null)} onConfirm={bookWalk} />
    </>
  );

  return { open: setOpenId, create: () => setEditing({}), setStage, convert, scheduleWalk: setWalkFor, popups };
}
