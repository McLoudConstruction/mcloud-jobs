// The frame for sign in screens: the topographic map behind one card, with the
// wordmark at the top of the card.
import { WORDMARK } from '../lib/brand/tokens';

export default function AuthScreen({ children }) {
  return (
    <div className="login-wrap topo-bg">
      <div className="login-card">
        <img className="login-wordmark" src={WORDMARK.src} alt={WORDMARK.alt} width={WORDMARK.width} height={WORDMARK.height} />
        {children}
      </div>
    </div>
  );
}
