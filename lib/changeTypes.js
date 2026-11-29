// The kinds of accessibility change a scope line can be marked as. Used by the
// builder now and by the icon cards on the customer estimate.
export const CHANGE_TYPES = [
  { key: 'tub_to_shower', label: 'Tub to shower' },
  { key: 'curbless_shower', label: 'Curbless shower' },
  { key: 'low_threshold_shower', label: 'Low threshold shower' },
  { key: 'grab_bars', label: 'Grab bars' },
  { key: 'shower_seat', label: 'Shower seat' },
  { key: 'comfort_toilet', label: 'Comfort height toilet' },
  { key: 'wide_door', label: '36 inch door' },
  { key: 'lever_hardware', label: 'Lever hardware' },
  { key: 'slip_floor', label: 'Slip resistant floor' },
  { key: 'lighting', label: 'Better lighting' },
];

export function changeTypeLabel(key) {
  return CHANGE_TYPES.find(c => c.key === key)?.label || '';
}
