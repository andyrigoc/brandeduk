const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');

test('homepage navigation offers bundles instead of All Products and Industries', () => {
  const root = path.join(__dirname, '..');
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'home-pc.html'), 'utf8'));
  const menu = dom.window.document.querySelector('.main-nav > .menu');
  const link = menu.querySelector(':scope > li > a[aria-label="Workwear Bundles"]');
  assert.ok(link, 'The homepage menu must contain a Workwear Bundles link');
  assert.equal(link.getAttribute('href'), '/workwear-bundles/');
  const image = link.querySelector('img');
  assert.ok(image, 'The link must show the supplied artwork');
  assert.ok(fs.existsSync(path.join(root, image.getAttribute('src'))));
  const labels = [...menu.querySelectorAll(':scope > li > a')]
    .map(item => item.textContent.trim());
  assert.ok(!labels.includes('All Products'));
  assert.ok(!labels.includes('Industries'));
  dom.window.close();
});
