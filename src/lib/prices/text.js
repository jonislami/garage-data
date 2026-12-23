// Text helpers for the price search: accents, typos and Albanian word endings.

// "Gurtnët  e Përparme" -> "gurtnet e perparme"; doubled letters are collapsed ("rripi" = "ripi")
export function fold(text) {
  return String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z])\1+/g, '$1');
}

// Words of a description. "5W-30" -> "5w30", "2.0TDI" -> "2.0","tdi", "1,6" -> "1.6"
export function tokenize(text) {
  return fold(text)
    .replace(/\b(\d{1,2})\s*w\s*-?\s*(\d{2})\b/g, '$1w$2')
    .replace(/(\d),(\d)(?!\d)/g, '$1.$2')
    .replace(/\b(\d\.\d)\s*l?(?=[a-z])/g, '$1 ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(' ')
    .map(w => w.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);
}

// Edit distance where swapping two neighbouring letters counts as one; stops above `max`
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      row[j] = d;
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length];
}

// A dictionary { id: 'word word' } that finds words even when misspelled.
// `prefix` also accepts the start of a word (while the user is still typing).
export function makeLookup(dictionary) {
  const exact = new Map();
  for (const [id, words] of Object.entries(dictionary)) {
    for (const w of words.split(/\s+/)) {
      const f = fold(w);
      if (f && !exact.has(f)) exact.set(f, id);
    }
  }
  const entries = [...exact];
  const cache = new Map();

  return function lookup(word, { prefix = false, fuzzy = true } = {}) {
    if (exact.has(word)) return exact.get(word);
    const key = `${word}|${prefix}|${fuzzy}`;
    if (cache.has(key)) return cache.get(key);
    let hit = null;
    if (prefix && word.length >= 3) hit = entries.find(([w]) => w.startsWith(word))?.[1] ?? null;
    if (!hit && fuzzy && word.length >= 5 && !/\d/.test(word)) {
      let best = word.length >= 8 ? 2 : 1;
      for (const [w, id] of entries) {
        if (w.length < 4) continue;
        const d = distance(word, w, best);
        if (d <= best && (!hit || d < best)) { hit = id; best = d; if (d === 1) break; }
      }
    }
    cache.set(key, hit);
    return hit;
  };
}
