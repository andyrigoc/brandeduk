const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {JSDOM, VirtualConsole} = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'basket.html'), 'utf8');
const basketScript = html.match(/<script>\s*\/\/ =+\s*\n\s*\/\/ BASKET V2[\s\S]*?<\/script>/);
assert.ok(basketScript, 'Basket script must exist');

test('desktop basket shows a loader until restoration finishes', async t => {
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url: 'http://127.0.0.1:5525/basket',
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole()
  });
  t.after(() => dom.window.close());
  await new Promise(resolve => dom.window.addEventListener('DOMContentLoaded', resolve, {once: true}));
  Object.defineProperty(dom.window, 'innerWidth', {value: 1440, configurable: true});
  let finishRestore;
  dom.window.BrandedQuoteStorage = {
    migrateLegacy: () => new Promise(resolve => { finishRestore = resolve; })
  };
  dom.window.eval(basketScript[0].replace(/^<script>|<\/script>$/g, ''));
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setImmediate(resolve));
  const loader = dom.window.document.getElementById('basket-loading');
  assert.ok(loader && !loader.hidden, 'Show loading rather than a blank basket');
  assert.equal(dom.window.document.getElementById('emptyBasket').style.display, 'none');
  finishRestore();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(loader.hidden, true);
  assert.equal(dom.window.document.getElementById('emptyBasket').style.display, 'block');
});

test('desktop basket offers a retry when restoration fails', async t => {
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url: 'http://127.0.0.1:5525/basket',
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole()
  });
  t.after(() => dom.window.close());
  await new Promise(resolve => dom.window.addEventListener('DOMContentLoaded', resolve, {once: true}));
  Object.defineProperty(dom.window, 'innerWidth', {value: 1440, configurable: true});
  dom.window.matchMedia = () => ({matches: false});
  dom.window.BrandedQuoteStorage = {migrateLegacy: async () => { throw new Error('Storage unavailable'); }};
  dom.window.eval(basketScript[0].replace(/^<script>|<\/script>$/g, ''));
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setImmediate(resolve));
  const error = dom.window.document.getElementById('basket-loading-error');
  assert.ok(error && !error.hidden, 'Report a loading failure instead of spinning indefinitely');
  assert.ok(error.querySelector('a[href]'), 'Offer a retry');
});

test('desktop basket shows saved items after loading', async t => {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('error', (...args) => errors.push(args));
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url: 'http://127.0.0.1:5525/basket',
    runScripts: 'dangerously',
    virtualConsole
  });
  t.after(() => dom.window.close());
  await new Promise(resolve => dom.window.addEventListener('DOMContentLoaded', resolve, {once: true}));
  Object.defineProperty(dom.window, 'innerWidth', {value: 1440, configurable: true});
  dom.window.matchMedia = () => ({matches: false});
  dom.window.localStorage.setItem('quoteBasket', JSON.stringify([
    {lineType: 'bundle', id: 'saved', name: 'Saved bundle', bundlePrice: 20}
  ]));
  dom.window.eval(fs.readFileSync(path.join(__dirname, '..', 'brandedukv15-child', 'assets', 'js', 'delivery-config.js'), 'utf8'));
  dom.window.eval(basketScript[0].replace(/^<script>|<\/script>$/g, ''));
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, [], `Basket initialization failed: ${errors.map(args => String(args[1])).join(', ')}`);
  assert.equal(dom.window.document.getElementById('basket-loading').hidden, true);
  assert.equal(dom.window.document.getElementById('emptyBasket').style.display, 'none');
  assert.match(dom.window.document.getElementById('basketItemsList').textContent, /Saved bundle/);
});

async function basketPage(width, userAgent) {
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url: 'http://127.0.0.1:5525/basket',
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole()
  });
  await new Promise(resolve => dom.window.addEventListener('DOMContentLoaded', resolve, {once: true}));
  Object.defineProperty(dom.window, 'innerWidth', {value: width, configurable: true});
  if (userAgent) Object.defineProperty(dom.window.navigator, 'userAgent', {value: userAgent, configurable: true});
  const lines = [
    {lineType: 'bundle', id: 'first', name: 'First bundle', bundlePrice: 20, bundleAccent: '#2a9b8f',
      thumbs: ['data:image/png;base64,cHJvZHVjdA=='],
      logos: [{filename: 'first.png', logo: 'data:image/png;base64,Zmlyc3Q='}]},
    {lineType: 'bundle', id: 'second', name: 'Second bundle', bundlePrice: 30, bundleId: 'legacy-blue',
      selection: {logo: {filename: 'second.png', logo: 'data:image/png;base64,c2Vjb25k'}}}
  ];
  dom.window.localStorage.setItem('quoteBasket', JSON.stringify(lines));
  dom.window.eval(basketScript[0].replace(/^<script>|<\/script>$/g, ''));
  dom.window.renderItems(lines);
  return {dom, lines};
}

