// The subcontractor agreement is stored as plain text in Settings: opening
// paragraphs, then one "## Title" line above each section.
export function parseAgreement(text) {
  const preface = [];
  const clauses = [];
  let current = null;
  for (const line of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const heading = /^##\s+(.+)$/.exec(line.trim());
    if (heading) { current = [heading[1].trim(), []]; clauses.push(current); continue; }
    if (current) current[1].push(line);
    else if (line.trim()) preface.push(line.trim());
  }
  return { preface, clauses: clauses.map(([title, lines]) => [title, lines.join('\n').trim()]) };
}
