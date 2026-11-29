// The client facing brand. Used by the customer portal, the PDF and emails.
// The staff app keeps its own look.
export const BRAND = {
  tan: '#9b773d',
  ink: '#1c1b19',
  paper: '#ede7da',
  sheet: '#ffffff',
  muted: '#6b6657',
  rule: '#d9d3c5',
  green: '#2f6b43',
  red: '#9b3b32',
};

// The Block M, drawn from the printed estimate. A 31.5 by 26.77 box.
export const BLOCK_M_PATH = 'M0 0H6.3V2.16L15.75 11.61L25.19 2.16V0H31.49V3.15H30.7V26.77H25.98V8.17L17.07 16.93C16.19 17.45 15.3 17.45 14.42 16.93L5.51 8.17V26.77H0.79V3.15H0Z';
export const BLOCK_M_BOX = { width: 31.5, height: 26.8 };

export const WORDMARK = { src: '/brand/mcloud-wordmark.png', width: 640, height: 230, alt: 'McLoud Construction' };
