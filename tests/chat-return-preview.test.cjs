const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'chat-return-preview.js'), 'utf8');

function run(url, body = '', configure = () => {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${body}</body></html>`, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  configure(dom.window);
  dom.window.eval(script);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  return dom;
}

test('local product preview offers a return link to the integrated chat', async t => {
  const dom = run('http://127.0.0.1:5510/brandeduk.com/product-pc.html?code=BC015');
  t.after(() => dom.window.close());
  await new Promise(resolve => dom.window.setTimeout(resolve, 0));

  const link = dom.window.document.querySelector('.buk-chat-return-preview');
  assert.ok(link);
  assert.equal(link.href, 'http://127.0.0.1:18765/');
  assert.equal(link.target, '_blank');
  assert.equal(link.textContent.trim(), '←Torna alla chat');
  assert.equal(link.getAttribute('aria-label'), 'Torna alla chat AI');
});

test('return link stays clear of the cookie banner and repositions when it closes', async t => {
  const dom = run('http://127.0.0.1:5510/shop.html', '<div class="buk-cc-banner"></div>', window => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    window.document.querySelector('.buk-cc-banner').getBoundingClientRect = () => ({ top: 600 });
  });
  t.after(() => dom.window.close());
  const flush = () => new Promise(resolve => dom.window.setTimeout(resolve, 0));
  await flush();

  const link = dom.window.document.querySelector('.buk-chat-return-preview');
  assert.match(link.style.bottom, /210px/);
  dom.window.document.querySelector('.buk-cc-banner').remove();
  await flush();
  assert.equal(link.style.bottom, '');
});

test('the preview-only return link is not added to public storefront pages', t => {
  const dom = run('https://www.brandeduk.com/product-pc.html?code=BC015');
  t.after(() => dom.window.close());

  assert.equal(dom.window.document.querySelector('.buk-chat-return-preview'), null);
});
