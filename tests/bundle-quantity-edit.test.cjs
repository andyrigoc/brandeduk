const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {pathToFileURL} = require('node:url');
const test = require('node:test');
const {JSDOM, VirtualConsole} = require('jsdom');

test('bundle page starts with its final header and filter layout before scripts or catalogue load', t => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'workwear-bundles', 'index.html'), 'utf8');
  const dom = new JSDOM(html, {url: 'https://www.brandeduk.com/workwear-bundles/'});
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  assert.ok(doc.querySelector('.searchbar-header__inner > .category-dropdown'), 'Shop products belongs in the search bar from the start');
  assert.equal(doc.querySelector('.header-bottom .category-dropdown'), null);
  const page = doc.querySelector('.bundle-page');
  assert.ok(page.classList.contains('has-pc-filter-panel'), 'The desktop layout must reserve space for filters');
  assert.ok(page.querySelector(':scope > [aria-label="Bundle filters"]'));
  assert.match(page.querySelector(':scope > [aria-label="Active filters"]').textContent, /No active filters/);
});

test('a stalled bundle edit offers a way back rather than an endless loader', t => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'workwear-bundles', 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://www.brandeduk.com/workwear-bundles/?edit=saved',
    runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  let watchdog;
  dom.window.setTimeout = callback => { watchdog = callback; };
  dom.window.eval(dom.window.document.querySelector('head script').textContent);
  assert.equal(typeof watchdog, 'function');
  watchdog();
  assert.equal(dom.window.document.getElementById('bundle-edit-loading').hidden, true);
  assert.equal(dom.window.document.getElementById('bundle-edit-error').hidden, false);
  assert.equal(dom.window.document.getElementById('bundle-edit-reload').hidden, false);
  assert.equal(dom.window.document.querySelector('#bundle-edit-error a[href="/basket"]').getAttribute('href'), '/basket');
});

test('PC bundle popup provides a same-tab link to the real basket across its steps', t => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'workwear-bundles', 'index.html'), 'utf8');
  const dom = new JSDOM(html, {url: 'https://www.brandeduk.com/workwear-bundles/'});
  t.after(() => dom.window.close());
  const header = dom.window.document.querySelector('#orderPopup .bbp-header');
  const link = header.querySelector('a[aria-label="View basket"]');
  assert.ok(link, 'The popup header must contain the basket link');
  assert.equal(link.getAttribute('href'), '/basket');
  assert.ok(!link.target || link.target === '_self', 'The basket must open in the current tab');
  assert.equal(link.hasAttribute('onclick'), false);
  assert.equal(link.closest('#step-content'), null, 'Changing steps must not remove the basket link');
});

test('PC cards show garment quantities by type above the bundle title without changing mobile cards', async () => {
  const {renderFlipCard} = await import('../bundle-configurator/flip-card.js');
  const deal = {
    id: 'test-kit', title: 'Mixed workwear bundle', price: 5000,
    fixed: {hat1: 4, hat2: 2, jacket: 3, shirt: 4}
  };
  const labels = {hat1: 'Beanies', hat2: 'Beanies', jacket: 'Jackets', shirt: 'T-shirts'};
  const hooks = {priceHtml: () => '£50', labelFor: code => labels[code]};
  const pc = new JSDOM(renderFlipCard(deal, 0, {...hooks, showFaceItems: true, showBasketLink: true}));
  const mobile = new JSDOM(renderFlipCard(deal, 0, hooks));
  try {
    const summary = pc.window.document.querySelector('.card__face__summary');
    assert.ok(summary, 'PC card must show its garment summary');
    assert.equal(summary.textContent, '6 Beanies, 3 Jackets, 4 T-shirts');
    assert.equal(pc.window.document.querySelector('.card__face__title').textContent,
      'Mixed workwear bundle');
    const basket = pc.window.document.querySelector('.card__basket');
    assert.ok(basket, 'The PC overview must provide a basket link');
    assert.equal(basket.getAttribute('href'), '/basket');
    assert.ok(!basket.target || basket.target === '_self');
    assert.equal(mobile.window.document.querySelector('.card__basket'), null);
    assert.equal(mobile.window.document.querySelector('.card__face__summary'), null);
    assert.equal(mobile.window.document.querySelector('.card__face__title').textContent, 'Mixed workwear bundle');
  } finally {
    pc.window.close();
    mobile.window.close();
  }
});

