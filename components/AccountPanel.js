'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { useStaffAuth } from '../lib/staffAuthContext';
import { ROLE_LABELS } from '../lib/permissions';
import { displayNameFor } from '../lib/userDisplay';
import StaffPhotoEditor from './StaffPhotoEditor';
import StaffAvatar from './StaffAvatar';
import PushCard from './PushCard';
import HomeAddressCard from './HomeAddressCard';
import PasswordCard from './PasswordCard';

// Settings, My account: the signed-in person's own profile, home address,
// device notifications, password and two step verification. Open to every staff role.
export default function AccountPanel() {
  const router = useRouter();
  const { session, role, fullName, photoPath, email, refresh } = useStaffAuth();

  const [name, setName] = useState(null); // null = not editing
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState('');
  const [nameErr, setNameErr] = useState('');

  const shownName = displayNameFor(fullName, email);
  const hasRealName = !!fullName && !fullName.includes('@');
  const editing = name !== null;

  async function saveName() {
    setNameErr('');
    setNameMsg('');
    if (!name.trim()) { setNameErr('Enter your name.'); return; }
    setSavingName(true);
    try {
      const res = await fetch('/api/staff/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ fullName: name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save your name.');
      await refresh();
      setName(null);
      setNameMsg('Name saved.');
      setTimeout(() => setNameMsg(''), 3000);
    } catch (err) {
      setNameErr(err.message);
    } finally {
      setSavingName(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <>
      <div className="card">
        <h3>Profile</h3>
        <div className="account-hero" style={{ marginBottom: 16 }}>
          <StaffAvatar name={fullName} email={email} photoPath={photoPath} size={56} />
          <div>
            <div className="account-hero-name">{shownName || 'Your account'}</div>
            <div className="account-hero-sub">{[role && (ROLE_LABELS[role] || role), email].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div className="form-group">
          <label>Name</label>
          {editing ? (
            <>
              <input
                type="text"
                value={name}
                autoFocus
                placeholder="First and last name"
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') setName(null); }}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="btn btn-primary" onClick={saveName} disabled={savingName}>{savingName ? 'Saving…' : 'Save name'}</button>
                <button className="btn" onClick={() => { setName(null); setNameErr(''); }} disabled={savingName}>Cancel</button>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>{hasRealName ? fullName : <em style={{ color: 'var(--ink-soft)' }}>Not set. Your initials come from your email until you add a name.</em>}</span>
              <button className="btn btn-sm" onClick={() => { setName(hasRealName ? fullName : ''); setNameMsg(''); }}>{hasRealName ? 'Edit' : 'Add name'}</button>
              {nameMsg && <span className="saved-flash">{nameMsg}</span>}
            </div>
          )}
          {nameErr && <div className="error-text" style={{ marginTop: 8 }}>{nameErr}</div>}
        </div>
        <div className="form-group">
          <label>Email (your login)</label>
          <div>{email || ''}</div>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Role</label>
          <div>{role ? (ROLE_LABELS[role] || role) : ''}</div>
          <div className="set-note">Your role, email signature and access are managed by an Owner in Settings, Team and access.</div>
        </div>
        <StaffPhotoEditor userId={session?.user?.id} name={fullName} email={email} onSaved={refresh} />
      </div>

      <HomeAddressCard />

      <PushCard token={session?.access_token} />

      <PasswordCard email={email} onSignOut={signOut} />
    </>
  );
}
