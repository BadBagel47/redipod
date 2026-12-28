// B-060: keeps what is on screen when a list is drawn again. An element is only made anew when its content changed, so
// nothing fades in twice, and focus and scroll position stay.

/**
 * rows = [{ key, sig: what the element depends on, make(): element, set?(element): cheap updates each time, still?: true
 * when it is not new but only came into view, so it has no intro }], in order.
 */
export function keepRows(parent, rows) {
  const old = parent.keptRows || new Map(), now = new Map();
  for (const r of rows) if (!now.has(r.key)) now.set(r.key, r);
  for (const [key, e] of old) if (!now.has(key)) { e.el.remove(); old.delete(key); }
  let prev = null;
  for (const [key, r] of now) {
    let e = old.get(key);
    if (!e || e.sig !== r.sig) {
      const el = r.make();
      // It was already there: no intro
      if (e || r.still) el.style.animation = 'none';
      if (e) e.el.replaceWith(el);
      e = { el, sig: r.sig };
    }
    const next = prev ? prev.nextSibling : parent.firstChild;
    if (e.el !== next) parent.insertBefore(e.el, next);
    r.set?.(e.el);
    prev = e.el;
    now.set(key, e);
  }
  parent.keptRows = now;
}
