const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {pathToFileURL} = require('node:url');
const test = require('node:test');
const {JSDOM, VirtualConsole} = require('jsdom');

const directory = path.resolve(__dirname, '..', 'workwear-bundles');
const row = {
  id: 21, slug: 'printed-team-kit', name: 'Bundle: Printed Team Kit', sourceBundleNumber: 42,
  orderable: true, status: 'active', priceExVat: 49.99, totalItemQuantity: 3,
  components: [{
    id: 31, styleCode: 'NEW01', quantity: 3, componentStatus: 'linked',
    product: {name: 'Crew T-shirt', brand: 'Example', productType: 'T-shirts'}
  }]
};
const unavailable = {
  id: 22, slug: 'winter-kit', name: 'Winter Kit', priceExVat: 70, totalItemQuantity: 2,
  catalogueStatus: 'missing_products',
  components: [{id: 32, requestedStyleCode: 'UNKNOWN02', quantity: 2, componentStatus: 'missing'}]
};
const preview = {...row, id: 24, slug: 'preview-kit', name: 'Preview Kit', orderable: false, status: 'draft'};

async function until(predicate, message) {
  for (let attempt = 0; attempt < 160; attempt++) {
    if (predicate()) return;
    await delay(25);
  }
  assert.fail(message);
}

