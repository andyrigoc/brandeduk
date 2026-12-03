'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(__dirname, '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2'
};

function serveRepository(req, res) {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
}

// Reads the wordmark snow canvas against the wordmark's own ink, in canvas pixels.
function sampleLogoSnow() {
  const word = document.querySelector('.searchbar-header__brand-text');
  const pile = document.querySelector('.buk-snow-letterpile');
  if (!word || !pile || !pile.width || !word.naturalWidth) return null;
  const pr = pile.getBoundingClientRect();
  const wr = word.getBoundingClientRect();
  const sx = pile.width / pr.width;
  const sy = pile.height / pr.height;
  const W = pile.width;
  const H = pile.height;
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const mctx = mask.getContext('2d');
  mctx.drawImage(word, (wr.left - pr.left) * sx, (wr.top - pr.top) * sy, wr.width * sx, wr.height * sy);
  const ink = mctx.getImageData(0, 0, W, H).data;
  const snow = pile.getContext('2d').getImageData(0, 0, W, H).data;
  const inkAt = (x, y) => ink[(y * W + x) * 4 + 3];
  // Only light pixels count as snow; a soft grey shadow under it does not.
  const snowAt = (x, y) => {
    const i = (y * W + x) * 4;
    return snow[i] >= 170 && snow[i + 1] >= 170 && snow[i + 2] >= 170 ? snow[i + 3] : 0;
  };
  const covers = pr.left <= wr.left + 0.5 && pr.top <= wr.top + 0.5 &&
    pr.right >= wr.right - 0.5 && pr.bottom >= wr.bottom - 0.5;

  let amount = 0;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) amount += snowAt(x, y) / 255;

  const surface = new Int32Array(W).fill(-1);
  for (let x = 0; x < W; x += 1) {
    for (let y = 0; y < H; y += 1) if (inkAt(x, y) > 48) { surface[x] = y; break; }
  }
  let columns = 0, broken = 0, topHit = 0, flat = 0, flatCapped = 0;
  const brokenAt = [];
  for (let x = 0; x < W; x += 1) {
    const s = surface[x];
    if (s < 0) continue;
    let stroke = 0;
    while (s + stroke < H && inkAt(x, s + stroke) > 48) stroke += 1;
    if (stroke < 3) continue;
    columns += 1;
    let inside = 0;
    for (let y = s; y < s + stroke; y += 1) if (snowAt(x, y) > 24) inside += 1;
    if (inside > Math.ceil(stroke * 0.5)) { broken += 1; if (brokenAt.length < 5) brokenAt.push({x, stroke, inside}); }
    if (snowAt(x, s) > 24) topHit += 1;
    const isFlat = x >= 2 && x < W - 2 && surface[x - 2] >= 0 && surface[x + 2] >= 0 &&
      Math.abs(surface[x - 2] - s) <= 1 && Math.abs(surface[x + 2] - s) <= 1;
    if (!isFlat) continue;
    flat += 1;
    let above = false;
    for (let y = Math.max(0, s - 8); y < s; y += 1) if (snowAt(x, y) > 24) above = true;
    if (above) flatCapped += 1;
  }
  return {
    covers, canvas: [pr.left, pr.top, pr.width, pr.height].map(Math.round), word: [wr.left, wr.top, wr.width, wr.height].map(Math.round),
    amount, columns, broken, brokenAt, topCover: topHit / Math.max(1, columns), flatCover: flatCapped / Math.max(1, flat)
  };
}

async function main() {
  const {chromium} = require(path.join(process.env.TEMP || process.env.TMPDIR, 'bk-pw', 'node_modules', 'playwright'));
  const server = http.createServer(serveRepository);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width: 1600, height: 900}, deviceScaleFactor: 1.25});
    await page.route('**/*', route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    await page.addInitScript(() => {
      let seed = 20261205;
      Math.random = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    });
    await page.clock.install({time: new Date('2026-12-05T10:00:00Z')});
    await page.goto(origin + '/home-pc.html', {waitUntil: 'load'});

    const samples = {};
    let elapsed = 0;
    for (const at of [10, 20, 40, 80]) {
      await page.clock.runFor((at - elapsed) * 1000);
      elapsed = at;
      samples[at] = await page.evaluate(sampleLogoSnow);
      assert.ok(samples[at], 'wordmark snow canvas exists at ' + at + 's');
    }
    const summary = Object.fromEntries(Object.entries(samples).map(([at, s]) => [at + 's', {
      amount: Math.round(s.amount), broken: s.broken, topCover: +s.topCover.toFixed(2), flatCover: +s.flatCover.toFixed(2)
    }]));
    console.log(JSON.stringify(summary));

    assert.ok(samples[80].covers, 'snow canvas lines up with the wordmark under the header zoom: canvas ' +
      JSON.stringify(samples[80].canvas) + ', word ' + JSON.stringify(samples[80].word));
    assert.ok(samples[80].amount > 0, 'snow settles on the wordmark');
    assert.ok(samples[10].amount < samples[20].amount && samples[20].amount < samples[40].amount &&
      samples[40].amount < samples[80].amount, 'wordmark snow keeps building up between 10s, 20s, 40s and 80s');
    assert.ok(samples[10].amount <= samples[80].amount * 0.3, 'after 10s the wordmark only has a light dusting');
    for (const at of [10, 20, 40, 80]) {
      assert.equal(samples[at].broken, 0, 'snow never covers more than half a stroke at ' + at + 's: ' +
        JSON.stringify(samples[at].brokenAt));
    }
    assert.ok(samples[20].topCover > 0.05 && samples[20].topCover < 0.85,
      'mid build-up is a speckled powder on the letter tops, not a solid band');
    assert.ok(samples[80].flatCover >= 0.6, 'settled snow rests on top of the flat letter tops');
    console.log('home snow wordmark browser test passed');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