test('PC bundle logo opens the matching image in the existing modal', async t => {
  const {dom, lines} = await basketPage(1440);
  t.after(() => dom.window.close());
  const {document, localStorage} = dom.window;
  const modal = document.getElementById('placementPreviewModal');
  const previews = document.querySelectorAll('.bundle-line .bundle-shop-card__logo');
  assert.equal(previews.length, 2);
  assert.equal(previews[1].tagName, 'BUTTON');
  previews[1].click();
  assert.equal(modal.getAttribute('aria-hidden'), 'false');
  assert.equal(document.querySelector('#placementPreviewStage img').getAttribute('src'),
    'data:image/png;base64,c2Vjb25k');
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  assert.equal(modal.getAttribute('aria-hidden'), 'true');
  previews[0].click();
  assert.equal(document.querySelector('#placementPreviewStage img').getAttribute('src'),
    'data:image/png;base64,Zmlyc3Q=');
  modal.querySelector('.confirm-btn--primary').click();
  assert.equal(modal.getAttribute('aria-hidden'), 'true');
  Object.defineProperty(dom.window, 'innerWidth', {value: 375, configurable: true});
  previews[0].click();
  assert.equal(modal.getAttribute('aria-hidden'), 'true', 'Resizing to mobile must disable the PC preview');
  assert.equal(localStorage.getItem('quoteBasket'), JSON.stringify(lines));
});

test('mobile bundle logo preview remains noninteractive', async t => {
  const {dom} = await basketPage(375);
  t.after(() => dom.window.close());
  const preview = dom.window.document.querySelector('.bundle-line .bundle-shop-card__logo');
  assert.equal(preview.tagName, 'DIV');
  assert.equal(preview.nextElementSibling?.textContent, 'FREE LOGO');
  assert.equal(preview.querySelector('.bundle-shop-card__stamp'), null);
  preview.click();
  assert.equal(dom.window.document.getElementById('placementPreviewModal').getAttribute('aria-hidden'), 'true');
});

