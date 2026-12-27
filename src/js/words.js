// words.js - finds the word someone probably meant.

/** How different two words are (insert, remove, replace, swap). */
export function distance(a, b) {
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** The entry of `list` that looks most like `word`, or null. */
export function closest(word, list) {
  const w = word.toLowerCase();
  let best = null, at = w.length < 3 ? 1 : Math.ceil(w.length / 3) + 1;
  for (const item of list) {
    const d = distance(w, item.toLowerCase());
    if (d < at) { best = item; at = d; }
  }
  return best;
}
