export default function Lede({ parts }) {
  return (
    <p className="lt-lede">
      {parts.map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : p.num ? <span key={i} className="lt-num">{p.text}</span> : p.text))}
    </p>
  );
}
