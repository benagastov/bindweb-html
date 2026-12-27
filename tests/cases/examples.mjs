// Every page in examples/: opens without errors and does its job.
import { readdirSync } from 'node:fs';
import { ENGINE, permissions } from '../browser.mjs';

export const setup = { own: true, context: { ...permissions(['camera']), viewport: { width: 700, height: 900 } } };
const root = new URL('../../examples/', import.meta.url);
const text = (p, sel) => p.locator(sel).first().innerText();
const settle = (p, ms = 60) => p.waitForTimeout(ms);
const pixels = (p, sel) => p.evaluate((s) => { const c = document.querySelector(s), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }, sel);

/** What to do on each page. Pages without an entry only have to open. */
const visits = {
  async counter(p, t) { for (let i = 0; i < 10; i++) await p.click('button:has-text("+")'); await settle(p); t.equal([await text(p, 'h1'), await text(p, 'p')], ['10', 'That is a lot of clicks.']); },
  async todo(p, t) {
    await p.fill('form input', 'Third'); await p.click('form button'); await p.click('nav button:has-text("open")'); await settle(p);
    t.equal([(await p.locator('li').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()), await text(p, 'main > p')], [['Make a page with it ×', 'Third ×'], '2 left of 3']);
  },
  async temperature(p, t) { await p.locator('input').nth(1).fill('212'); await settle(p); t.equal([await p.locator('input').nth(0).inputValue(), await p.locator('input').nth(2).inputValue(), await text(p, 'p')], ['100', '373.2', 'Nobody can stay here.']); },
  async clock(p, t) { t.ok(/^\w+day, \d+ \w+ \d{4}, \d\d:\d\d:\d\d$/.test((await text(p, 'p')).replace(/\s+/g, ' ')), await text(p, 'p')); t.equal(await p.locator('svg line').count(), 15, 'lines'); },
  async tictactoe(p, t) { for (const i of [0, 3, 1, 4, 2]) await p.locator('.board button').nth(i).click(); await settle(p); t.equal([await text(p, 'h1'), await p.locator('.board button:disabled').count()], ['X wins!', 9]); },
  async calculator(p, t) { for (const [sum, want] of [['2 * (3 + 4) ^ 2', '= 98'], ['10 / 4', '= 2.5'], ['-2 + 5', '= 3'], ['2 *', 'a number is missing'], ['(1', 'a ) is missing']]) { await p.fill('input', sum); await settle(p, 30); t.equal(await text(p, 'output'), want, sum); } },
  async words(p, t) { await p.fill('textarea', 'one two two, TWO!'); await settle(p); t.equal([await text(p, 'p'), (await text(p, 'tr')).split(/\s+/)[0]], ['4 words, 17 letters and signs, about 1 min to read', 'two']); },
  async snake(p, t) { await p.keyboard.press('ArrowUp'); await settle(p, 400); t.equal(await text(p, '#hint'), 'Eat the red apples.'); await settle(p, 1500); t.ok(/Ouch/.test(await text(p, '#hint')), 'the wall'); },
  async drawing(p, t) {
    const box = await p.locator('#paper').boundingBox(), before = await pixels(p, '#paper');
    await p.mouse.move(box.x + 50, box.y + 50); await p.mouse.down(); await p.mouse.move(box.x + 150, box.y + 90, { steps: 5 }); await p.mouse.up();
    const drawn = await pixels(p, '#paper');
    t.ok(before === 0 && drawn > 500, `points: ${before}, ${drawn}`);
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
    t.equal(file.suggestedFilename(), 'drawing.png', 'file');
    await p.click('#undo'); t.equal(await pixels(p, '#paper'), 0, 'undo');
  },
  async weather(p, t) { await p.selectOption('select', 'Berlin'); await settle(p, 200); t.equal([(await p.locator('tr').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())], [['Sun 27 Dec -1° to 8°', 'Mon 28 Dec 2° to 11°']]); },
  async chart(p, t) { await p.click('button:has-text("Add a row")'); await settle(p); t.equal([await p.locator('rect').count(), await p.locator('rect').last().getAttribute('width'), await p.locator('svg').getAttribute('viewBox')], [6, '240', '0 0 400 208']); },
  async table(p, t) {
    await p.click('th button:has-text("People")'); await p.fill('input', 'japan'); await settle(p);
    t.equal((await p.locator('td:first-child').allInnerTexts()), ['Kyoto', 'Tokyo'], 'rows');
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('button:has-text("Open")')]);
    await chooser.setFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('A,B\n"x, japan",2\njapan,1\n') });
    await settle(p, 150);
    t.equal([await p.locator('td').allInnerTexts(), await text(p, 'main > p >> nth=1')], [['x, japan', '2', 'japan', '1'], '2 of 2 rows'], 'file');
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("Save")')]);
    const { readFileSync } = await import('node:fs');
    t.equal(readFileSync(await file.path(), 'utf8'), 'A,B\n"x, japan",2\njapan,1', 'saved');
  },
  async mandelbrot(p, t) { await p.locator('canvas').click({ position: { x: 100, y: 200 } }); await settle(p, 300); t.ok(/^3 times larger, \d+ ms$/.test(await text(p, '#info')), await text(p, '#info')); },
  async life(p, t) { await p.click('button:has-text("Clear")'); await settle(p); t.equal(await pixels(p, 'canvas'), 0, 'clear'); await p.locator('canvas').click({ position: { x: 105, y: 105 } }); await settle(p); t.equal(await pixels(p, 'canvas'), 81, 'one cell'); await p.click('button:has-text("One step")'); await settle(p); t.equal(await pixels(p, 'canvas'), 0, 'it dies'); },
  async timer(p, t) { await p.click('button:has-text("Black tea")'); await settle(p, 1200); t.ok(/^3:5[89]$/.test(await text(p, 'h1')), await text(p, 'h1')); t.ok(/^3:5/.test(await p.title()), 'title'); },
  async cards(p, t) { for (let i = 0; i < 8; i++) { await p.click('.card'); await p.click('button:has-text("I knew it")'); } await settle(p); t.equal(await text(p, 'p'), '8 answers for 8 cards.'); },
  async expenses(p, t) { await p.selectOption('select', 'Alan'); await p.locator('form input').nth(1).fill('30.00'); await p.click('form button'); await settle(p); t.equal([await text(p, 'tr:last-child th:nth-child(2)'), (await p.locator('h2 ~ p').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)], ['115.50', ['Alan gives Ada 8.50', 'Grace gives Ada 7.00']]); },
  async sorting(p, t) { await p.click('button:has-text("Quicksort")'); await p.waitForFunction(() => !document.querySelector('button').disabled, null, { timeout: 20000 }); const all = await p.evaluate(() => [...document.querySelectorAll('.bars i')].map((i) => parseInt(i.style.height, 10))); t.equal(all, Array.from({ length: 60 }, (_, i) => 3 * (i + 1)), 'heights'); },
  async guess(p, t) {
    let low = 1, high = 100, said = '';
    for (let i = 0; i < 8 && !/Yes!/.test(said); i++) { const mid = (low + high) >> 1; await p.locator('bindweb-terminal input').fill(String(mid)); await p.keyboard.press('Enter'); await settle(p, 40); said = await p.evaluate(() => document.querySelector('bindweb-terminal').shadowRoot.textContent); if (/Higher!\s*(Your guess: )?$/.test(said)) low = mid + 1; else high = mid - 1; }
    t.ok(/Yes! You needed \d guess/.test(said), said.slice(-80));
  },
  async confetti(p, t) { await p.click('#go'); await settle(p); t.equal(await p.evaluate(() => globalThis.thrown), [{ particleCount: 150, spread: 80, origin: { y: 0.7 } }]); },
  async buttons(p, t) {
    await p.click('.js'); await settle(p); t.ok(/^JavaScript chose rgb\(/.test(await text(p, '#status')), await text(p, '#status'));
    await p.click('.nim'); await p.click('.nim'); await settle(p); t.equal(await text(p, '#status'), 'Hello Ada! Nim counted 2 clicks.');
  },
  async rotate(p, t) { const shot = () => p.evaluate(() => document.querySelector('canvas').toDataURL()); const a = await shot(); await settle(p, 200); t.ok(a !== await shot(), 'it turns'); },
  async mouse(p, t) {
    const dot = () => p.evaluate(() => [...document.querySelector('canvas').getContext('2d').getImageData(110, 110, 1, 1).data].slice(0, 3));
    const b = await p.locator('canvas').boundingBox(), k = b.width / 600;
    await p.mouse.move(b.x + 100 * k, b.y + 100 * k); await settle(p); t.equal(await dot(), [80, 255, 120], 'green');
    await p.mouse.down(); await settle(p); t.equal(await dot(), [255, 80, 80], 'red');
    await p.mouse.up(); await settle(p); t.equal(await dot(), [80, 255, 120], 'green again');
  },
  async camera(p, t) { if (ENGINE !== 'chromium') return; await p.click('button'); await settle(p, 700); t.ok(await pixels(p, 'canvas') > 100000, 'picture'); },
};

export default readdirSync(root).filter((f) => f.endsWith('.html') && f !== 'hash.html').map((f) => ({
  name: f.replace('.html', ''),
  check: async (t) => {
    const p = await t.context.newPage(), log = [];
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) log.push(m.text().slice(0, 400)); });
    p.on('pageerror', (e) => log.push(e.message));
    await p.route('https://api.open-meteo.com/**', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { daily: { time: ['2026-12-27', '2026-12-28'], temperature_2m_max: [8.4, 11], temperature_2m_min: [-1.2, 2] } } }));
    await p.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/javascript', body: 'const throwIt = (o) => { (globalThis.thrown ??= []).push(o); }; export const create = () => throwIt; export default throwIt;' }));
    await p.goto(`${t.url}/examples/${f}`);
    await p.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 40000 });
    t.equal(await p.evaluate(() => document.documentElement.dataset.bindweb), 'ready', 'state');
    await visits[f.replace('.html', '')]?.(p, t);
    t.equal(log, [], 'errors');
    await p.close();
  },
}));
