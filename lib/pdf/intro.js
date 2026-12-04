// The introduction printed on the first page of an open estimate. The company
// wording matches the About page on mcloudconstruction.com.
export const ABOUT = {
  name: 'McLoud Construction',
  headline: 'Built by people you’ll actually meet',
  body: 'McLoud Construction was founded by Stachys and Isabelle McLoud on a simple idea: do quality work, and never make a client guess what’s happening. We’re local, not a franchise, so the people who show up to your consultation are the same people who’ll answer the phone six weeks into your project.',
  points: [
    ['Locally owned', 'Family owned and serving both sides of the Kansas City metro.'],
    ['One point of contact', 'You know who to call from the first estimate through the final walkthrough.'],
    ['Insured, vetted trades', 'McLoud Construction is insured, and every trade partner is vetted.'],
  ],
};

// What happens after this estimate, worded for what the reader has to do.
export function processSteps(doc) {
  const pick = doc.scopes ? 'Pick your scopes' : doc.choices.length ? 'Pick your Choice' : doc.options.length ? 'Select your Options' : 'Approve the work';
  const review = doc.scopes ? 'Read each scope and decide which you want.' : doc.choices.length ? 'Compare the Choices, then read the detail for each one.' : doc.options.length ? 'Read the scope and decide which Options you want.' : 'Read the scope, timeline and payment schedule.';
  const decide = doc.scopes ? 'Pick any or all of the scopes' : doc.choices.length ? 'Pick one Choice' : doc.options.length ? 'Select your Options' : 'Approve the estimate';
  // Some property clients issue their own contract, so there is nothing of ours to sign.
  const approve = doc.clientContract
    ? [doc.choices.length || doc.options.length ? `${pick} and approve` : 'Approve the work', `${decide} in your customer portal. We then work under your contract. Payments follow the schedule in this estimate.`]
    : [`${pick} and sign`, `${decide} ${doc.signFromEstimate ? 'on your online estimate' : 'in your customer portal'} and sign. Payments follow the schedule in this estimate.`];
  return [
    ['Review your estimate', `${review} Ask us anything before you decide.`],
    approve,
    ['Measure and select', 'We take a precise technical measurement of the space and help you choose finishes, fixtures and materials.'],
    ['Walk through the plan', 'We walk the finished plan together, confirm the details and set your start date.'],
    ['Build and finish', 'Our team gets to work with clear communication along the way, and we close out with a final walkthrough.'],
  ];
}
