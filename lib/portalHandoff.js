// Where a customer goes once the contract is signed.
export function signedPortalPath(jobId) {
  return `/customerportal/projects?job=${encodeURIComponent(jobId)}`;
}

// Links inside the portal ask for the document itself, so they are not sent
// back to the portal.
export function wantsDocument(search) {
  return new URLSearchParams(search || '').get('view') === 'document';
}

export function estimateDocumentPath(jobId) {
  return `/jobs/${jobId}/proposal?view=document`;
}
