// Capture the real UI screenshot for docs/ (server must be running at 127.0.0.1:4400). node scripts/docs-shots.mjs
// Only on the page (fill in, select template), DO NOT click "Create video".
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findChrome } from '../engine/fontcheck.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const IMG = path.join(ROOT, 'docs', 'img');
const URL = process.env.DOCS_URL || 'http://127.0.0.1:4400/'; // take docs: run the server with REELFACTORY_NO_REF=1 to not reveal its own reference video

const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.goto(URL, { waitUntil: 'load' });
await page.waitForSelector('.tpl[data-id="009"] img');
// wait for the image in the home screen to load (maximum 8 seconds; lazy off-screen images do not wait)
await page.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 8000)), Promise.all([...document.querySelectorAll('.tpl img')].filter((i) => i.getBoundingClientRect().top < innerHeight).map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; }))))]));

// 1. Pattern grid, select pattern 009 (the right box follows when scrolling)
await page.click('.tpl[data-id="009"]');
await page.evaluate(() => window.scrollTo(0, document.querySelector('#h-pick').getBoundingClientRect().top + scrollY - 16));
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: path.join(IMG, 'ui-style-grid.png') });

// 2. form: content + time
await page.type('#content', '3 million a month in index funds, assuming 10% annual return, what is it after 20 years?');
await page.select('#mode', 'manual');
await page.evaluate(() => {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(7, 0, 0, 0);
  const p = (n) => String(n).padStart(2, '0');
  const el = document.querySelector('#runAt');
  el.value = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T07:00`;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('#mode').dispatchEvent(new Event('change', { bubbles: true }));
});
// self-tipping time: "1:30" → 90 seconds, now long video warning
await page.click('#duration', { clickCount: 3 });
await page.type('#duration', '1:30');
const form = await page.$('.compose .sticky');
await form.screenshot({ path: path.join(IMG, 'ui-schedule-form.png') });

// 2b. Rewrite the script (real AI call, 20-90 seconds): run only when DOCS_REWRITE=1
if (process.env.DOCS_REWRITE === '1') {
  await page.evaluate(() => { document.querySelector('#runAt').value = ''; document.querySelector('#runAt').dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('.pre[data-dur="15"]');
  await page.click('#rewrite');
  await page.waitForFunction(() => { const b = document.querySelector('#rwBox'); return !b.hidden && !b.classList.contains('load'); }, { timeout: 110000 });
  await form.screenshot({ path: path.join(IMG, 'ui-rewrite.png') });
}

// List of jobs
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForSelector('.job');
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: path.join(IMG, 'ui-job-list.png') });

// The phone
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
await page.goto(URL, { waitUntil: 'load' });
await page.waitForSelector('.tpl img');
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: path.join(IMG, 'ui-phone.png') });

// 5. SVG → PNG graph (shows markdown without showing SVG)
await page.setViewport({ width: 1200, height: 520, deviceScaleFactor: 1 });
await page.goto('file:///' + path.join(IMG, 'flow.svg').replace(/\\/g, '/'));
await page.screenshot({ path: path.join(IMG, 'flow.png') });

await browser.close();
console.log('xong: docs/img/ui-style-grid.png, ui-schedule-form.png, ui-job-list.png, ui-phone.png, luong.png');
