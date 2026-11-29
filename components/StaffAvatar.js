'use client';
import { useEffect, useState } from 'react';
import { useStaffPhoto } from '../lib/staffPhotos';
import { avatarModel } from '../lib/staffAvatar';

// A staff member's photo, or their initials when there is none (or it fails to
// load).
export default function StaffAvatar({ name, email, photoPath, size = 40 }) {
  const photoUrl = useStaffPhoto(photoPath);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [photoUrl]);
  const model = avatarModel({ name, email, photoUrl, failed });
  const box = { width: size, height: size, borderRadius: '50%', flex: 'none' };
  if (model.type === 'photo') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={model.src} alt={model.alt} onError={() => setFailed(true)} style={{ ...box, objectFit: 'cover' }} />;
  }
  return (
    <span role="img" aria-label={model.alt} style={{ ...box, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#1c1b19', color: '#ede7da', fontWeight: 700, fontSize: Math.round(size * 0.38) }}>
      {model.text}
    </span>
  );
}
