const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { deflateSync } = require('node:zlib');
const { JSDOM } = require('jsdom');

const repo = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(repo, 'telegram-products.html'), 'utf8');
const script = fs.readFileSync(path.join(repo, 'telegram-products.js'), 'utf8');

function token(value, compressed = false) {
  const json = Buffer.from(JSON.stringify(value));
  return (compressed ? deflateSync(json) : json).toString('base64url');
}

function createPage(products, { compressed = false, fetchProduct } = {}) {
  const params = new URLSearchParams({ p: token(products, compressed) });
  if (compressed) params.set('z', '1');
  const dom = new JSDOM(html, {
    url: `http://127.0.0.1:5510/telegram-products.html?${params}`,
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const appCalls = [];
  window.TextDecoder = TextDecoder;
  window.DecompressionStream = DecompressionStream;
  window.Blob = Blob;
  window.Response = Response;
  window.Telegram = {
    WebApp: {
      initData: 'signed-test',
      themeParams: { bg_color: '#ffffff' },
      ready: () => appCalls.push('ready'),
      expand: () => appCalls.push('expand'),
      onEvent: () => {},
      openLink: url => appCalls.push(url),
      close: () => appCalls.push('close'),
      BackButton: {
        show: () => appCalls.push('back-show'),
        onClick: callback => { window.__backClick = callback; }
      }
    }
  };
  window.fetch = fetchProduct || (async () => ({ ok: false }));
  window.eval(script);
  return { dom, window, appCalls };
}

async function waitFor(window, selector) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const element = window.document.querySelector(selector);
    if (element) return element;
    await new Promise(resolve => window.setTimeout(resolve, 5));
  }
  assert.fail(`Timed out waiting for ${selector}`);
}

test('renders saved prices and opens the exact SKU while using a catalogue packshot', async t => {
  const product = {
    code: 'YP023',
    name: 'Retro trucker cap (6606)',
    details: ['£12.56 per garment ex VAT', 'Decoration and delivery separate.']
  };
  const e = createPage([product], {
    fetchProduct: async url => {
      assert.equal(url, '/__api/api/products/YP023');
      return {
        ok: true,
        json: async () => ({
          code: 'YP023',
          colors: [
            { name: 'model', main: 'https://cdn.pimber.ly/model.jpg' },
            { name: 'Black/Black', thumb: 'https://cdn.pimber.ly/black-cap.jpg' }
          ]
        })
      };
    }
  });
  t.after(() => e.dom.window.close());

  await waitFor(e.window, '.product-card');
  const card = e.window.document.querySelector('.product-card');
  assert.match(card.textContent, /£12\.56 per garment ex VAT/);
  assert.equal(card.querySelector('.product-image').src, 'https://cdn.pimber.ly/black-cap.jpg');
  assert.equal(card.querySelector('.product-image-wrap').classList.contains('has-image'), true);
  const view = card.querySelector('.view-link');
  assert.equal(view.href, 'https://www.brandeduk.com/mobile/customize-mobile?code=YP023');
  view.click();
  assert.ok(e.appCalls.includes(view.href));
  assert.ok(e.appCalls.includes('ready'));
  assert.ok(e.appCalls.includes('expand'));
  assert.equal(e.window.document.querySelector('#product-count').textContent, '1 item');
});

test('opens compressed quote snapshots and retains every saved detail', async t => {
  const product = {
    code: 'CAP001',
    name: 'Embroidered cap',
    details: ['Quantity: 100 | embroidery', 'Good: £4.20 each ex VAT', 'UK delivery: £7.95 inc VAT']
  };
  const e = createPage([product], { compressed: true });
  t.after(() => e.dom.window.close());

  const card = await waitFor(e.window, '.product-card');
  assert.match(card.textContent, /Good: £4\.20 each ex VAT/);
  assert.match(card.textContent, /UK delivery: £7\.95 inc VAT/);
});

test('rejects unsafe catalogue image hosts without hiding the saved product details', async t => {
  const product = { code: 'CAP002', name: 'Cap', details: ['£5.00 each ex VAT'] };
  const e = createPage([product], {
    fetchProduct: async () => ({
      ok: true,
      json: async () => ({
        code: 'CAP002',
        colors: [{ name: 'Black', main: 'https://attacker.example/image.jpg' }]
      })
    })
  });
  t.after(() => e.dom.window.close());

  const card = await waitFor(e.window, '.product-card');
  assert.match(card.textContent, /£5\.00 each ex VAT/);
  assert.equal(card.querySelector('.product-image').classList.contains('is-hidden'), true);
});

test('bounds decompression of malformed product-list URLs', async t => {
  const e = createPage(['x'.repeat(70000)], { compressed: true });
  t.after(() => e.dom.window.close());

  const error = await waitFor(e.window, '.error-state');
  assert.match(error.textContent, /too large/);
});
