// The way into the section by section view from the one page letter. It sits
// above the letter because the header has no room for it on a phone.
export default function StepThrough({ onClick }) {
  return <p className="cp-switch cx-noprint"><button type="button" className="cp-ask" onClick={onClick}>Step through this estimate</button></p>;
}
