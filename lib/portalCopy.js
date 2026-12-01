// Words for empty states and the help line, kept in one place so they stay
// consistent. Every empty state says what happens next (spec principle 5).
export const OFFICE_PHONE = '(816) 434-0517';
export const OFFICE_TEL = 'tel:+18164340517';

export const EMPTY = {
  needs: 'Nothing needs you right now. We will tell you here and by email when something does.',
  visit: 'Your next visit is not on the calendar yet. We will post it here and email you as soon as it is.',
  story: 'Your first update will show up here after the first work day, with photos.',
  noProjects: `No active projects yet. Call us at ${OFFICE_PHONE} and we will help.`,
  staffAccount: 'This is the customer page. A staff login does not show customer projects here.',
};
