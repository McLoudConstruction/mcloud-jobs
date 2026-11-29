export function estimatePdfName(doc) {
  return `McLoud-Estimate-${(doc.number || doc.title || 'draft').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-|-$/g, '')}.pdf`;
}
