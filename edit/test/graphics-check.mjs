#!/usr/bin/env node
// Quick graphics layer control (no GPU/LLM needed): reading Vietnamese numbers, the law of "not to make up numbers", time series,
// array of faces, and validateEdl captures overlapping graphics · too short · two large graphics at once.
//   node edit/test/graphics-check.mjs
import { extractNumbers, fmtVi } from '../numbers.mjs';
import { checkGraphics, spokenNumbers, compileGraphics, layoutGraphics, graphicsErrors, fillUnits, figureList, checkFigures, dropLowFigures } from '../graphics.mjs';
import { quantityText } from '../numbers.mjs';
import { soundOf, cutAfter } from '../sound.mjs';
import { dropEdgeProblem, repairCuts } from '../planner.mjs';

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fail++; };
const nums = (s) => extractNumbers(s.split(' ')).map((x) => x.value);

ok(nums('Fifty thousand a day').includes(50000), 'read "50 thousand" is 50,000');
ok(nums('A month. One and a half million').includes(1500000), 'read one and a half million is 1,500,000');
ok(nums('it\'s worth twelve million nine hundred ninety thousand').includes(12990000), 'read the numbers in letters = 12990000');
ok(nums('hunting sale cost about nine and a half').includes(9.5), 'reading 9 and a half is 9.5');
ok(nums('it\'s about nine and a half').includes(9.5) && !nums('it\'s about nine and a half').includes(107.5), '9 1/2 98: 9.5 and 98 are two numbers, not 107.5');
ok(nums('that\'s another 300,000').includes(300000) && nums('6% interest').includes(6) && nums('16GB').includes(16), 'the digits have a thousand/percent group attached');
ok(nums('card 40 60 ti').includes(4060), '"40 60" is added to 4060');
ok(!nums('two years ago').includes(7), '"two years" doesn\'t make seven');
ok(fmtVi(12990000) === '12.990.000' && fmtVi(9.5) === '9,5', 'vietnamese number format');

// false words: 0..n words, 0.4 seconds each
const text = 'the RTX 5060 is now about nine and a half. The RTX 50-70 is 22 million, and it could be 30 million soon, man';
const words = text.split(' ').map((w, i) => ({ i, w, s: i * 0.4, e: i * 0.4 + 0.3 }));
const spoken = spokenNumbers(words, ['RTX 5060', 'RTX 5070']);
const all = () => true;
const bar = { type: 'bar_chart', at: 0, until: 17, title: 'Giá', unit: 'million', items: [{ label: 'RTX 5060', value: 9.5, word: 6 }, { label: 'RTX 5070', value: 22, word: 12 }] };
let r = checkGraphics({ graphics: [bar] }, words, all, spoken);
ok(!r.errors.length && r.clean.length === 1, 'bar_chart correct number of speakers → valid');
r = checkGraphics({ graphics: [{ ...bar, items: [{ label: 'RTX 5060', value: 10, word: 6 }, { label: 'RTX 5070', value: 22, word: 12 }] }] }, words, all, spoken);
ok(r.errors.some((e) => e.includes('not in the words')), 'number of false (10) caught');
r = checkGraphics({ graphics: [{ ...bar, estimate: true, items: [{ label: 'RTX 5060', value: 10, word: 6 }, { label: 'RTX 5070', value: 22, word: 12 }] }] }, words, all, spoken);
ok(!r.errors.length, 'the derived number has estimate: true → can, write "preliminary"');
r = checkGraphics({ graphics: [{ type: 'spec_table', at: 0, until: 10, rows: [{ label: 'Giá', value: '12 million', word: 2 }] }] }, words, all, spoken);
ok(r.errors.length > 0, 'the number in the box is a bust');
r = checkGraphics({ graphics: [bar, { type: 'title_card', at: 10, until: 20, title: 'The price is coming' }] }, words, all, spoken);
ok(r.errors.some((e) => e.includes('husband time')) && r.clean.length === 1, 'Two great painters married to each other are arrested');
r = checkGraphics({ graphics: [{ ...bar, items: [{ label: 'RTX 5060', value: 9.5, word: 30 }, { label: 'RTX 5070', value: 22, word: 12 }] }] }, words, all, spoken);
ok(r.errors.length > 0, 'the outline of the at..until caught');

