'use client';
// Conversations as two panes split by one line. Messages are plain text blocks;
// what the platform sent on its own reads as a dated line in the same thread.
import { useState } from 'react';
import Link from 'next/link';

const clock = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const day = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const isToday = d => d.toDateString() === new Date().toDateString();
const listTime = v => { const d = new Date(v); return isToday(d) ? clock(d) : day(d); };
const stamp = v => { const d = new Date(v); return `${isToday(d) ? 'Today' : day(d)} · ${clock(d)}`; };
const CHANNEL = { email: 'email', portal: 'customer portal', sub: 'subcontractor messages' };
const bodyOf = m => (m.text || '').replace(/\n{3,}/g, '\n\n').trim();

function Message({ m, name }) {
  const [open, setOpen] = useState(false);
  const body = bodyOf(m);
  const long = body.length > 320 || body.split('\n').length > 7;
  return (
    <article className={`li-msg ${m.out ? 'out' : ''}`}>
      <div className="li-who"><b>{m.out ? 'You' : name}</b><time dateTime={m.at}>{stamp(m.at)}</time></div>
      {m.subject && <div className="li-subject">{m.subject}</div>}
      <div className={`li-text ${long && !open ? 'clamp' : ''}`}>{body || '(no text)'}</div>
      {long && <button type="button" className="lt-text quiet" onClick={() => setOpen(o => !o)}>{open ? 'Show less' : 'Show more'}</button>}
    </article>
  );
}

// Something sent with a topic (an estimate, an invite, a reminder).
function Sent({ m, name }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="li-event">
      <div className="li-event-row">
        <time dateTime={m.at}>{stamp(m.at)}</time>
        <span><b>{m.topic}</b> to {name}</span>
        <button type="button" className="lt-text" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide email' : 'View email'}</button>
      </div>
      {open && <div className="li-event-body"><div className="li-subject">{m.subject}</div><div className="li-text">{bodyOf(m) || '(no text)'}</div></div>}
    </article>
  );
}

export default function InboxLight({ conversations, selected, jobId, onOpen, onBack, reply, setReply, onSend, sending, error, onDelete, deleting, scrollRef }) {
  const [unreadFirst, setUnreadFirst] = useState(false);
  const list = unreadFirst ? [...conversations].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0)) : conversations;
  const first = (selected?.name || '').split(/[\s@]/)[0];

  return (
    <div className={`li ${selected ? 'open' : ''} ${jobId ? 'in-job' : ''}`}>
      <aside className="li-list" aria-label="Conversations">
        <div className="li-list-head">
          <span className="lt-eyebrow">All conversations</span>
          <button type="button" className="lt-sh-link" aria-pressed={unreadFirst} onClick={() => setUnreadFirst(v => !v)}>{unreadFirst ? 'Newest first' : 'Unread first'}</button>
        </div>
        {!list.length && <div className="lt-empty">No conversations yet. Everything sent from a job shows up here.</div>}
        <ul>
          {list.map(c => (
            <li key={c.key}>
              <button type="button" className={`li-item ${selected?.key === c.key ? 'on' : ''} ${c.unread ? 'unread' : ''}`} aria-current={selected?.key === c.key ? 'true' : undefined} onClick={() => onOpen(c)}>
                <span className="li-name">{c.unread > 0 && <i aria-label="Unread" />}<span>{c.name}</span>{!jobId && c.project && <small>#{c.project}</small>}</span>
                <time dateTime={c.last.at}>{listTime(c.last.at)}</time>
                <span className="li-topic">{!jobId && !c.project ? 'System · ' : ''}{c.topic}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="li-thread" aria-label="Messages">
        {!selected ? <div className="li-none">Select a conversation</div> : (
          <>
            <header className="li-head">
              <button type="button" className="lt-text li-back" onClick={onBack}>‹ Inbox</button>
              <div className="li-title">
                <h2>{selected.name}{selected.project && <small>#{selected.project}</small>}</h2>
                <div className="lt-sub">{selected.topic} · {CHANNEL[selected.channel]}{selected.address ? ` · ${selected.address}` : ''}</div>
              </div>
              <div className="lt-actions">
                {!jobId && selected.jobId && <Link href={`/jobs/${selected.jobId}`} className="v2-btn">Open job</Link>}
                <button type="button" className="lt-text quiet" onClick={onDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete'}</button>
              </div>
            </header>
            <div className="li-scroll" ref={scrollRef}>
              {selected.msgs.map(m => (m.out && m.topic && m === selected.msgs[0]
                ? <Sent key={m.id} m={m} name={selected.name} />
                : <Message key={m.id} m={m} name={selected.name} />))}
            </div>
            {error && <div className="lt-error" role="alert">{error}</div>}
            <form className="li-compose" onSubmit={onSend}>
              <textarea rows={1} value={reply} aria-label={`Write to ${selected.name}`} placeholder={`Write to ${first || 'them'}…`}
                onChange={e => { setReply(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`; }}
                onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSend(e); }} />
              <button type="submit" className="v2-btn lt-ink" disabled={sending || !reply.trim()}>{sending ? 'Sending…' : 'Send'}</button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