test('desktop and mobile basket omit the redundant basket VAT row', () => {
  for (const file of ['basket.html', 'mobile/basket-mobile.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.equal(/Show prices including VAT/.test(html), false, `${file}: the basket VAT row must not exist`);
    assert.equal(/id=["']vatToggle["']/.test(html), false, `${file}: the basket VAT input must not exist`);
  }
});

test('bundle card uses dotted title/count separation and removes the basket VAT row', async t => {
  const {dom, lines} = await basketPage(1440);
  t.after(() => dom.window.close());
  const row = dom.window.document.querySelector('.bundle-line');
  const title = row.querySelector('.bundle-line__copy h3');
  const count = row.querySelector('.bundle-line__count');
  assert.ok(title, 'The bundle title must remain visible');
  assert.ok(count, 'The bundle item count must have a dedicated line');
  assert.match(count.textContent, /items?/);
  assert.ok(count.querySelector('.bundle-line__dots'), 'The item count must include the dot markers');
  assert.equal(dom.window.document.getElementById('vatToggle'), null, 'The redundant basket VAT row toggle must be removed');
  assert.equal(dom.window.localStorage.getItem('quoteBasket'), JSON.stringify(lines));
});

test('basket shows the bundle artwork without displaying or deleting its filename', async t => {
  for (const width of [390, 1440]) {
    const {dom, lines} = await basketPage(width);
    t.after(() => dom.window.close());
    const rows = dom.window.document.querySelectorAll('.bundle-line');
    for (const [i, row] of Array.from(rows).entries()) {
      const artwork = lines[i].logos?.[0] || lines[i].selection.logo;
      assert.ok(!row.textContent.includes(artwork.filename), `${width}px basket displays ${artwork.filename}`);
      assert.equal(row.querySelector('.bundle-shop-card__logo-art').getAttribute('src'), artwork.logo);
    }
    assert.equal(dom.window.localStorage.getItem('quoteBasket'), JSON.stringify(lines));
  }
});

test('a wide mobile device keeps its original bundle logo preview', async t => {
  const {dom} = await basketPage(1200, 'Mozilla/5.0 (Linux; Android 14; Mobile)');
  t.after(() => dom.window.close());
  assert.equal(dom.window.document.querySelector('.bundle-line .bundle-shop-card__logo').tagName, 'DIV');
});

test('PC bundle rows show up to five distinct garment images without showing the logo as a garment', async t => {
  const {dom, lines} = await basketPage(1440);
  t.after(() => dom.window.close());
  lines[0].thumbs = ['hat.png', 'polo.png', 'sweatshirt.png', 'jacket.png', 'trousers.png'];
  lines[0].chosenLines = [{image: 'jacket.png'}, {image: lines[0].logos[0].logo}];
  dom.window.renderItems(lines);
  const images = dom.window.document.querySelectorAll('.bundle-line__thumbs img');
  assert.deepEqual(Array.from(images, image => image.getAttribute('src')), lines[0].thumbs);
});

test('mobile bundle thumbnails remain limited to three', async t => {
  const {dom, lines} = await basketPage(375, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile');
  t.after(() => dom.window.close());
  lines[0].thumbs = ['hat.png', 'polo.png', 'sweatshirt.png', 'jacket.png'];
  dom.window.renderItems(lines);
  assert.equal(dom.window.document.querySelectorAll('.bundle-line__thumbs img').length, 3);
});

test('phone and desktop bundle edit show the same decorative arrow and retain their action', async t => {
  const desktop = await basketPage(1440);
  const mobile = await basketPage(375, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile');
  t.after(() => { desktop.dom.window.close(); mobile.dom.window.close(); });
  for (const {dom} of [desktop, mobile]) {
    const button = dom.window.document.querySelector('.bundle-row-edit');
    assert.equal(button.textContent.trim(), 'Edit bundle');
    assert.equal(button.querySelector('svg')?.getAttribute('aria-hidden'), 'true');
    let edited;
    dom.window.modifyBundle = index => { edited = index; };
    button.click();
    assert.equal(edited, 0);
  }
});

test('bundle edit routes phones and desktop to their own configurator without a redirect loop', () => {
  const modifyBundle = html.match(/    function modifyBundle\(index\) \{[\s\S]*?\n    \}/)[0];
  const pages = {
    '/workwear-bundles/': fs.readFileSync(path.join(__dirname, '..', 'workwear-bundles', 'index.html'), 'utf8'),
    '/bundle-configurator/': fs.readFileSync(path.join(__dirname, '..', 'bundle-configurator', 'index.html'), 'utf8')
  };
  for (const [userAgent, width, expected] of [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile', 390, '/bundle-configurator/'],
    ['Mozilla/5.0 (Linux; Android 14; Mobile)', 1200, '/bundle-configurator/'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 1440, '/workwear-bundles/']
  ]) {
    const basketWindow = {location: {href: ''}};
    vm.runInNewContext(modifyBundle + '\nmodifyBundle(0);', {
      window: basketWindow, URLSearchParams, getBasket: () => [{lineType: 'bundle', bundleId: 'kit', id: 'saved'}],
      isBundleLine: item => item.lineType === 'bundle'
    });
    let url = new URL(basketWindow.location.href, 'http://localhost');
    let redirects = 0;
    while (redirects < 3) {
      const source = pages[url.pathname].match(/<script>\s*([\s\S]*?)<\/script>/)[1];
      let destination;
      const location = {search: url.search, hash: url.hash, replace: value => { destination = value; }};
      vm.runInNewContext(source, {
        location, URLSearchParams, navigator: {userAgent},
        document: {documentElement: {classList: {add() {}}}},
        window: {innerWidth: width, matchMedia: () => ({matches: width >= 700}), setTimeout() {}}
      });
      if (!destination) break;
      url = new URL(destination, url);
      redirects++;
    }
    assert.ok(redirects < 3, 'Bundle edit must not redirect in a loop');
    assert.equal(url.pathname, expected);
    assert.equal(url.searchParams.get('bundle'), 'kit');
    assert.equal(url.searchParams.get('edit'), 'saved');
  }
});

test('mobile product image opens edit for its own bundle without changing the basket', async t => {
  const {dom, lines} = await basketPage(375, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile');
  t.after(() => dom.window.close());
  let edited;
  dom.window.modifyBundle = index => { edited = index; };
  const image = dom.window.document.querySelector('.bundle-line__thumbs img');
  image.click();
  assert.equal(edited, 0);
  assert.equal(dom.window.localStorage.getItem('quoteBasket'), JSON.stringify(lines));
});

test('PC basket retains saved card colours and resolves legacy bundles without changing the order', async t => {
  const {dom, lines} = await basketPage(1440);
  t.after(() => dom.window.close());
  const container = dom.window.document.getElementById('basketItemsList');
  const rows = container.querySelectorAll('.bundle-line');
  assert.equal(rows[0].dataset.bundleAccent, '#2a9b8f');
  const {applyBundleAccents} = await import('../brandedukv15-child/assets/js/pages/basket-bundle-accents.js');
  applyBundleAccents(container, [{id: 'legacy-blue', sector: ['logistics'], price: 30}], true);
  assert.equal(rows[0].style.getPropertyValue('--bundle-accent'), '#2a9b8f', 'A saved colour must take precedence over catalogue order');
  assert.equal(rows[1].dataset.bundleTheme, 'logistics', 'Existing basket bundles must recover their catalogue colour');
  assert.ok(container.classList.contains('has-bundle-accents'));
  applyBundleAccents(container, [], false);
  assert.equal(container.classList.contains('has-bundle-accents'), false, 'Disabling accents must leave tablet styling alone');
  assert.equal(dom.window.localStorage.getItem('quoteBasket'), JSON.stringify(lines));
});