// compile + layout: face at 30-48% of frame, graphics should be outside
const keep = [{ start: 0, end: 10 }];
const style = { graphics: { zoom: 1.06, sfxBig: 'whoosh', sfxSmall: 'pop', sfxStamp: 'stamp', sfxTick: 'tick', sfxGainDb: -11 } };
const cg = compileGraphics({ plan: checkGraphics({ graphics: [bar, { type: 'counter', at: 20, until: 20, value: 30, suffix: 'million' }] }, words, all, spoken).clean, words, keep, style });
ok(cg.graphics.length === 2 && cg.zooms.length === 1 && cg.sfx.length === 2, 'compile: two graphics, one zoom, two sfx');
ok(cg.graphics.every((g) => g.end - g.start >= 1.5 - 1e-6), 'each graph ≥ 1.5 s');
const face = [360, 560, 720, 920];
const faces = { step: 0.25, boxes: Array.from({ length: 41 }, (_, k) => [k * 0.25, face]) };
const warn = layoutGraphics(cg.graphics, keep, faces, 1360);
const edl = { keep, graphics: cg.graphics };
ok(!warn.length && !graphicsErrors(edl).length, 'the face mask is not leaking, validateEdl is not faulty');
ok(cg.graphics.every((g) => g.box.y + g.box.h <= g.face[1] || g.box.y >= g.face[3]), 'outer band of the face (after image if any)');
ok(cg.graphics.some((g) => g.squeeze) && cg.graphics.every((g) => g.box.scale >= 0.8), 'near-face: imaging for graphs ≥ 0.8 x');
const bad = { keep, graphics: [{ ...cg.graphics[0], box: { x: 120, y: 600, w: 840, h: 300, scale: 1 }, face: [360, 500, 720, 900] }] };
ok(graphicsErrors(bad).some((e) => e.msg.includes('put your face down')), 'validateEdl is capturing the override graphics');

// units: table cell "thirty hundred" without "million" → taken from the previous sentence is reading price in million
const t2 = 'I\'m 22-23 million bro. Grass code is 30 codes, good code is 35, 37, 38 and Nvidia cut to 80 GPUs';
const w2 = t2.split(' ').map((w, i) => ({ i, w, s: i * 0.4, e: i * 0.4 + 0.3, p: 0.98 }));
const iw = (x) => w2.findIndex((w) => w.w === x);
const tbl = { type: 'spec_table', at: iw('the code'), until: iw('38'), estimate: false, data: { title: 'Giá', rows: [{ label: 'The grass code', value: 'close to 30', word: iw('30') }, { label: 'Good code', value: '35, 37, 38', word: iw('35,') }] } };
const ctr = { type: 'counter', at: iw('80'), until: iw('GPU'), estimate: false, data: { value: 80, prefix: '', suffix: 'GPU', label: 'Nvidia cut it off' } };
const units = fillUnits([tbl, ctr], w2);
ok(tbl.data.unit === 'million' && units.length === 1 && units[0].inferred, 'the price table missing units → fill in "million" minus "22-23 million"');
ok(quantityText('RTX 5070 Ti').quantity === false && quantityText('close to 30').quantity && quantityText('16GB').unit === 'GB', 'receiving cell is quantity/name of machine');
// confidence of the numbers: listen separately to "80%" which graphics write "80 GPUs" → uncertain, omit counter
const figs = figureList([tbl, ctr], w2);
const sp = (f) => `${f.span[0].toFixed(2)}-${f.span[1].toFixed(2)}`;
const heard = {};
for (const f of figs) heard[sp(f)] = [{ text: f.value === 80 ? 'Nvidia cut it to 80%' : 'close to 30 codes. Good, that\'s 35, 37, 38', words: (f.value === 80 ? 'Nvidia cut it to 80%' : 'close to 30 codes. Good, that\'s 35, 37, 38').split(' ').map((w) => ({ w })) }];
let low = checkFigures(figs, w2, heard);
ok(low.length === 1 && low[0].value === 80 && /80%/.test(low[0].why), 'the number "80 GPU" is read as "80% marked uncertain"');
let dl = dropLowFigures([tbl, ctr], low);
ok(dl.plan.length === 1 && dl.plan[0].type === 'spec_table', 'uncertain number: drop the counter, hold the board');
w2[iw('30')].p = 0.42;
low = checkFigures(figureList([tbl], w2), w2, {});
ok(low.length === 1 && low[0].value === 30 && /xác suất/.test(low[0].why), 'low whisper probability → uncertain');
dl = dropLowFigures([tbl], low);
ok(dl.plan[0].data.rows.length === 1 && dl.plan[0].data.rows[0].label === 'Good code', 'table: omit the correct line with uncertain number');

