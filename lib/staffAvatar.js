import { initialsFor } from './userDisplay.js';

export function initials(name, email) {
  return initialsFor(name, email) || '?';
}

// What to draw: the photo when there is one and it loaded, otherwise initials.
export function avatarModel({ name, email, photoUrl, failed }) {
  const alt = String(name || email || 'Staff member');
  if (photoUrl && !failed) return { type: 'photo', src: photoUrl, alt };
  return { type: 'initials', text: initials(name, email), alt };
}
