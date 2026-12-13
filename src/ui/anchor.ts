// スクロール位置の保持：画面の中身が更新されても、いま見ている行が動かないようにする。
// Chrome などには標準の仕組み（scroll anchoring）があるが、iPhone の Safari にはないので自前で行う。
let el: HTMLElement | null = null;
let anchor: Element | null = null;
let top0 = 0;

function pick() {
  anchor = null;
  if (!el || el.scrollTop <= 0) return;
  const r = el.getBoundingClientRect();
  let a = document.elementFromPoint(r.left + Math.min(40, r.width / 4), r.top + 24);
  // 文字の断片ではなく、行やカードなどのまとまりを目印にする
  while (a && a !== el && a.parentElement && a.getBoundingClientRect().height < 16) a = a.parentElement;
  if (!a || a === el || !el.contains(a)) return;
  anchor = a; top0 = a.getBoundingClientRect().top;
}

export function attachAnchor(c: HTMLElement) {
  el = c;
  c.style.overflowAnchor = 'none';
  c.addEventListener('scroll', pick, { passive: true });
  new MutationObserver(() => {
    if (!el) return;
    if (anchor && anchor.isConnected && el.scrollTop > 0) {
      const d = anchor.getBoundingClientRect().top - top0;
      if (Math.abs(d) >= 1) el.scrollTop += d;
    }
    pick();
  }).observe(c, { childList: true, subtree: true, characterData: true });
}
