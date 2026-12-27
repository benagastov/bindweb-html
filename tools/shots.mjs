// Pictures of the examples for the gallery: docs/shots/*.png.
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '../src/cli/serve.js';
import { launch } from '../tests/browser.mjs';
import { ROOT } from './toolchain-node.mjs';

/** What to do before the picture is taken, so that there is something to see. */
const prepare = {
  counter: async (p) => { for (let i = 0; i < 12; i++) await p.click('button:last-of-type'); },
  tictactoe: async (p) => { for (const i of [4, 0, 2, 6, 3]) await p.locator('.board button').nth(i).click(); },
  timer: async (p) => { await p.click('button:has-text("Black tea")'); },
  cards: async (p) => { await p.click('.card'); },
  snake: async (p) => { for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowUp', 'ArrowRight']) { await p.keyboard.press(k); await p.waitForTimeout(300); } },
  life: async (p) => { await p.click('button:has-text("Start")'); await p.waitForTimeout(1500); },
  mandelbrot: async (p) => { await p.locator('canvas').click({ position: { x: 300, y: 100 } }); },
  sorting: async (p) => { await p.click('button'); await p.waitForTimeout(1300); },
  camera: async (p) => { await p.click('button'); await p.waitForTimeout(500); },
  buttons: async (p) => { await p.click('.js'); for (let i = 0; i < 3; i++) await p.click('.nim'); },
  mouse: async (p) => { await p.locator('canvas').hover({ position: { x: 380, y: 220 } }); await p.mouse.down(); },
  confetti: async (p) => { await p.click('button'); await p.waitForTimeout(450); },
  guess: async (p) => { for (const n of ['50', '75', '62']) { await p.locator('bindweb-terminal input').fill(n); await p.keyboard.press('Enter'); await p.waitForTimeout(60); } },
  async drawing(p) {
    const b = await p.locator('#paper').boundingBox(), line = async (pts) => { await p.mouse.move(b.x + pts[0][0], b.y + pts[0][1]); await p.mouse.down(); for (const [x, y] of pts.slice(1)) await p.mouse.move(b.x + x, b.y + y, { steps: 6 }); await p.mouse.up(); };
    const colour = (c, w) => p.evaluate(([v, n]) => { document.querySelector('#colour').value = v; document.querySelector('#width').value = n; }, [c, w]);
    const wave = (y, h) => Array.from({ length: 40 }, (_, i) => [30 + i * 13, y + Math.sin(i / 3) * h]);
    await colour('#1d5fa8', 14); await line(wave(230, 14)); await colour('#4b93d8', 9); await line(wave(262, 10));
    await colour('#e0a100', 26); await line(Array.from({ length: 30 }, (_, i) => [440 + Math.cos(i / 4.6) * 26, 80 + Math.sin(i / 4.6) * 26]));
    await colour('#7a3b12', 9); await line([[150, 200], [190, 218], [270, 218], [310, 198], [150, 200]]); await line([[230, 200], [230, 70]]); await colour('#c2362b', 6); await line([[236, 76], [300, 170], [236, 182], [236, 76]]);
  },
};
export async function shots() {
  const dir = join(ROOT, 'docs/shots');
  mkdirSync(dir, { recursive: true });
  const server = await serve(ROOT), browser = await launch();
  const context = await browser.newContext({ viewport: { width: 640, height: 560 }, permissions: ['camera'] });
  for (const f of readdirSync(join(ROOT, 'examples')).filter((n) => n.endsWith('.html'))) {
    const page = await context.newPage(), id = f.slice(0, -5);
    await page.goto(`${server.url}/examples/${f}`);
    await page.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 40000 });
    await prepare[id]?.(page);
    await page.waitForTimeout(id === 'weather' ? 2500 : 250);
    await page.screenshot({ path: join(dir, `${id}.png`) });
    await page.close();
  }
  await browser.close(); server.close();
}