// voice cut: speaking in one continuous → not leaving; there is a gap → can leave
const envDb = Array.from({ length: 400 }, (_, k) => (k >= 150 && k < 170 ? -40 : 0)); // - Silence for 1.50 to 1.70
const snd = soundOf({ quiet: [[1.5, 1.7]], env: { hop: 0.01, floor: -40, speech: 0, threshold: -30, db: envDb } });
const wv = ['five', 'no, not at all', 'seven', 'thirty', 'ti', 'there you go'].map((w, i) => ({ i, w, s: 0.5 + i * 0.25, e: 0.5 + i * 0.25 + 0.24 }));
ok(!!dropEdgeProblem(snd, wv, 0, 1, () => false), '"None five" goes straight to "seven" → "No"');
const wq = [{ i: 0, w: 'G', s: 1.0, e: 1.45 }, { i: 1, w: 'GPU', s: 1.72, e: 2.1 }, { i: 2, w: 'of', s: 2.1, e: 2.3 }];
ok(!dropEdgeProblem(snd, wq, 0, 0, () => false), 'leave the "G" with a space before the next word →');
const cs = cutAfter(snd, { s: 1.0, e: 1.45 }, 1.72, 2.1);
ok(cs > 1.5 && cs <= 1.7, `the incision falls into a silent space${cs.toFixed(2)} s)`);
const flat = soundOf({ quiet: [], env: { hop: 0.01, floor: -40, speech: 0, threshold: -30, db: Array.from({ length: 400 }, (_, k) => (k === 260 ? -20 : 0)) } });
const ca = cutAfter(flat, { s: 2.2, e: 2.5 }, 2.5, 3.0);
ok(Math.abs(ca - 2.6) < 0.02, `no silence: cut in the lowest place after the letter (${ca.toFixed(2)} s), not at the whisper edge`);
// correction of the text: text at the intersection of the "repeat" interval is short → keeps the entire interval; at the end of the paragraph is left long → edges are lowered
const edlR = { keep: [{ start: 0, end: 2 }, { start: 3, end: 5 }, { start: 60, end: 62 }], removed: [{ start: 2, end: 3, reason: 'retake' }, { start: 5, end: 60, reason: 'trim' }] };
const rep = repairCuts(edlR, { lost: [], chopped: [{ word: 'GPU', at: 1.8, join: 2 }, { word: 'five', at: 4.1, join: 4 }] }, { quiet: [] });
ok(rep.length === 2 && rep[0].start === 2 && rep[0].end === 3 && rep[1].start < 60 && rep[1].end === 60, 'correction of spelling: keep the gap between repeats · lower the edges of long paragraphs');

console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
