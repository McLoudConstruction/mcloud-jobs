'use client';
import StaffUsersPanel from '../StaffUsersPanel';
import BotKeysPanel from '../BotKeysPanel';

export default function TeamSettings({ session }) {
  return (<><StaffUsersPanel session={session} /><BotKeysPanel /></>);
}
