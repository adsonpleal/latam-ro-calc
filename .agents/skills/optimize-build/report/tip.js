// The simulator's white description box: hover, keyboard focus or tap on a [data-tip]. TIPS is written above this.
const box = document.getElementById('tip');
let on = null, timer = 0, touch = 0;
const hide = () => { clearTimeout(timer); on?.removeAttribute('aria-describedby'); on = null; box.hidden = true; };
const show = el => {
  hide(); on = el; box.innerHTML = TIPS[el.dataset.tip]; box.hidden = false; box.scrollTop = 0; el.setAttribute('aria-describedby', 'tip');
  const r = el.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, W = document.documentElement.clientWidth, H = innerHeight, g = 6;
  let x = r.left + r.width / 2 - w / 2, y;
  if (r.top - g - h >= 0) y = r.top - g - h; else if (r.bottom + g + h <= H) y = r.bottom + g;
  else { y = Math.max(g, Math.min(H - h - g, r.top)); if (r.right + g + w <= W) x = r.right + g; else if (r.left - g - w >= 0) x = r.left - g - w; }
  box.style.left = Math.max(g, Math.min(W - w - g, x)) + 'px'; box.style.top = y + 'px';
};
const later = (f, ms) => { clearTimeout(timer); timer = setTimeout(f, ms); };
addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') touch = Date.now(); }, true);
const tapped = () => Date.now() - touch < 800;
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  if (box.contains(e.target)) return clearTimeout(timer);
  const el = e.target.closest('[data-tip]');
  if (el === on && el) clearTimeout(timer); else if (el) later(() => show(el), 350); else if (on) later(hide, 150); else clearTimeout(timer);
});
document.documentElement.addEventListener('pointerleave', () => later(hide, 150));
document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el && el.matches(':focus-visible') && !tapped()) show(el); });
document.addEventListener('focusout', () => { if (!tapped() && !box.matches(':hover')) hide(); });
document.addEventListener('click', e => { if (!tapped() || box.contains(e.target)) return; const el = e.target.closest('[data-tip]'); if (el && el !== on) show(el); else hide(); });
addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
// Tabbing to an item out of sight scrolls the page: the description has to follow it, not close.
addEventListener('scroll', e => {
  if (e.target === box) return;
  const r = on?.getBoundingClientRect();
  if (on && on === document.activeElement && on.matches(':focus-visible') && !tapped() && r.bottom > 0 && r.top < innerHeight) show(on); else hide();
}, true);
