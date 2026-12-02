// The wording of both contracts, in one place, so the screen, the printed pages
// and the download can never differ. Changing a sentence here changes the
// contract. Signed documents depend on contractNotice() to keep what was signed.
import { contractNotice } from './contractNotice.js';

export const TERMS_INTRO = 'The following provisions apply to this contract and are not part of the job-specific scope or project details above.';

function residentialList(job) {
  const state = job.governing_state || 'Missouri';
  return [
    [`Scope of work and additional work`, `McLoud Construction agrees to perform the Work referenced on page 1. Homeowner agrees that any supplements or additions to Work ("Additional Work") may be accomplished verbally or with a written change order. The Additional Work includes betterment, homeowner selected changes, and/or enforcement of code or requirements by municipality or building department ("Code Upgrade Work"). McLoud Construction is specifically authorized, and Homeowner agrees to pay for, all Code Upgrade Work as well as other Additional Work. The foregoing notwithstanding, McLoud Construction shall NOT be required to perform Code Upgrade or Additional Work without satisfactory payment arrangements.`],
    [`Change orders`, `Any change to the scope of work, contract price, or project schedule must be documented in a written change order signed by both parties before the additional work begins. Verbal authorizations are not binding.`],
    [`Concealed & unforeseen conditions`, `The contract price is based on visible conditions and information available at the time of this agreement. If concealed or unforeseen conditions are discovered once work begins (moisture, structural, electrical, etc.), Contractor will notify Homeowner promptly and the parties will address the additional cost and schedule impact through a written change order.`],
    [`Insurance`, `Contractor will maintain general liability insurance and workers' compensation coverage as required by law for the duration of the project, and will provide certificates of insurance upon request.`],
    [`Warranty`, `Contractor warrants its workmanship to be free from defects for a period of one (1) year from the date of substantial completion. This warranty does not cover damage resulting from normal wear, misuse, lack of maintenance, or work performed by others. Manufacturer warranties on materials and equipment are passed through to Homeowner as applicable.`],
    [`Limitation of liability`, `Contractor's total liability arising out of this contract will not exceed the total contract price. Neither party is liable for indirect, incidental, or consequential damages.`],
    ...(contractNotice(job) !== 'statutory' ? [[`Mechanic's lien notice`, job.governing_state === 'Kansas'
      ? `Under Kansas law, contractors, subcontractors, and material suppliers who furnish labor or materials for this project may file a lien against the property if not paid in full. A lien must generally be filed within four (4) months of the last date labor or materials were supplied. This notice does not waive or limit any party's statutory rights.`
      : `Missouri law (RSMo § 429.012) requires this notice on residential improvement contracts: "Notice to Owner: Failure of this contractor or subcontractors to pay for labor or materials may result in the filing of a mechanic's lien against your property. Missouri law permits your contractor or a subcontractor or supplier to enforce such a claim against your property even if you have paid your contractor in full." Missouri generally allows lien claims to be filed within six (6) months of the last date labor or materials were supplied. This notice does not waive or limit any party's statutory rights.`]] : []),
    [`Dispute resolution`, `The parties agree to first attempt to resolve any dispute through good-faith negotiation, then mediation before litigation. This contract is governed by the laws of the State of ${state}.`],
    [`Termination`, `Either party may terminate this contract for material breach not cured within fourteen (14) days of written notice. Homeowner will pay for all work completed and materials procured through the date of termination.`],
  ];
}

function commercialList(job) {
  const state = job.governing_state || 'Missouri';
  return [
    [`Scope of work and additional work`, `McLoud Construction agrees to perform the Work referenced on page 1. Owner agrees that any supplements or additions to Work ("Additional Work") may be accomplished verbally or with a written change order. The Additional Work includes betterment, owner selected changes, and/or enforcement of code or requirements by municipality or building department ("Code Upgrade Work"). McLoud Construction is specifically authorized, and Owner agrees to pay for, all Code Upgrade Work as well as other Additional Work. The foregoing notwithstanding, McLoud Construction shall NOT be required to perform Code Upgrade or Additional Work without satisfactory payment arrangements.`],
    [`Change orders`, `Any change to the scope of work, contract price, or project schedule must be documented in a written change order signed by both parties before the additional work begins. Verbal authorizations are not binding.`],
    [`Concealed & unforeseen conditions`, `The contract price is based on visible conditions and information available at the time of this agreement. If concealed or unforeseen conditions are discovered once work begins, Contractor will notify Owner promptly and the parties will address the additional cost and schedule impact through a written change order.`],
    [`Insurance & indemnification`, `Contractor will maintain commercial general liability insurance and workers' compensation coverage as required by law, and will provide certificates of insurance upon request. Each party agrees to indemnify and hold the other harmless from claims arising from its own negligent acts or omissions, to the extent permitted by applicable law.`],
    [`Warranty`, `Contractor warrants its workmanship to be free from defects for one (1) year from the date of substantial completion. This warranty does not cover normal wear, misuse, lack of maintenance, or work performed by others.`],
    [`Limitation of liability`, `Contractor's total liability arising out of this contract will not exceed the total contract price. Neither party is liable for indirect, incidental, or consequential damages.`],
    ...(contractNotice(job) !== 'statutory' ? [[`Mechanic's lien notice`, `Under ${state} law, contractors, subcontractors, and material suppliers who furnish labor or materials for this project may have lien rights against the property if not paid in full.`]] : []),
    [`Dispute resolution`, `The parties agree to first attempt to resolve any dispute through good-faith negotiation, then mediation before litigation. This contract is governed by the laws of the State of ${state}.`],
    [`Termination`, `Either party may terminate this contract for material breach not cured within fourteen (14) days of written notice. Owner will pay for all work completed and materials procured through the date of termination.`],
  ];
}

export function contractKind(job) {
  const commercial = job.project_type === 'commercial';
  return {
    commercial,
    title: `${commercial ? 'Commercial' : 'Residential'} Construction Contract`,
    party: commercial ? 'Owner' : 'Homeowner',
  };
}

// [title, body] pairs, in the order they appear after any additional terms.
export const contractClauses = (job, commercial = job.project_type === 'commercial') => (commercial ? commercialList(job) : residentialList(job));