test('PC bundle reaches the centre before expanding and unfolding into the fixed popup frame', t => {
  const dom = new JSDOM(`<!doctype html><style>
    :root { --bundle-pc-inset: 24px; --bundle-pc-max-height: 680px; }
  </style><main class="bundle-page"><div id="bundle-grid">
    <article class="card"><div class="card__face"></div><div class="card__mobile-sheet"></div>
      <button class="card__request-btn" data-id="test-kit">Build your bundle</button>
      <button class="card__header__close-btn">Close bundle</button>
    </article>
  </div></main>`, {url: 'http://localhost/workwear-bundles/?force=desktop', runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  Object.defineProperty(window, 'innerWidth', {value: 1366, configurable: true});
  Object.defineProperty(window, 'innerHeight', {value: 900, configurable: true});
  window.matchMedia = query => ({matches: query.includes('min-width: 700px')});
  window.requestAnimationFrame = callback => callback(0);
  const timers = new Map();
  let timerId = 0;
  window.setTimeout = callback => { timers.set(++timerId, callback); return timerId; };
  window.clearTimeout = id => timers.delete(id);
  function advance() {
    const [id, callback] = timers.entries().next().value;
    timers.delete(id);
    callback();
  }
  const card = window.document.querySelector('.card');
  card.getBoundingClientRect = () => ({
    left: parseFloat(card.style.left) || 80, top: parseFloat(card.style.top) || 380,
    width: parseFloat(card.style.width) || 360, height: parseFloat(card.style.height) || 168
  });
  window.document.getElementById('bundle-grid').getBoundingClientRect = () => ({left: 90, width: 1186});
  Object.defineProperty(card.querySelector('.card__mobile-sheet'), 'scrollHeight', {value: 653});
  window.eval(fs.readFileSync(path.join(__dirname, '..', 'mobile', 'js', 'bundles-flip.js'), 'utf8'));
  window.BundlesFlip.open(card);
  assert.equal(card.style.width, '360px', 'Arrival at the centre must preserve the closed card size');
  assert.equal(card.style.height, '168px');
  assert.equal(card.style.left, '503px');
  assert.equal(card.style.top, '366px');
  assert.ok(!card.classList.contains('flip-step1'));
  advance();
  assert.equal(card._pcPhase, 'expand');
  assert.equal(card.style.width, '1318px');
  assert.equal(card.style.height, '262.5px', 'Two main panels and the 70px + 85px flaps must fit the 680px frame');
  assert.equal(card.style.top, '318.75px', 'The enlarged closed card must remain centred before the roll');
  assert.ok(!card.classList.contains('flip-step1'), 'The hinges must wait for the separate expansion');
  advance();
  assert.equal(card._pcPhase, 'flip');
  assert.ok(card.classList.contains('flip-step1'), 'The original first hinge must unfold instead of revealing a flat sheet');
  assert.ok(!card.classList.contains('is-pc-sheet'));
  assert.equal(card.style.width, '1318px', 'Unfolding the panels must not change their width');
  assert.equal(card.style.height, '680px');
  assert.equal(card.style.left, '24px');
  assert.equal(card.style.top, '110px');
  const revealFrame = card.style.cssText;
  advance();
  assert.ok(card.classList.contains('flip-step2'));
  advance();
  assert.ok(card.classList.contains('flip-step3'));
  advance();
  assert.equal(card._pcPhase, 'open');
  assert.equal(card.style.cssText, revealFrame, 'Completing the hinges must not resize the card');
  Object.defineProperty(window, 'innerHeight', {value: 600, configurable: true});
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(card.style.height, '552px');
  Object.defineProperty(window, 'innerHeight', {value: 900, configurable: true});
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(card.style.height, '680px', 'A larger viewport must restore the shared height');
  window.BrandedOpenBundle = () => {};
  const buildFrame = card.style.cssText;
  const slot = card._pcSlot;
  card.querySelector('.card__request-btn').click();
  assert.equal(card._pcPhase, 'open', 'Build must not start closing or release the open PC card');
  assert.equal(card.style.cssText, buildFrame, 'Build must leave the entire open frame unchanged');
  assert.equal(card._pcSlot, slot, 'The return position must survive throughout the builder');
  assert.ok(card.classList.contains('flip-step3'));
  card.click();
  window.document.getElementById('pc-bundle-backdrop').click();
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  assert.equal(card._pcPhase, 'open', 'Only the X, not the card, backdrop or Escape, may close the PC card');
  card.setAttribute('aria-busy', 'true');
  card.querySelector('.card__header__close-btn').click();
  assert.equal(card._pcPhase, 'closing');
  assert.equal(card.hasAttribute('aria-busy'), false, 'Closing must cancel a pending Build request');
  while (timers.size) advance();
  assert.equal(card.getAttribute('aria-expanded'), 'false');
  assert.ok(!card.classList.contains('is-pc-overlay'));
  assert.equal(card.style.height, '');
  assert.equal(card.style.getPropertyValue('--bf-panel-h'), '');
  window.BundlesFlip.open(card);
  advance();
  Object.defineProperty(window, 'innerWidth', {value: 1536, configurable: true});
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(card._pcPhase, 'expand');
  assert.equal(card.style.width, '1488px');
  assert.equal(card.style.height, '262.5px', 'A resize must not start the roll while the closed card is expanding');
  window.BundlesFlip.close();
  Object.defineProperty(window, 'innerWidth', {value: 1366, configurable: true});
  window.BundlesFlip.open(card);
  while (timers.size) advance();
  assert.equal(card._pcPhase, 'open');
  assert.equal(card.style.width, '1318px');
  assert.equal(card.style.height, '680px');
  window.BundlesFlip.close();
  window.matchMedia = query => ({matches: /min-width: 700px|prefers-reduced-motion/.test(query)});
  window.BundlesFlip.open(card);
  assert.equal(card._pcPhase, 'open');
  assert.equal(card.style.width, '1318px');
  assert.equal(card.style.height, '680px');
  assert.equal(timers.size, 0, 'Reduced motion must skip both arrival and expansion');
});

test('mobile bundle uses all three original hinges, closes, and can reopen without stale steps', t => {
  const dom = new JSDOM(`<!doctype html><main class="catalogue"><div id="catalogue-grid">
    <article class="card"><div class="card__face"></div><div class="card__mobile-sheet"></div></article>
  </div></main>`, {url: 'http://localhost/bundle-configurator/?force=mobile', runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  window.matchMedia = query => ({matches: query.includes('max-width: 699px')});
  window.scrollTo = () => {};
  const timers = new Map();
  let timerId = 0;
  window.setTimeout = callback => { timers.set(++timerId, callback); return timerId; };
  window.clearTimeout = id => timers.delete(id);
  const advance = () => {
    const [id, callback] = timers.entries().next().value;
    timers.delete(id);
    callback();
  };
  const card = window.document.querySelector('.card');
  window.eval(fs.readFileSync(path.join(__dirname, '..', 'mobile', 'js', 'bundles-flip.js'), 'utf8'));
  window.BundlesFlip.open(card);
  assert.ok(card.classList.contains('flip-step1'), 'Mobile must run the original flip rather than openMobileSheet');
  assert.ok(!card.classList.contains('is-mobile-open'));
  assert.equal(card.style.height, '', 'Panel hinges, not a height reveal, open the mobile card');
  advance();
  assert.ok(card.classList.contains('flip-step2'));
  advance();
  assert.ok(card.classList.contains('flip-step3'));
  advance();
  card.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));
  advance();
  advance();
  advance();
  assert.equal(card.getAttribute('aria-expanded'), 'false');
  assert.ok(!card.classList.contains('flip-step1'));
  window.BundlesFlip.open(card);
  window.BundlesFlip.close();
  window.BundlesFlip.open(card);
  assert.equal(timers.size, 1, 'Closing during a flip must cancel its pending step before reopening');
  while (timers.size) advance();
  assert.ok(card.classList.contains('flip-step3'));
  window.BundlesFlip.close();
  window.matchMedia = query => ({matches: /max-width: 699px|prefers-reduced-motion/.test(query)});
  window.BundlesFlip.open(card);
  assert.ok(card.classList.contains('flip-step3'));
  assert.equal(timers.size, 0, 'Reduced motion must open the original panels without staggered timers');
});

test('bundle groups reflect included products and advance only on request', async t => {
  const directory = path.resolve(__dirname, '..', 'workwear-bundles');
  const previewMarkup = fs.readFileSync(path.join(directory, 'branded-v54-dtf.html'), 'utf8')
    .split('<script>')[0] + '</body></html>';
  const dom = new JSDOM(fs.readFileSync(path.join(directory, 'index.html'), 'utf8'), {
    url: 'https://www.brandeduk.com/workwear-bundles/?force=desktop&bundle=actual-kit&edit=saved-bundle',
    virtualConsole: new VirtualConsole(), runScripts: 'outside-only'
  });
  const {window} = dom;
  window.eval(window.document.querySelector('head script').textContent);
  assert.ok(window.document.documentElement.classList.contains('is-restoring-bundle'),
    'The edit handoff must cover the catalogue before it can be displayed');
  assert.ok(window.document.querySelector('#bundle-edit-loader .branded-orbit-loader'),
    'The edit handoff must use the existing branded loader');
  const themeStyles = window.document.createElement('style');
  themeStyles.textContent = '.card { --card-accent: #2a9b8f; } .card__mobile-head { color: white; }';
  window.document.head.append(themeStyles);
  for (const name of ['window', 'document', 'location', 'sessionStorage', 'localStorage', 'FileReader', 'Event', 'fetch']) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
    if (name !== 'fetch') Object.defineProperty(globalThis, name, {value: name === 'window' ? window : window[name], configurable: true});
  }
  t.after(() => window.close());

  const bundle = {
    id: 21, slug: 'test-kit', name: 'Test Kit', orderable: true, status: 'active',
    priceExVat: 49.99, totalItemQuantity: 5,
    components: [{
      id: 31, styleCode: 'TEST01', quantity: 3, componentStatus: 'linked',
      product: {name: 'Test polo', brand: 'Example', productType: 'Polos'}
    }, {
      id: 33, styleCode: 'TEST03', quantity: 2, componentStatus: 'linked',
      product: {name: 'Test sweatshirt', brand: 'Example', productType: 'Sweatshirts'}
    }]
  };
  const choicesBundle = {
    ...bundle, id: 22, slug: 'choices-kit', name: 'Choices Kit',
    components: [...bundle.components, {
      id: 32, styleCode: 'TEST02', quantity: 3, componentStatus: 'linked',
      product: {name: 'Alternative T-shirt', brand: 'Example', productType: 'T-shirts'}
    }]
  };
  const actualBundle = {
    ...bundle, id: 23, slug: 'actual-kit', name: 'Actual Kit', totalItemQuantity: 7,
    components: [...bundle.components, {
      id: 34, styleCode: 'TEST04', quantity: 1, componentStatus: 'linked',
      product: {name: 'Dover jacket', brand: 'Example', productType: 'Jackets'}
    }, {
      id: 35, styleCode: 'TEST05', quantity: 1, componentStatus: 'linked',
      product: {name: 'Original cuffed beanie', brand: 'Example', productType: 'Beanies'}
    }]
  };
  const fleeceBundle = {
    ...bundle, id: 24, slug: 'fleece-kit', name: 'Fleece Kit', totalItemQuantity: 1,
    components: [{
      id: 36, styleCode: 'TEST06', quantity: 1, componentStatus: 'linked',
      product: {name: 'Example fleece', brand: 'Example', productType: 'Fleece'}
    }]
  };
  const savedLine = {
    lineType: 'bundle', id: 'saved-bundle', bundleSlug: 'actual-kit',
    selection: {
      allocations: {
        TEST01: [{colour: 'Black', size: 'M', quantity: 2}, {colour: 'Green', size: 'M', quantity: 1}],
        TEST03: [{colour: 'Green', size: 'M', quantity: 2}],
        TEST04: [{colour: 'Black', size: 'M', quantity: 1}],
        TEST05: [{colour: 'Green', size: 'M', quantity: 1}]
      },
      logo: {name: 'saved-logo.png', logo: 'data:image/png;base64,dGVzdA==', localOnly: true}, notes: 'Saved note'
    }
  };
  window.localStorage.setItem('quoteBasket', JSON.stringify([savedLine]));
  window.localStorage.setItem('brandeduk-logos', JSON.stringify([
    {filename: 'other-logo.png', url: 'data:image/png;base64,b3RoZXI='},
    {filename: 'stored-logo.png', url: 'bklogo:stored', logoId: 'stored'}
  ]));
  window.BrandedQuoteStorage = {
    getQuoteFile: async ref => ref === 'bklogo:stored' ? 'data:image/png;base64,c3RvcmVk' : null
  };
  let catalogueAvailable = false;
  globalThis.fetch = async url => {
    const requested = new URL(url, window.location.href);
    if (requested.pathname === '/api/bundles') {
      if (!catalogueAvailable) return Response.json({message: 'Unavailable'}, {status: 503});
      return Response.json({totalPages: 1, bundles: [bundle, choicesBundle, actualBundle, fleeceBundle]});
    }
    if (/\/api\/bundles\/(test-kit|actual-kit)\/validate-selection$/.test(requested.pathname)) {
      if (globalThis.__validateDown) return Response.json({message: 'Unavailable'}, {status: 503});
      return Response.json({success: true, valid: true});
    }
    if (/^(?:\/__api)?\/api\/bundles\/(test-kit|choices-kit|actual-kit|fleece-kit)\/components\/(31|32|33|34|35|36)\/options$/.test(requested.pathname)) {
      return Response.json({totalPages: 1, options: [
        ...(requested.pathname.includes('/actual-kit/')
          ? ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL']
          : ['M', 'L']).map(size => (
          {colourName: 'Black', sizeName: size, skuCode: `TEST01BLACK${size}`, image: 'https://example.test/black.png'}
        )),
        {colourName: 'Green', sizeName: 'M', skuCode: 'TEST01GREENM', image: 'https://example.test/green.png'},
        {colourName: 'Green', sizeName: 'L', skuCode: 'TEST01GREENL', image: 'https://example.test/green.png'}
      ]});
    }
    return Response.json({}, {status: 404});
  };

  await import(pathToFileURL(path.join(directory, 'app.js')));
  const until = async (predicate, message) => {
    for (let attempt = 0; attempt < 160; attempt++) {
      if (predicate()) return;
      await delay(25);
    }
    assert.fail(message);
  };
  await until(() => !window.document.querySelector('#bundle-edit-error').hidden,
    'A failed catalogue request must show a recoverable error');
  assert.ok(window.document.documentElement.classList.contains('is-restoring-bundle'));
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]));
  catalogueAvailable = true;
  window.document.querySelector('#bundle-edit-error [data-action="retry-catalogue"]').click();
  await until(() => !new URL(window.location.href).searchParams.has('edit'),
    'An explicit basket edit must open the saved bundle');
  assert.equal(window.document.documentElement.classList.contains('is-restoring-bundle'), false,
    'The loading screen must be removed after the saved editor is ready');
  assert.ok(window.document.querySelector('.bbp-all'),
    'On PC, Edit bundle must open the completed Items summary directly');
  assert.equal(window.document.getElementById('orderPopup').style.getPropertyValue('--bundle-accent'), '#2a9b8f',
    'Basket edits must retain the matching catalogue card colour');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]),
    'Opening the summary must not change the saved bundle');
  assert.equal(new URL(window.location.href).searchParams.has('edit'), false,
    'A completed basket-edit handoff must not be replayed on refresh');
  assert.equal(new URL(window.location.href).searchParams.has('bundle'), false);
  const summary = window.document.querySelector('.bbp-all');
  assert.ok(summary, 'Items step must show the completed bundle summary');
  const groupRows = summary.querySelectorAll('.bbp-rail-item');
  assert.equal(groupRows.length, 4);
  assert.ok(groupRows[0].querySelector('img'), 'Each group must show a selected-colour thumbnail');
  assert.ok(groupRows[1].querySelector('img'), 'Each group must show a selected-colour thumbnail');
  assert.equal(groupRows[0].querySelector('img').getAttribute('src'), 'https://example.test/black.png');
  assert.equal(groupRows[1].querySelector('img').getAttribute('src'), 'https://example.test/green.png');
  assert.match(summary.querySelector('.bbp-all-count').textContent, /7\s*\/\s*7 items/);
  assert.match(window.document.getElementById('bundle-caption').textContent, /7 items/,
    'The summary footer must show the bundle item count');
  const productRows = summary.querySelectorAll('.bbp-break');
  assert.equal(productRows.length, 5);
  assert.match(productRows[0].textContent, /Test polo/);
  assert.match(productRows[1].textContent, /Test polo/);
  assert.equal(productRows[1].querySelector('img').getAttribute('src'), 'https://example.test/green.png');
  const sizeTables = productRows[0].querySelectorAll('.bbp-size-table');
  assert.equal(sizeTables.length, 2, 'Many sizes must be displayed on two lines');
  assert.deepEqual([...productRows[0].querySelectorAll('th')].map(cell => cell.textContent.trim()),
    ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL', 'Total']);
  assert.deepEqual([...productRows[0].querySelectorAll('td')].map(cell => cell.textContent.trim()),
    ['–', '–', '2', '–', '–', '–', '–', '–', '–', '–', '–', '–', '2']);
  assert.deepEqual([...productRows[1].querySelectorAll('td')].map(cell => cell.textContent.trim()), ['1', '–', '1']);
  assert.deepEqual([...productRows[0].querySelectorAll('th.is-selected')].map(cell => cell.textContent.trim()), ['M'],
    'Only selected sizes are highlighted');
  assert.doesNotMatch(window.document.getElementById('flow-progress').textContent, /Review/,
    'The removed review step must not appear in the PC flow');
  summary.querySelector('[data-action="garment"][data-group="layers"]').click();
  assert.match(window.document.querySelector('.bbp-product-copy h4').textContent, /Test sweatshirt/);
  assert.equal(window.document.querySelector('.bbp-colour-name').textContent, 'Green',
    'Editing a group must show its saved colour');
  assert.equal(window.document.querySelector('[data-quantity="M"]').value, '2',
    'Editing a group must restore its saved quantities');
  window.document.getElementById('continue').click();
  assert.equal(window.document.getElementById('orderPopup').style.getPropertyValue('--bundle-accent'), '#2a9b8f',
    'The logo step must retain the Items colour');
  assert.ok(window.document.getElementById('step-content').classList.contains('is-phase-entering'),
    'Moving from Items to Logo must slide the new phase into the fixed PC frame');
  assert.ok(window.document.querySelector('.bbp-all'), 'Finishing a group edit must return to the Items summary');
  for (const [group, name, colour] of [
    ['tops', 'Test polo', 'Black'],
    ['jacket', 'Dover jacket', 'Black'],
    ['headwear', 'Original cuffed beanie', 'Green']
  ]) {
    window.document.querySelector(`.bbp-all [data-action="garment"][data-group="${group}"]`).click();
    assert.match(window.document.querySelector('.bbp-product-copy h4').textContent, new RegExp(name));
    assert.equal(window.document.querySelector('.bbp-colour-name').textContent, colour);
    window.document.getElementById('continue').click();
    assert.ok(window.document.querySelector('.bbp-all'), `Finishing ${name} must return to the Items summary`);
  }
  window.document.getElementById('continue').click();
  const logoChoices = () => [...window.document.querySelectorAll('[data-action="select-saved-logo"]')];
  assert.equal(logoChoices().length, 3, 'The saved bundle logo and local library must be available');
  assert.match(logoChoices()[0].textContent, /saved-logo\.png/);
  assert.equal(logoChoices()[0].getAttribute('aria-pressed'), 'true');
  assert.equal(logoChoices()[0].querySelector('img').getAttribute('src'), 'data:image/png;base64,dGVzdA==');
  await until(() => logoChoices()[2].querySelector('img'), 'Stored logo preview must be resolved from browser storage');
  assert.equal(logoChoices()[2].querySelector('img').getAttribute('src'), 'data:image/png;base64,c3RvcmVk');
  assert.equal(window.document.querySelector('iframe[title="DTF logo preview"]'), null,
    'Reusing a saved logo must not replay the upload animation');
  logoChoices()[1].click();
  assert.equal(window.document.getElementById('step-content').classList.contains('is-phase-entering'), false,
    'Choosing a logo within the current phase must not replay the phase transition');
  assert.equal(logoChoices()[1].getAttribute('aria-pressed'), 'true');
  assert.equal(logoChoices()[0].getAttribute('aria-pressed'), 'false');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]),
    'Choosing a different logo must not modify the basket before saving');
  window.document.querySelector('[data-action="change-logo"]').click();
  assert.ok(window.document.querySelector('iframe[title="DTF logo preview"]'),
    'Change logo must open the upload experience');
  assert.equal(window.document.getElementById('continue').disabled, true,
    'A replacement must not be saved before a new logo is ready');
  const replacementFrame = window.document.querySelector('iframe[title="DTF logo preview"]');
  replacementFrame.contentDocument.open();
  replacementFrame.contentDocument.write(previewMarkup);
  replacementFrame.contentDocument.close();
  replacementFrame.dispatchEvent(new window.Event('load'));
  const replacementInput = replacementFrame.contentDocument.getElementById('file');
  Object.defineProperty(replacementInput, 'files', {value: [new window.File(['new'], 'new-logo.png', {type: 'image/png'})], configurable: true});
  replacementInput.dispatchEvent(new replacementFrame.contentWindow.Event('change', {bubbles: true}));
  assert.equal(window.document.getElementById('continue').disabled, true);
  replacementFrame.contentDocument.getElementById('stage').hidden = false;
  replacementFrame.contentDocument.getElementById('phase').textContent = 'Logo ready';
  replacementFrame.contentDocument.getElementById('status').classList.add('success');
  await delay(0);
  assert.equal(window.document.getElementById('continue').disabled, false,
    'A completed replacement upload must be saveable');
  window.document.querySelector('[data-action="cancel-logo-change"]').click();
  assert.equal(logoChoices()[1].getAttribute('aria-pressed'), 'true',
    'Cancelling a replacement must preserve the chosen logo');
  window.document.getElementById('back').click();
  assert.ok(window.document.querySelector('.bbp-all'), 'Back from the logo editor must return to Items');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]),
    'Reviewing and editing must not change the basket before saving');
  window.document.getElementById('continue').click();
  assert.equal(logoChoices()[1].getAttribute('aria-pressed'), 'true');
  assert.equal(window.document.getElementById('continue').disabled, false,
    'A saved logo must allow the unchanged bundle to be saved');
  assert.doesNotMatch(window.document.getElementById('step-content').textContent, /Review your bundle/);
  window.document.getElementById('continue').click();
  await until(() => {
    const saved = JSON.parse(window.localStorage.getItem('quoteBasket'));
    return saved.length === 1 && saved[0].id === 'saved-bundle' && saved[0].bundlePrice === 49.99;
  }, 'Saving an edit must update the original basket row');
  const updated = JSON.parse(window.localStorage.getItem('quoteBasket'))[0];
  assert.equal(updated.bundleAccent, '#2a9b8f', 'Saving must retain the source card colour for the basket');
  assert.equal(updated.selection.allocations.TEST03[0].quantity, 2);
  assert.equal(updated.logos.length, 1, 'Selecting a different logo must replace, not add');
  assert.equal(updated.logos[0].logo, 'data:image/png;base64,b3RoZXI=');
  window.localStorage.setItem('quoteBasket', JSON.stringify([savedLine]));
  window.document.querySelector('[data-action="close-bundle"]').click();
  const nextCard = window.document.querySelector('.card[data-bundle-id="test-kit"]');
  nextCard.style.setProperty('--card-accent', '#f0c419');
  nextCard.querySelector('.card__mobile-head').style.color = '#1c2434';
  nextCard.classList.add('is-pc-overlay');
  window.BrandedOpenBundle('test-kit', nextCard);
  nextCard.removeAttribute('aria-busy');
  await delay(0);
  assert.equal(window.document.getElementById('orderPopup').classList.contains('active'), false,
    'Closing the PC card while Build is loading must cancel the pending handoff');
  let foldMode;
  window.BundlesFlip = {close: instant => {
    foldMode = instant;
    nextCard.classList.remove('is-pc-overlay');
  }};
  window.BrandedOpenBundle('test-kit', nextCard);
  await until(() => window.document.getElementById('orderPopup').classList.contains('active'), 'Bundle did not open');
  assert.ok(window.document.getElementById('orderPopup').classList.contains('is-card-flow'),
    'The builder must continue inside the existing card backdrop');
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  assert.ok(window.document.getElementById('orderPopup').classList.contains('active'),
    'The PC flow must only close through the X');
  assert.equal(window.document.getElementById('orderPopup').style.getPropertyValue('--bundle-accent'), '#f0c419',
    'Opening a different bundle must replace the previous theme');
  assert.equal(window.document.getElementById('orderPopup').style.getPropertyValue('--bundle-on-accent'), 'rgb(28, 36, 52)',
    'Light bundle colours must retain the card header foreground');
  assert.match(window.document.getElementById('step-content').textContent, /Build your bundle – Choose your items/,
    'Opening the bundle from the catalogue must start at the item editor');
  assert.equal(window.document.getElementById('back').hidden, true);
  assert.equal(window.document.querySelector('[data-action="step"][data-step="0"]'), null,
    'The old Overview must not be reachable from the configurator');
  const reset = () => window.document.querySelector('[data-action="reset-bundle"]');
  assert.ok(reset(), 'Reset must be available on Items');
  const content = window.document.getElementById('step-content');
  const button = (action, attributes = '') => content.querySelector(`[data-action="${action}"]${attributes}`);
  const quantity = () => content.querySelector('[data-quantity="M"]');
  const productChoices = () => [...content.querySelectorAll('.bbp-item-choice')];
  assert.equal(content.querySelector('.bbp-meter').nextElementSibling, content.querySelector('.bbp-item-choices'),
    'Product choices must appear below the allocation bar, not beside the group heading');
  const tabNames = () => [...content.querySelectorAll('.bbp-tab-name')].map(tab => tab.textContent.trim());
  assert.deepEqual(tabNames(), ['Polo shirts', 'Sweatshirts'],
    'Tabs must name only the product types actually included in the bundle');
  assert.match(content.querySelector('#allocation-progress').textContent, /0 \/ 3/,
    'A new bundle must not inherit the basket edit');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]),
    'Starting a new bundle must not change the basket');
  assert.equal(productChoices().length, 1, 'A single included product must still appear as a choice');
  assert.equal(productChoices()[0].getAttribute('aria-pressed'), 'true');
  assert.match(productChoices()[0].textContent, /Test polo/);
  button('increase').click();
  button('increase').click();
  button('colour', '[data-colour="Green"]').click();
  assert.equal(quantity().value, '0');
  button('increase').click();
  assert.match(content.querySelector('.bbp-product-copy h4').textContent, /Test polo/,
    'Completing a group must not advance automatically');
  assert.equal(quantity().value, '1');
  assert.equal(button('increase').disabled, true, 'Plus must be disabled when the group is full');
  const itemsBadge = () => window.document.querySelector('#flow-progress [aria-current="step"] .bbp-step-num');
  assert.equal(itemsBadge().textContent, '2', 'Completing just the first group must not complete Items');
  const unusedSize = content.querySelector('[data-quantity="L"]');
  assert.equal(unusedSize.disabled, true, 'An unselected size must be disabled at the limit');
  assert.ok(unusedSize.closest('.bbp-size').classList.contains('is-unavailable'));
  assert.equal(quantity().disabled, false, 'A selected size must remain editable');
  assert.ok(quantity().closest('.bbp-size').classList.contains('is-selected'));
  quantity().value = '8';
  quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  assert.equal(quantity().value, '1', 'Manual entry must not exceed the group limit');
  const selectedBlack = content.querySelector('[data-action="edit-selection"][data-colour="Black"]');
  assert.ok(selectedBlack, 'The existing Black allocation must be visible and editable');
  selectedBlack.click();
  button('decrease').click();
  assert.equal(quantity().value, '1');
  assert.equal(content.querySelector('[data-quantity="L"]').disabled, false,
    'Freeing one item must re-enable the other sizes');
  assert.equal(content.querySelector('[data-quantity="L"]').closest('.bbp-size').classList.contains('is-unavailable'), false);
  button('colour', '[data-colour="Green"]').click();
  quantity().value = '2';
  quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  assert.match(content.querySelector('.bbp-product-copy h4').textContent, /Test polo/,
    'Manual entry must not advance automatically');
  assert.match(window.document.getElementById('continue').textContent, /Next: Sweatshirts/);
  window.document.getElementById('continue').click();
  assert.match(content.querySelector('.bbp-product-copy h4').textContent, /Test sweatshirt/,
    'The next button must open the next incomplete group');
  quantity().value = '9';
  quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  assert.equal(quantity().value, '2', 'The last group must also enforce its limit');
  assert.equal(itemsBadge().textContent, '✓', 'Items must show the tick before leaving the editor');
  button('decrease').click();
  assert.equal(itemsBadge().textContent, '2', 'Removing a required item must clear the tick immediately');
  button('increase').click();
  assert.equal(itemsBadge().textContent, '✓');
  assert.equal(button('increase').disabled, true);
  assert.ok(reset(), 'Reset must be available on Items');

  window.document.getElementById('continue').click();
  assert.equal(reset(), null, 'Reset must not be shown on the logo screen');
  const frame = content.querySelector('iframe[title="DTF logo preview"]');
  assert.ok(frame, 'The DTF upload animation must be shown in the logo step');
  const dtfDescription = content.querySelector('.bbp-dtf-description');
  assert.ok(dtfDescription, 'The DTF explanation must appear beside the desktop preview');
  assert.match(dtfDescription.textContent, /Direct to Film/);
  assert.match(dtfDescription.textContent, /A modern garment decoration technique that transfers full-colour designs onto fabric using heat and pressure\./);
  assert.deepEqual(Array.from(dtfDescription.querySelectorAll('.bbp-dtf-benefit'), benefit =>
    benefit.textContent.replace(/\s+/g, ' ').trim()), [
    'Vibrant Colours Rich, high-impact prints',
    'Great Detail Perfect for complex logos',
    'Durable & Versatile Long-lasting on cotton, polyester and blends'
  ]);
  assert.equal(dtfDescription.querySelectorAll('.bbp-dtf-benefit svg').length, 3);
  assert.equal(content.querySelector('#notes'), null, 'The old upload and notes must be removed');
  frame.contentDocument.open();
  frame.contentDocument.write(previewMarkup);
  frame.contentDocument.close();
  frame.dispatchEvent(new window.Event('load'));
  const previewDoc = frame.contentDocument;
  const stage = previewDoc.getElementById('stage');
  const upload = previewDoc.getElementById('upload');
  const previewNote = previewDoc.querySelector('.note');
  assert.ok(previewDoc.querySelector('.dtf-visual').contains(stage),
    'The machine preview must be separated from its status and actions');
  assert.ok(previewDoc.querySelector('.dtf-controls').contains(previewDoc.getElementById('actions')));
  assert.equal(previewNote.parentElement, previewDoc.querySelector('.dtf-controls'),
    'The controls and their disclaimer must be available before choosing a file');
  assert.equal(previewDoc.getElementById('phase').textContent, 'Ready to upload');
  assert.match(previewDoc.getElementById('status').textContent, /^0%/);
  assert.equal(previewDoc.getElementById('status').classList.contains('success'), false);
  assert.equal(previewDoc.getElementById('actions').hidden, true,
    'Replay and New logo must not be offered before uploading artwork');
  upload.hidden = true;
  stage.hidden = false;
  await delay(0);
  assert.equal(previewNote.parentElement, previewDoc.querySelector('.dtf-controls'),
    'During animation the disclaimer must follow the right-hand controls');
  stage.hidden = true;
  upload.hidden = false;
  await delay(0);
  assert.equal(previewNote.parentElement, previewDoc.querySelector('.dtf-controls'));
  assert.equal(previewDoc.getElementById('phase').textContent, 'Ready to upload',
    'New logo must restore the honest pre-upload state');
  const file = frame.contentDocument.getElementById('file');
  frame.contentDocument.getElementById('demo').click();
  stage.hidden = false;
  frame.contentDocument.getElementById('phase').textContent = 'Logo ready';
  frame.contentDocument.getElementById('status').classList.add('success');
  await delay(0);
  assert.equal(window.document.getElementById('continue').disabled, true, 'A sample logo must not enable checkout');
  frame.contentDocument.getElementById('status').classList.remove('success');
  frame.contentDocument.getElementById('phase').textContent = '';
  Object.defineProperty(file, 'files', {value: [new window.File(['text'], 'logo.pdf', {type: 'application/pdf'})], configurable: true});
  file.dispatchEvent(new frame.contentWindow.Event('change', {bubbles: true}));
  assert.match(content.querySelector('.bbp-dtf-error').textContent, /Choose a PNG/);
  assert.equal(window.document.getElementById('continue').disabled, true);
  Object.defineProperty(file, 'files', {value: [new window.File(['logo'], 'logo.png', {type: 'image/png'})], configurable: true});
  file.dispatchEvent(new frame.contentWindow.Event('change', {bubbles: true}));
  assert.equal(window.document.getElementById('continue').disabled, true, 'Basket must remain disabled while the animation runs');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]), 'Uploading must not change the basket');
  frame.contentDocument.getElementById('phase').textContent = 'Logo ready';
  frame.contentDocument.getElementById('status').classList.add('success');
  await delay(0);
  assert.equal(window.document.getElementById('continue').disabled, false, 'A completed animation must enable the basket button');
  assert.match(window.document.getElementById('continue').textContent, /Add bundle to basket/);

  window.BrandedQuoteStorage = {
    loadBasket: () => JSON.parse(window.localStorage.getItem('quoteBasket')),
    persistLogo: async () => ({ok: true, logoId: 'test-logo'}),
    refFor: id => `bklogo:${id}`,
    saveBasket: () => ({ok: false})
  };
  const stepStatus = () => window.document.getElementById('step-status').textContent;
  window.document.getElementById('continue').click();
  await until(() => stepStatus().includes('Your browser couldn’t store this bundle'),
    'A failed basket save must say the browser storage is the problem instead of navigating away');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]));

  window.BrandedQuoteStorage.saveBasket = () => ({ok: false, customerMessage: 'The browser could not save this quote locally.'});
  window.document.getElementById('continue').click();
  await until(() => stepStatus().includes('The browser could not save this quote locally.'),
    'The storage layer’s own explanation must be shown when it gives one');

  globalThis.__validateDown = true;
  window.document.getElementById('continue').click();
  await until(() => stepStatus().includes('The bundle service is busy'),
    'An unreachable bundle service must not be reported as a generic save failure', 15000);
  globalThis.__validateDown = false;
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]));

  window.BrandedQuoteStorage.persistLogo = async () => ({
    ok: false, pending: true, logoId: 'test-logo', category: 'file_too_large',
    customerMessage: 'That file is too large to upload. Please try a PNG or JPG version of your logo.'
  });
  window.BrandedQuoteStorage.flushArtwork = async () => true;
  window.BrandedQuoteStorage.saveBasket = entries => {
    window.localStorage.setItem('quoteBasket', JSON.stringify(entries));
    return {ok: true};
  };
  window.document.getElementById('continue').click();
  await until(() => stepStatus().includes('That file is too large to upload'),
    'A failed upload must name its cause and not be treated as a saved logo unless browser storage holds the image');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]));

  let artwork = '';
  let artworkSaved = false;
  window.indexedDB = {
    open() {
      const request = {};
      setTimeout(() => {
        request.result = {
          objectStoreNames: {contains: () => true},
          transaction: () => ({
            objectStore: () => ({
              get: () => {
                const read = {};
                setTimeout(() => {
                  read.result = artworkSaved ? {dataUrl: artwork} : null;
                  read.onsuccess();
                }, 0);
                return read;
              }
            })
          }),
          close() {}
        };
        request.onsuccess();
      }, 0);
      return request;
    }
  };
  window.BrandedQuoteStorage = {
    loadBasket: () => JSON.parse(window.localStorage.getItem('quoteBasket')),
    persistLogo: async data => { artwork = data; return {ok: false, pending: true, logoId: 'test-logo'}; },
    flushArtwork: async () => true,
    refFor: id => `bklogo:${id}`,
    saveBasket: entries => {
      window.localStorage.setItem('quoteBasket', JSON.stringify(entries));
      return {ok: true};
    }
  };
  window.document.getElementById('continue').click();
  await until(() => stepStatus().includes('Your logo couldn’t be uploaded'),
    'Checkout must fail, naming the logo, if the image was not persisted');
  assert.equal(window.localStorage.getItem('quoteBasket'), JSON.stringify([savedLine]));
  artworkSaved = true;
  window.document.getElementById('continue').click();
  await until(() => JSON.parse(window.localStorage.getItem('quoteBasket')).length === 2,
    'Live checkout must work when the upload service fails but the image is verified in browser storage');
  assert.equal(JSON.parse(window.localStorage.getItem('quoteBasket'))[1].logos[0].ref, 'bklogo:test-logo');
  window.localStorage.setItem('quoteBasket', JSON.stringify([savedLine]));
  delete window.BrandedQuoteStorage;

  dom.reconfigure({url: 'http://127.0.0.1:5525/workwear-bundles/'});

  window.document.getElementById('back').click();
  const savedBasket = '[{"lineType":"bundle","id":"saved-bundle"}]';
  window.localStorage.setItem('quoteBasket', savedBasket);
  window.confirm = () => false;
  reset().click();
  assert.match(content.querySelector('#allocation-progress').textContent, /2 \/ 2/, 'Cancelling reset must preserve the draft');
  window.confirm = () => true;
  reset().click();
  assert.match(content.textContent, /Build your bundle – Choose your items/, 'Reset should return to the item editor');
  assert.equal(window.localStorage.getItem('quoteBasket'), savedBasket, 'Reset must not change the saved basket');
  assert.match(content.querySelector('#allocation-progress').textContent, /0 \/ 3/);
  assert.equal(content.querySelector('.bbp-colour-name').textContent, 'Choose a colour');
  assert.equal(content.querySelectorAll('.bbp-swatch[aria-pressed="true"]').length, 0,
    'Reset must clear the chosen colour');
  button('colour', '[data-colour="Black"]').click();
  assert.equal(quantity().value, '0', 'Reset must clear selected sizes');
  quantity().value = '3';
  quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  window.document.getElementById('continue').click();
  button('colour', '[data-colour="Black"]').click();
  quantity().value = '2';
  quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  window.document.getElementById('continue').click();
  const localFrame = content.querySelector('iframe[title="DTF logo preview"]');
  assert.ok(localFrame);
  assert.equal(window.document.getElementById('continue').disabled, true, 'Reset must clear the uploaded logo');
  localFrame.contentDocument.open();
  localFrame.contentDocument.write(previewMarkup);
  localFrame.contentDocument.close();
  localFrame.dispatchEvent(new window.Event('load'));
  const localNote = localFrame.contentDocument.querySelector('.bbp-dtf-local');
  assert.equal(localNote.previousElementSibling, localFrame.contentDocument.querySelector('.note'),
    'Local preview must be inside the uploader immediately after the artwork disclaimer');
  assert.equal(localNote.parentElement, localFrame.contentDocument.querySelector('.dtf-controls'));
  assert.equal(content.querySelector('.bbp-dtf-local'), null, 'The notice must not remain below the iframe');

  window.document.querySelector('[data-action="close-bundle"]').click();
  assert.equal(foldMode, false, 'The builder X must fold the retained card before returning it to its slot');
  window.BrandedOpenBundle('choices-kit');
  await until(() => window.document.getElementById('orderPopup').classList.contains('active'), 'Choices bundle did not open');
  assert.deepEqual(tabNames(), ['Polo / T-shirts', 'Sweatshirts'],
    'A mixed label must appear when both product types are included');
  assert.equal(productChoices().length, 2, 'All real alternatives must be selectable');
  assert.equal(productChoices()[0].getAttribute('aria-pressed'), 'true');
  productChoices()[1].click();
  assert.equal(productChoices()[0].getAttribute('aria-pressed'), 'false');
  assert.equal(productChoices()[1].getAttribute('aria-pressed'), 'true');
  assert.match(content.querySelector('.bbp-product-copy h4').textContent, /Alternative T-shirt/);
  const setQuantity = value => {
    quantity().value = String(value);
    quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  };
  setQuantity(1);
  productChoices()[0].click();
  setQuantity(2);
  content.querySelector('.bbp-tabs [data-group="layers"]').click();
  setQuantity(2);
  content.querySelector('.bbp-tabs [data-group="tops"]').click();
  assert.ok(button('reset-item'), 'The active product must have its own reset');
  assert.equal(button('reset-item').textContent.trim(), 'Reset polo');
  window.confirm = () => false;
  button('reset-item').click();
  assert.equal(quantity().value, '2', 'Cancelling an item reset must keep its quantities');
  window.confirm = () => true;
  button('reset-item').click();
  assert.equal(quantity().value, '0', 'Reset must clear all allocations for the current product');
  assert.equal(button('reset-item').disabled, true, 'An empty product must not offer an active reset');
  productChoices()[1].click();
  assert.equal(quantity().value, '1', 'Reset must preserve alternatives in the same garment group');
  content.querySelector('.bbp-tabs [data-group="layers"]').click();
  assert.equal(quantity().value, '2', 'Reset must preserve the other garment groups');
  assert.equal(window.localStorage.getItem('quoteBasket'), savedBasket, 'Item reset must not change the saved basket');
  window.document.querySelector('[data-action="close-bundle"]').click();
  window.BrandedOpenBundle('actual-kit');
  await until(() => window.document.getElementById('orderPopup').classList.contains('active'), 'Actual bundle did not open');
  assert.deepEqual(tabNames(), ['Polo shirts', 'Sweatshirts', 'Jacket', 'Beanies']);
  window.document.querySelector('[data-action="close-bundle"]').click();
  window.BrandedOpenBundle('fleece-kit');
  await until(() => window.document.getElementById('orderPopup').classList.contains('active'), 'Fleece bundle did not open');
  assert.deepEqual(tabNames(), ['Fleece'], 'A fleece must not be presented as a jacket');
  assert.match(content.querySelector('.bbp-group-copy h4').textContent, /fleece/i);
  Object.defineProperty(window, 'innerWidth', {value: 390, configurable: true});
  quantity().value = '1';
  quantity().dispatchEvent(new window.Event('input', {bubbles: true}));
  window.document.getElementById('continue').click();
  const mobileFrame = content.querySelector('iframe[title="DTF logo preview"]');
  mobileFrame.contentDocument.open();
  mobileFrame.contentDocument.write(previewMarkup);
  mobileFrame.contentDocument.close();
  mobileFrame.dispatchEvent(new window.Event('load'));
  assert.equal(content.querySelector('.bbp-dtf-description'), null, 'The new columns are desktop-only');
  assert.equal(mobileFrame.contentDocument.querySelector('.dtf-controls'), null,
    'The mobile preview must retain its original DOM and sizing behavior');
  assert.equal(mobileFrame.contentDocument.querySelector('.note').parentElement.className, 'card dtf-mode');
});
