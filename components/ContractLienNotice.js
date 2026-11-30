import { NOTICE_TEXT, NOTICE_TITLE } from '../lib/noticeToOwner';

// RSMo 429.012 requires ten point bold type. 14px prints at about 10.7 point on
// the letter size copy. Do not shrink it or change the wording.
const TYPE = { fontSize: 14, fontWeight: 700, lineHeight: 1.5, color: '#1C1B19', margin: 0 };

export default function ContractLienNotice() {
  return (
    <div style={{ border: '2px solid #1C1B19', borderRadius: 4, padding: '12px 14px', margin: '0 0 12px', breakInside: 'avoid' }}>
      <p style={{ ...TYPE, textTransform: 'uppercase', textAlign: 'center', marginBottom: 8 }}>{NOTICE_TITLE}</p>
      <p style={TYPE}>{NOTICE_TEXT}</p>
    </div>
  );
}
