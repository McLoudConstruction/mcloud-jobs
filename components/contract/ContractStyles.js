'use client';
// How both contracts look on screen and on paper.
export default function ContractStyles() {
  return (
    <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Big+Shoulders:wght@700;800&display=swap');
        body { background: #EDE7DA; margin: 0; }
        .doc-outer { padding: 40px; display: flex; justify-content: center; }
        .doc-page { background: #fff; width: 100%; max-width: 800px; min-height: 1000px; box-shadow: 0 6px 24px rgba(0,0,0,0.12); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
        .doc-header { background: #fff; padding: 28px 48px 22px; display: flex; align-items: center; gap: 16px; border-bottom: 4px solid #1C1B19; }
        .doc-logo { width: 170px; height: auto; display: block; }
        .doc-header-tagline { font-family: 'Big Shoulders', sans-serif; font-weight: 800; line-height: 0.92; text-transform: uppercase; letter-spacing: -0.01em; align-self: flex-end; }
        .doc-tagline-l1, .doc-tagline-l2 { display: block; font-size: 19px; }
        .doc-tagline-l1 { color: #1C1B19; }
        .doc-tagline-l2 { color: #9B773D; }
        .doc-brand-tag { margin-left: auto; font-weight: 700; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #9B773D; text-align: right; }
        .doc-num { display: block; font-weight: 500; font-size: 10.5px; letter-spacing: 0.05em; color: #6b6350; text-transform: none; margin-top: 3px; }
        .doc-body { padding: 38px 48px 56px; }
        .doc-title { font-weight: 700; font-size: 22px; color: #9B773D; margin: 0 0 18px; }
        .party-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; padding-bottom: 20px; margin-bottom: 26px; border-bottom: 1px solid #ded7c0; }
        .party-grid h4 { font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #9B773D; margin: 0 0 6px; }
        .party-grid p { font-size: 12.5px; line-height: 1.55; color: #1C1B19; margin: 0; }
        .party-grid p.dim { color: #6b6350; }
        .section { margin-bottom: 24px; break-inside: avoid; }
        .section h3 { font-weight: 700; font-size: 12.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #9B773D; margin: 0 0 10px; padding-left: 11px; border-left: 3px solid #9B773D; break-after: avoid; }
        .section p { font-size: 12.5px; line-height: 1.65; color: #1C1B19; margin: 0 0 6px; }
        .section p.empty { color: #a8a29a; font-style: italic; }
        .doc-list { margin: 0; padding-left: 0; list-style: none; }
        .doc-list li { font-size: 12.5px; line-height: 1.6; color: #1C1B19; padding-left: 20px; position: relative; margin-bottom: 7px; break-inside: avoid; }
        .doc-list li::before { content: "—"; position: absolute; left: 0; color: #9B773D; }
        .doc-list li.empty { color: #a8a29a; font-style: italic; }
        .group-heading { margin: 32px 0 18px; padding-top: 20px; border-top: 2px solid #1C1B19; break-after: avoid; }
        .group-heading h2 { font-weight: 700; font-size: 15px; letter-spacing: 0.08em; text-transform: uppercase; color: #1C1B19; margin: 0 0 4px; }
        .group-heading p { font-size: 11px; color: #6b6350; font-style: italic; margin: 0; }
        .price-box { background: #faf6ec; border: 1px solid #ded7c0; border-radius: 6px; padding: 16px 20px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; break-inside: avoid; }
        .price-label { font-weight: 700; font-size: 11.5px; letter-spacing: 0.06em; text-transform: uppercase; color: #9B773D; }
        .price-amount { font-weight: 700; font-size: 19px; color: #1C1B19; }
        .milestone-table { width: 100%; border-collapse: collapse; font-size: 12px; }
        .milestone-table th { text-align: left; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #6b6350; font-weight: 600; padding: 0 0 6px; border-bottom: 1px solid #ded7c0; }
        .milestone-table td { padding: 7px 0; border-bottom: 1px solid #f0ece0; color: #1C1B19; }
        .milestone-table td.amt { text-align: right; white-space: nowrap; padding-left: 12px; }
        .sig-block { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 10px; }
        .party-grid { break-inside: avoid; }
        .milestone-table { break-inside: avoid; }
        @media (max-width: 700px) {
          .doc-outer { padding: 12px; }
          .doc-header { padding: 18px 20px; flex-wrap: wrap; }
          .doc-tagline-l1, .doc-tagline-l2 { font-size: 14px; }
          .doc-body { padding: 20px 20px 40px; }
          .party-grid { grid-template-columns: 1fr; }
          .sig-block { grid-template-columns: 1fr; gap: 20px; }
          .doc-logo { width: 130px; }
        }
        .continued-note { display: none; font-size: 11px; font-style: italic; color: #6b6350; text-align: center; padding-top: 14px; margin-bottom: 10px; border-top: 1px dashed #ded7c0; }
        @media print { .continued-note { display: block; } .no-print { display: none !important; } body { background: #fff; } .doc-outer { padding: 0; } .doc-page { box-shadow: none; max-width: none; } .sig-editing { display: none !important; } }
        @page { margin: 0.4in 0.5in; }
      `}</style>
  );
}
