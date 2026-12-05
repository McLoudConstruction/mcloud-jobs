'use client';
import { useSub } from './SubShell';
import { Section } from './ui';
import { usePush } from '../../lib/usePush';

const NOTE = { install: 'pushInstall', unsupported: 'pushUnsupported', blocked: 'pushBlocked', off: 'pushOff', on: 'pushOn' };

export default function PushSection() {
  const { t, session } = useSub();
  const { state, busy, error, tested, enable, disable, test } = usePush(session.access_token);
  if (!NOTE[state]) return null;
  return (
    <Section title={t('pushTitle')} id="notifications">
      <p className="sb-muted sb-small" style={{ marginTop: 8 }}>{t(NOTE[state])}</p>
      {state === 'off' && <div className="sb-actions"><button type="button" className="sb-btn" onClick={enable} disabled={busy}>{busy ? t('saving') : t('pushTurnOn')}</button></div>}
      {state === 'on' && (
        <div className="sb-actions">
          <button type="button" className="sb-btn" onClick={test} disabled={busy}>{t('pushTest')}</button>
          <button type="button" className="sb-btn" onClick={disable} disabled={busy}>{t('pushTurnOff')}</button>
        </div>
      )}
      {tested && <p className="sb-ok" role="status">{t('pushSent')}</p>}
      {error && <p className="sb-error" role="alert">{error}</p>}
    </Section>
  );
}
