// Which steps are worth a question to the person: money, and what reaches other people or can't be taken back.
// It goes by what inpage.js says about the thing: its words, or, when it has none, what it looks like and what is beside it.
const W = String.raw`(order|booking|reservation|subscription|account|plan|membership)`;
export const PAY = /\b(buy|pay|purchase|place (your |my )?(order|bet)|order now|submit order|complete (order|purchase|payment|booking)|confirm (order|purchase|payment|booking|bet|and pay)|book now|reserve|subscribe|start (free )?trial|donate|deposit|withdraw|transfer|send money|check ?out|bet now)\b/i;
export const SEND = new RegExp(String.raw`\b(send|post|publish|tweet|reply|submit|confirm|approve|authori[sz]e|delete|remove|erase|wipe|destroy|discard|terminate|revoke|(cancel|close) (my |your |this |the )?${W}|factory reset|reset (everything|all|account)|deactivate|unsubscribe|sign|accept|agree|share|invite|save changes)\b`, 'i');
/// A link with an address mostly just opens a page, so only one that starts by saying what it does for good counts.
const LINK = new RegExp(String.raw`^(yes\b\W*)?(i )?(permanently )?(delete|remove|erase|wipe|destroy|terminate|revoke|deactivate|unsubscribe|confirm|approve|accept|agree|publish|(cancel|close) (my |your |this |the )?${W})\b(?!.*\bfilters?\b)`, 'i');
const WHERE = /(^|\/)(delete|remove|destroy|deactivate|unsubscribe)(\/|$)|[?&](action|do|op|cmd)=(delete|remove|destroy|send|publish)\b/i;
/// Yes, OK and Continue mean whatever the box around them is about.
const BLAND = /^(ok(ay)?|yes|sure|continue|proceed|go( ahead)?|do it|done|finish|next|apply|save|yes\b.{0,30})$/i, FINAL = /\b(delet(e|ed|ing)|remov(e|ed|ing)|eras(e|ed)|permanent(ly)?|(can('|’)?t|cannot|can not) be (undone|reversed|recovered)|are you sure|send|publish|unsubscribe|deactivate)\b/i;
const LOOKS = /\b(send|submit|paper ?plane|trash( ?can)?|delete|destroy|publish)\b/i, LOOKS_PAY = /\b(buy|pay|checkout|purchase)\b/i, LOOKS_FINE = /\b(close|cancel|dismiss|menu|hamburger|search|magnif\w*|emoji|smil\w*|attach\w*|clip|mic\w*|voice|gif|sticker|expand|collapse|chevron|next|prev\w*|play|pause|copy|settings|gear|plus|add|bold|italic|format\w*)\b/i;
const CHAT = /\b(message|msg|reply|comment|chat|dm|tweet|post|compose|what('|’)?s (happening|on your mind))\b|\bwrite (to|a|an|something)\b/i, SENDS = /\b(send|post|publish|reply|submit|comment|tweet|share)\b/i;

const quote = s => '"' + String(s).slice(0, 60) + (String(s).length > 60 ? '…' : '') + '"', said = s => /[\p{L}\p{N}]/u.test(s) ? s.trim() : '';
const kind = s => PAY.test(s) ? 'pay' : SEND.test(s) ? 'send' : null, ask = (kind, words) => kind && { kind, words };
const boxed = b => b.say ? ' beside ' + quote(b.say) : ' beside a box you write in';

/// A click, or Enter or Space on something that isn't a box to type in.
export function pressing(a) {
  if (a.box) return null; let w = said(a.name || '') || said(a.words || ''); if (w.length > 60 && said(a.own || '') && a.own.length < 60) w = a.own;
  const name = `press ${quote(w)}`, short = w.length < 60 ? w : /^(button|input|a)$/.test(a.tag) || a.button ? w.slice(0, 40) : '';
  if (w) {
    if (PAY.test(short)) return ask('pay', name);
    if (a.page) { if (w.length < 45 && LINK.test(w) || WHERE.test(a.link)) return ask('send', name); return null; }
    if (a.cookies && /accept|agree|reject|save|confirm|allow/i.test(w)) return null;   // a cookie notice isn't worth a question
    if (SEND.test(short)) return ask('send', name);
    if (BLAND.test(w) && a.around) { const k = PAY.test(a.around) ? 'pay' : FINAL.test(a.around) ? 'send' : null; return ask(k, `${name} on: ${quote(a.around)}`); }
    return null;
  }
  // no words at all
  if (a.page) return WHERE.test(a.link) ? ask('send', `open a link with no words, to ${quote(a.link.replace(/^https?:\/\//, ''))}`) : null;
  const h = a.hint || '', cross = /^[\s×✕✖✗xX]+$/.test(a.words || ''); if (!a.button && !LOOKS.test(h)) return null; if (/search|magnif/i.test(h) || a.beside?.search || a.searches) return null;
  if (LOOKS_PAY.test(h)) return ask('pay', 'press a button with no words that looks like paying');
  if (LOOKS.test(h)) return ask('send', `press a button with no words that looks like ${quote(h.match(LOOKS)[0])}`);
  if (cross || LOOKS_FINE.test(h)) return null;
  if (a.sends) return ask('send', 'press a button with no words that sends a form');
  if (a.beside && (a.beside.many || CHAT.test(a.beside.label))) return ask('send', 'press a button with no words' + boxed(a.beside));
  return null;
}
/// Enter in a box: it may send the form the box is in, or the message.
export function entering(a, held = '') {
  const many = a.box === 'many'; if (many && /shift/i.test(held) || a.searches) return null;
  const label = said(a.name || '') || said(a.say || ''), at = label ? `press Enter in ${quote(label)}` : 'press Enter in a box', maybe = at + ', which may send it';
  if (a.submit && !many) return ask(kind(a.submit), `send a form with ${quote(a.submit)}`) || (CHAT.test(label + ' ' + a.label) ? ask('send', maybe) : null);
  if (!a.box) return null;
  if (many && /ctrl|control|meta|cmd|win/i.test(held)) return ask('send', maybe);
  if (CHAT.test(label + ' ' + a.label) || a.icon && a.posts || (a.near || []).some(b => said(b.words) ? SENDS.test(b.words) : LOOKS.test(b.hint))) return ask('send', maybe);
  return null;
}
/// OK on a pop-up box the page put up.
export const agreeing = d => d.kind === 'alert' ? null : ask(kind(d.says) || (FINAL.test(d.says) ? 'send' : null), `press OK on ${quote(d.says)}`);
