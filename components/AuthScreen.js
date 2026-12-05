// The frame for sign in screens: the topographic map behind one card, with the
// wordmark at the top of the card and the Block M at its foot.
import { BLOCK_M_PATH, BLOCK_M_BOX, WORDMARK } from '../lib/brand/tokens';

export default function AuthScreen({ children }) {
  return (
    <div className="login-wrap topo-bg">
      <div className="login-card">
        <img className="login-wordmark" src={WORDMARK.src} alt={WORDMARK.alt} width={WORDMARK.width} height={WORDMARK.height} />
        {children}
        <svg className="login-mark" viewBox={`0 0 ${BLOCK_M_BOX.width} ${BLOCK_M_BOX.height}`} aria-hidden="true"><path d={BLOCK_M_PATH} fill="currentColor" /></svg>
      </div>
    </div>
  );
}
