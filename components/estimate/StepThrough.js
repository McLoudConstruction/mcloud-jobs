// The way back to the page by page view from the one page letter. It sits
// above the letter because the header has no room for it on a phone.
export default function StepThrough({ onClick }) {
  return <p className="cp-switch cx-noprint"><button type="button" className="cp-ask" onClick={onClick}>View page by page</button></p>;
}
