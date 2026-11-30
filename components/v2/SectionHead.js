// A section title with a heavy rule under it. This replaces a card header.
export default function SectionHead({ id, title, count, children }) {
  return (
    <div className="lt-sh">
      <h2 id={id}>{title}{count !== undefined && count !== null && <span>{count}</span>}</h2>
      {children && <div className="lt-sh-side">{children}</div>}
    </div>
  );
}
