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

test('homepage header starts with Shop products in its final position', () => {
  const root = path.join(__dirname, '..');
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'home-pc.html'), 'utf8'));
  const inner = dom.window.document.querySelector('.site-header .searchbar-header__inner');
  const dropdown = inner.querySelector(':scope > .category-dropdown');
  assert.ok(dropdown, 'Shop products must not move from the navigation row after loading');
  assert.equal(dropdown.nextElementSibling.className, 'searchbar-header__actions');
  assert.equal(dom.window.document.querySelectorAll('.site-header .category-dropdown').length, 1);
  dom.window.close();
});

test('homepage starts with the current hero and branded fallback, not an outdated greeting', () => {
  const root = path.join(__dirname, '..');
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'home-pc.html'), 'utf8'));
  const document = dom.window.document;
  const main = document.querySelector('.main-content');
  const hero = main.querySelector('.hero-banners-section');
  const category = main.querySelector('.shop-by-category');
  assert.ok(hero.compareDocumentPosition(category) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    'The hero must not move above the category section after loading');
  assert.equal(hero.querySelector('.hero-banner--active').getAttribute('data-hero-id'), 'leonart');
  assert.equal(hero.querySelector('.hero-bounce-headline').textContent.trim(), 'branded');
  assert.equal(hero.querySelector('.hero-bounce-headline').dataset.bounceText, 'branded');
  const banners = hero.querySelectorAll('.hero-banner');
  const dots = [...hero.querySelectorAll('.banner-dot')].map(dot => Number(dot.dataset.banner));
  assert.deepEqual(dots, [...banners].map((banner, index) => index),
    'Each initial thumbnail must open its own banner');
  const config = new JSDOM('', {url: 'https://www.brandeduk.com/', runScripts: 'outside-only'});
  config.window.eval(fs.readFileSync(path.join(root, 'brandedukv15-child/assets/js/shared-config.js'), 'utf8'));
  assert.deepEqual([...hero.querySelectorAll('.banner-dot')].map(dot => dot.getAttribute('aria-label')),
    Array.from(config.window.BrandedConfig.getActiveHeroBanners('pc'), banner => banner.label),
    'Initial thumbnails must match the banners the script renders, so none swap after loading');
  config.window.close();
  dom.window.close();
});
