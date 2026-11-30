// In app messages, questions and text entry, used in place of the browser's own
// pop ups. Plain DOM, so any screen can call these without extra wiring.
//   notify('Saved.')
//   if (!(await askConfirm('Delete this?'))) return;
//   const name = await askText('Name it', 'Default');   // null if cancelled

// Keeps a label centered when a button is wider than its words.
const BUTTON = 'min-height:44px;min-width:88px;justify-content:center;text-align:center';

const BOX = 'border:1px solid var(--panel-line, #ccc);border-radius:12px;padding:18px;width:min(440px, calc(100vw - 32px));box-sizing:border-box;background:var(--card-bg, #fff);color:var(--ink, #1c1b19);font-family:var(--font-family, system-ui);box-shadow:0 12px 40px rgba(0,0,0,.3)';

// The button label for a question, so it says what it will do.
export function confirmLabel(message) {
  const first = String(message || '').trim().match(/^(Delete|Remove|Void|Discard|Submit|Unlock|Revoke|Disable|Disconnect|Unlink|Award|Close|Move|Send|Replace|Cancel|Reopen|Skip|Publish|Pull|Turn off|Turn|Make|Take|Go back|Permanently delete)\b/i)?.[1];
  if (!first) return 'OK';
  const word = first.toLowerCase();
  if (word === 'turn') return 'Turn off';
  if (word === 'permanently delete') return 'Delete';
  // "Cancel" would sit next to the Cancel button, so say yes plainly.
  if (word === 'cancel') return 'Yes';
  if (word === 'make' || word === 'take') return 'Yes';
  return word[0].toUpperCase() + word.slice(1);
}

export const isDestructive = message => /^\s*(Delete|Permanently delete|Remove|Void|Discard|Revoke|Disable|Disconnect|Turn .* off)\b/i.test(String(message || ''));

function el(tag, style, text) {
  const node = document.createElement(tag);
  if (style) node.style.cssText = style;
  if (text != null) node.textContent = text;
  return node;
}

function open({ message, input, okLabel, cancel, danger }) {
  return new Promise(resolve => {
    const opener = document.activeElement;
    const dialog = el('dialog', BOX);
    dialog.className = 'app-dialog';
    const form = el('form', 'margin:0');
    form.method = 'dialog';
    const text = el('div', 'white-space:pre-wrap;font-size:14px;line-height:1.45;margin-bottom:14px;overflow-wrap:anywhere', String(message ?? ''));
    text.id = `app-dialog-${Math.random().toString(36).slice(2)}`;
    dialog.setAttribute('aria-labelledby', text.id);
    form.append(text);
    let field = null;
    if (input != null) {
      field = el('input', 'width:100%;box-sizing:border-box;margin-bottom:14px;font-size:16px;min-height:44px');
      field.value = input;
      field.setAttribute('aria-labelledby', text.id);
      form.append(field);
    }
    const row = el('div', 'display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap');
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      opener?.focus?.();
      resolve(field ? (ok ? field.value : null) : ok);
    };
    if (cancel) {
      const no = el('button', BUTTON, 'Cancel');
      no.type = 'button';
      no.className = 'btn';
      no.addEventListener('click', () => finish(false));
      row.append(no);
    }
    const yes = el('button', BUTTON, okLabel);
    yes.type = 'submit';
    yes.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    row.append(yes);
    form.append(row);
    dialog.append(form);
    form.addEventListener('submit', e => { e.preventDefault(); finish(true); });
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    // Keys typed here must not close or drive whatever is behind the dialog.
    dialog.addEventListener('keydown', e => e.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    // A delete should not happen just because Enter was pressed.
    (field || (danger ? row.firstChild : yes)).focus();
    field?.select();
  });
}

// The email as it will arrive, with Send or Cancel. The message is shown in a
// frame that cannot run anything.
export function previewEmail({ to, subject, html, note = '', okLabel = 'Send' }) {
  return new Promise(resolve => {
    const opener = document.activeElement;
    const dialog = el('dialog', `${BOX};width:min(640px, calc(100vw - 24px));max-height:calc(100vh - 24px)`);
    dialog.className = 'app-dialog';
    const title = el('div', 'font-weight:700;font-size:15px;margin-bottom:8px', 'Check this email before it goes');
    title.id = `app-dialog-${Math.random().toString(36).slice(2)}`;
    dialog.setAttribute('aria-labelledby', title.id);
    const line = (label, value) => el('div', 'font-size:13px;margin-bottom:4px;overflow-wrap:anywhere', `${label}: ${value}`);
    dialog.append(title, line('To', to), line('Subject', subject));
    if (note) dialog.append(el('div', 'font-size:12.5px;margin-bottom:4px;color:var(--ink-soft, #6b6560)', note));
    const frame = el('iframe', 'width:100%;height:min(420px, 50vh);border:1px solid var(--panel-line, #ccc);border-radius:8px;background:#fff;margin:8px 0 12px');
    frame.setAttribute('sandbox', '');
    frame.title = 'Email preview';
    frame.srcdoc = String(html || '');
    dialog.append(frame);
    const row = el('div', 'display:flex;justify-content:flex-end;gap:8px');
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      opener?.focus?.();
      resolve(ok);
    };
    const button = (label, className, ok) => {
      const b = el('button', 'min-height:48px;min-width:96px;justify-content:center;text-align:center', label);
      b.type = 'button';
      b.className = className;
      b.addEventListener('click', () => finish(ok));
      return b;
    };
    const no = button('Cancel', 'btn', false);
    row.append(no, button(okLabel, 'btn btn-primary', true));
    dialog.append(row);
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    dialog.addEventListener('keydown', e => e.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    no.focus();
  });
}

export function notify(message) {
  return open({ message, okLabel: 'OK' });
}

export function askConfirm(message) {
  return open({ message, okLabel: confirmLabel(message), cancel: true, danger: isDestructive(message) });
}

export function askText(message, initial = '') {
  return open({ message, input: initial ?? '', okLabel: 'OK', cancel: true });
}
