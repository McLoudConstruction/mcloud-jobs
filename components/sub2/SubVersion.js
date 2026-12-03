'use client';
// Shows the earlier screen or the redesigned one, by the switch in Settings.
import useSubV2 from '../../lib/sub/useSubV2';
import LoadingScreen from '../LoadingScreen';

export default function SubVersion({ Old, Next }) {
  const on = useSubV2();
  if (on === null) return <LoadingScreen />;
  return on ? <Next /> : <Old />;
}
