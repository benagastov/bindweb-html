// The little that the documentation needs: search, copy buttons, playground links.
(() => {
  const root = document.documentElement.dataset.root;
  // ---- copy
  for (const pre of document.querySelectorAll('pre.code')) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copy' });
    b.onclick = async () => { b.remove(); const text = pre.textContent; pre.append(b); await navigator.clipboard.writeText(text); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); };
    pre.append(b);
  }
  // ---- "open in the playground" on every live example
  for (const e of document.querySelectorAll('bindweb-editor')) {
    const a = Object.assign(document.createElement('a'), { slot: 'buttons', textContent: 'Playground', href: `${root}playground.html` });
    a.addEventListener('click', () => { a.href = `${root}playground.html#code=${encodeURIComponent(e.value)}`; });
    customElements.whenDefined('bindweb-editor').then(() => e.append(a));
  }
  // ---- search
  const box = document.querySelector('.search input'), list = document.querySelector('.results');
  if (!box) return;
  const words = (s) => s.toLowerCase().split(/[^\p{L}\p{N}_-]+/u).filter(Boolean);
  const find = () => {
    const q = words(box.value);
    list.replaceChildren();
    if (!q.length || !globalThis.searchIndex) return;
    const hits = [];
    for (const [url, page, title, text] of globalThis.searchIndex) {
      const t = title.toLowerCase(), p = page.toLowerCase(), x = text.toLowerCase();
      let score = 0;
      for (const w of q) { const s = (t === w ? 30 : t.startsWith(w) ? 14 : t.includes(w) ? 9 : 0) + (p.includes(w) ? 3 : 0) + (x.includes(w) ? 2 : 0); if (!s) { score = 0; break; } score += s; }
      if (score) hits.push([score, url, page, title, text]);
    }
    hits.sort((a, b) => b[0] - a[0]);
    for (const [, url, page, title, text] of hits.slice(0, 12)) {
      const at = Math.max(0, text.toLowerCase().indexOf(q[0]) - 30);
      const li = document.createElement('li'), a = Object.assign(document.createElement('a'), { href: root + url });
      a.append(title === page ? title : `${page}: ${title}`, Object.assign(document.createElement('small'), { textContent: text.slice(at, at + 110) }));
      li.append(a); list.append(li);
    }
    if (!hits.length) list.append(Object.assign(document.createElement('li'), { textContent: 'Nothing found.', style: 'padding:.5rem .7rem' }));
  };
  box.addEventListener('focus', () => { if (!globalThis.searchIndex) document.head.append(Object.assign(document.createElement('script'), { src: `${root}assets/search.js`, onload: find })); });
  box.addEventListener('input', find);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { box.value = ''; find(); }
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT|BINDWEB-EDITOR)$/.test(document.activeElement.tagName)) { e.preventDefault(); box.focus(); }
    if (/^Arrow(Up|Down)$/.test(e.key) && box.closest('.search').contains(document.activeElement)) {
      e.preventDefault();
      const all = [box, ...list.querySelectorAll('a')], at = all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      all[Math.max(0, Math.min(all.length - 1, at))].focus();
    }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) list.replaceChildren(); });
})();
