// One printed page drawn on screen from the same marks the PDF was made from.
const FONTS = {
  display: ['McL Display', 800], body: ['McL Body', 400], bodyBold: ['McL Body', 600],
  mono: ['McL Mono', 500], monoBold: ['McL Mono', 600],
};

export default function PageSvg({ marks = [], label, hidden = false }) {
  return (
    <svg className="ct-page" viewBox="0 0 612 792" xmlns="http://www.w3.org/2000/svg" aria-label={hidden ? undefined : label} aria-hidden={hidden || undefined}>
      <rect width="612" height="792" fill="#fff" />
      {marks.map((m, i) => {
        if (m.type === 'rect') return <rect key={i} x={m.x} y={m.y} width={m.width} height={m.height} fill={m.color} />;
        if (m.type === 'image') return <image key={i} href={m.src} x={m.x} y={m.y} width={m.width} height={m.height} preserveAspectRatio="none" />;
        if (m.type === 'path') return <path key={i} d={m.d} transform={`translate(${m.x} ${m.y})`} fill={m.color} />;
        const [family, weight] = FONTS[m.font] || FONTS.body;
        return (
          <text key={i} x={m.x} y={m.y} fontSize={m.size} fontFamily={family} fontWeight={weight} fill={m.color}
            letterSpacing={m.tracking || undefined} textLength={m.width} lengthAdjust="spacingAndGlyphs" style={{ whiteSpace: 'pre' }}>{m.text}</text>
        );
      })}
    </svg>
  );
}