test('desktop shows the same offers and configures a new bundle with live variants', async t => {
  const dom = new JSDOM(fs.readFileSync(path.join(directory, 'index.html'), 'utf8'), {
    url: 'https://www.brandeduk.com/workwear-bundles/', virtualConsole: new VirtualConsole(),
    pretendToBeVisual: true
  });
  const {window} = dom;
  window.BrandedQuoteStorage = {
    persistLogo: async () => ({ok: true, url: 'https://example.test/logo.png'})
  };
  for (const name of ['window', 'document', 'location', 'sessionStorage', 'localStorage', 'FileReader', 'Event', 'fetch']) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
    if (name !== 'fetch') Object.defineProperty(globalThis, name, {value: name === 'window' ? window : window[name], configurable: true});
  }
  t.after(() => window.close());

  let serviceOnline = false;
  let validSelection = false;
  globalThis.fetch = async (url, init) => {
    const requested = new URL(url, window.location.href);
    const page = Number(requested.searchParams.get('page'));
    if (requested.pathname === '/api/bundles' && requested.searchParams.get('include') === 'components') {
      if (!serviceOnline) return Response.json({message: 'Catalogue temporarily offline'}, {status: 404});
      return Response.json({totalPages: 2, bundles: page === 1 ? [row, {...row, id: 23, slug: 'discount', promotionOnly: true}] : [unavailable, preview]});
    }
    if (/^\/api\/bundles\/(printed-team-kit|preview-kit)\/components\/31\/options$/.test(requested.pathname)) {
      return Response.json({totalPages: 2, options: page === 1
        ? [{colourName: 'Navy*', sizeName: 'M', skuCode: 'NEW01NAVM', sizeOrder: 2}]
        : [{colourName: 'Black', sizeName: 'L', skuCode: 'NEW01BLKL', sizeOrder: 3},
          ...Array.from({length: 18}, (_, i) => ({
            colourName: `Warm Grey ${String(i + 1).padStart(2, '0')}`,
            sizeName: 'S', skuCode: `NEW01GREY${i}`, sizeOrder: 1
          }))]});
    }
    if (requested.pathname === '/api/bundles/preview-kit/validate-selection' && init.method === 'POST') {
      return Response.json({valid: false, errors: ['Bundle is available for preview but is not approved for ordering']});
    }
    if (requested.pathname === '/api/bundles/printed-team-kit/validate-selection' && init.method === 'POST') {
      const {components} = JSON.parse(init.body);
      return Response.json({valid: validSelection && components[0]?.selections[0]?.skuCode === 'NEW01BLKL' &&
        components[0].selections[0].quantity === 3, errors: validSelection ? [] : ['Size no longer available']});
    }
    return Response.json({}, {status: 404});
  };

  await import(pathToFileURL(path.join(directory, 'app.js')));
  const get = id => window.document.getElementById(id);
  const grid = get('bundle-grid');
  await until(() => grid.querySelector('[data-action="retry-catalogue"]') || grid.querySelector('.bundle-card'), 'Catalogue did not report its result');
  const retry = grid.querySelector('[data-action="retry-catalogue"]');
  assert.ok(retry, 'Desktop must report an API failure instead of showing the five demo offers');
  assert.equal(grid.querySelectorAll('.card').length, 0);

  serviceOnline = true;
  retry.click();
  await until(() => get('bundle-count').textContent === '2 buildable bundles', 'Expected only buildable offers from both API pages');
  const cards = [...grid.querySelectorAll('.card')];
  assert.deepEqual(cards.map(card => card.querySelector('.card__face__title').textContent), ['Printed Team Kit', 'Preview Kit']);
  assert.match(cards[0].className, /theme-construction/);
  assert.match(cards[1].className, /theme-hospitality/);
  assert.match(cards[0].textContent, /T-shirts/);
  assert.match(cards[0].textContent, /£49\.99/);
  assert.match(cards[0].textContent, /ex VAT/);
  assert.match(cards[0].textContent, /Team of 3/);
  assert.match(cards[0].textContent, /3 items/);
  assert.match(cards[0].textContent, /Bundle n\u00B0 42/);
  assert.match(cards[0].textContent, /Build Your Bundle/);
  assert.equal(grid.textContent.includes('Coming soon'), false);
  assert.equal(grid.querySelector('.bundle-card'), null);

  async function openOffer(card) {
    card.click();
    await until(() => card.classList.contains('active'), 'Expected the desktop flip to open the bundle card');
    await until(() => {
      card.querySelector('.card__request-btn')?.click();
      return get('orderPopup').classList.contains('active');
    }, 'Expected the desktop bundle popup after the card opens');
  }

  await openOffer(cards[0]);
  assert.match(get('step-content').textContent, /Crew T-shirt/);
  get('continue').click();
  const quantities = () => [...get('step-content').querySelectorAll('[data-quantity]')].map(input => input.dataset.quantity);
  assert.deepEqual(quantities(), ['M']);
  const colourButton = name => [...get('step-content').querySelectorAll('[data-colour]')]
    .find(button => button.dataset.colour === name);
  const action = name => get('step-content').querySelector(`[data-action="${name}"]`);
  assert.ok(colourButton('Warm Grey 18'), 'Long palettes must make later colours available');
  colourButton('Warm Grey 18').click();
  assert.deepEqual(quantities(), ['S']);
  action('increase').click();
  get('step-content').querySelector('[data-colour="Black"]').click();
  assert.deepEqual(quantities(), ['L']);
  action('increase').click();
  assert.match(get('allocation-progress').textContent, /2 \/ 3/);
  assert.match(get('selected-lines').textContent, /Warm Grey 18 · S ×1/);
  action('edit-selection').click();
  action('decrease').click();
  assert.match(get('allocation-progress').textContent, /1 \/ 3/);
  get('step-content').querySelector('[data-colour="Black"]').click();
  const quantity = get('step-content').querySelector('[data-quantity="L"]');
  quantity.value = '3';
  quantity.dispatchEvent(new window.Event('input', {bubbles: true}));
  assert.equal(get('continue').disabled, false);
  get('continue').click();
  const uploadLogo = async name => {
    const frame = window.document.querySelector('iframe[title="DTF logo preview"]');
    const markup = fs.readFileSync(path.join(directory, 'branded-v54-dtf.html'), 'utf8')
      .split('<script>')[0] + '</body></html>';
    frame.contentDocument.open();
    frame.contentDocument.write(markup);
    frame.contentDocument.close();
    frame.dispatchEvent(new window.Event('load'));
    const input = frame.contentDocument.getElementById('file');
    Object.defineProperty(input, 'files', {value: [new window.File(['logo'], name, {type: 'image/png'})]});
    input.dispatchEvent(new frame.contentWindow.Event('change', {bubbles: true}));
    assert.equal(get('continue').disabled, true, 'An unfinished upload must not allow saving');
    frame.contentDocument.getElementById('stage').hidden = false;
    frame.contentDocument.getElementById('phase').textContent = 'Logo ready';
    frame.contentDocument.getElementById('status').classList.add('success');
    await until(() => !get('continue').disabled, 'A completed upload must allow saving');
  };
  await uploadLogo('logo.png');
  get('continue').click();
  await until(() => /couldn’t verify/.test(get('step-status').textContent), 'The builder should report a rejected SKU selection');
  assert.equal(window.localStorage.getItem('quoteBasket'), null);
  validSelection = true;
  get('continue').click();
  await until(() => window.localStorage.getItem('quoteBasket'), 'Expected the bundle to be stored in the shared basket');
  const [line] = JSON.parse(window.localStorage.getItem('quoteBasket'));
  assert.equal(line.bundleSlug, 'printed-team-kit');
  assert.equal(line.bundleNumber, 42);
  assert.equal(line.bundlePrice, 49.99);
  assert.match(line.chosenLines[0].detail, /Black · L ×3/);
  assert.equal(line.selection.logo.ref, 'https://example.test/logo.png');

  get('orderPopup').querySelector('[data-action="close-bundle"]').click();
  assert.equal(get('orderPopup').classList.contains('active'), false);
  await until(() => !cards[0].classList.contains('is-pc-overlay'),
    'The first card must finish closing before another offer opens');
  await openOffer(cards[1]);
  assert.match(get('step-content').textContent, /Crew T-shirt/);
  get('continue').click();
  const previewQuantity = get('step-content').querySelector('[data-quantity="M"]');
  assert.ok(previewQuantity, 'Linked draft bundle should offer its live size options');
  previewQuantity.value = '3';
  previewQuantity.dispatchEvent(new window.Event('input', {bubbles: true}));
  get('continue').click();
  await uploadLogo('preview-logo.png');
  get('continue').click();
  await until(() => JSON.parse(window.localStorage.getItem('quoteBasket') || '[]').length === 2,
    'The PC builder should accept a buildable draft with the same non-blocking approval result as mobile');
  const previewLine = JSON.parse(window.localStorage.getItem('quoteBasket'))[1];
  assert.equal(previewLine.bundleSlug, 'preview-kit');
});
