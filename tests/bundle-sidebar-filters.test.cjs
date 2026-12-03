const assert = require('node:assert/strict');
const test = require('node:test');
const {JSDOM} = require('jsdom');

test('desktop sidebar filters bundles and removable active filters stay in sync', async t => {
  const dom = new JSDOM(`<!doctype html><main class="bundle-page">
    <section class="hero"></section><section id="bundle-list"><div id="bundle-grid"></div></section>
  </main>`, {url: 'https://www.brandeduk.com/workwear-bundles/'});
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {value: dom.window.document, configurable: true});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
    dom.window.close();
  });
  const {mountBundleFilters} = await import('../workwear-bundles/filters.js');
  const deals = [
    {price: 5000, people: 8, sector: ['construction'], productType: ['polos']},
    {price: 8000, people: 8, sector: ['cleaning'], productType: ['polos']},
    {price: 12000, people: 2, sector: ['logistics'], productType: ['jackets']}
  ];
  let changes = 0;
  const filters = mountBundleFilters({getDeals: () => deals, onChange: () => { changes++; }});
  const doc = dom.window.document;
  const panel = doc.querySelector('[aria-label="Bundle filters"]');
  const active = doc.querySelector('[aria-label="Active filters"]');
  assert.ok(panel, 'Desktop filters must be available in the sidebar');
  assert.ok(active, 'Active filters must be shown below the banner');
  assert.equal(panel.querySelector('[aria-label="Close filters"]'), null, 'The filter panel cannot be closed');
  assert.equal(active.querySelector('button[aria-controls="pc-filter-panel"]'), null, 'No button hides the filter panel');
  assert.match(active.textContent, /No active filters/);
  const choice = (id, value) => [...panel.querySelectorAll(`[data-filter-id="${id}"] [data-filter-value]`)]
    .find(button => button.dataset.filterValue === value);
  const industry = panel.querySelector('[data-filter-id="industry"]');
  assert.equal(industry.open, false, 'Filter categories start closed');
  industry.open = true;
  choice('industry', 'Construction').click();
  assert.equal(industry.open, false, 'Choosing a filter closes its options');
  choice('industry', 'Cleaning').click();
  choice('team', '6–10').click();
  assert.deepEqual(deals.map(filters.matches), [true, true, false]);
  assert.match(active.textContent, /Construction/);
  assert.match(active.textContent, /Cleaning/);
  assert.match(active.textContent, /6–10/);
  assert.equal(choice('industry', 'Construction').getAttribute('aria-pressed'), 'true');
  active.querySelector('[aria-label="Remove Construction filter"]').click();
  assert.deepEqual(deals.map(filters.matches), [false, true, false]);
  assert.equal(choice('industry', 'Construction').getAttribute('aria-pressed'), 'false');
  assert.equal(choice('industry', 'Cleaning').getAttribute('aria-pressed'), 'true');
  panel.querySelector('[data-action="reset-filters"]').click();
  assert.deepEqual(deals.map(filters.matches), [true, true, true]);
  assert.match(active.textContent, /No active filters/);
  choice('industry', 'Logistics').click();
  assert.deepEqual(deals.map(filters.matches), [false, false, true]);
  assert.ok(changes >= 6);
});

test('filter panel reports loading and failure until the catalogue is ready', async t => {
  const dom = new JSDOM(`<!doctype html><main class="bundle-page">
    <section class="hero"></section><section id="bundle-list"><div id="bundle-grid"></div></section>
  </main>`, {url: 'https://www.brandeduk.com/workwear-bundles/'});
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {value: dom.window.document, configurable: true});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
    dom.window.close();
  });
  const {mountBundleFilters} = await import('../workwear-bundles/filters.js');
  let status = 'loading';
  const filters = mountBundleFilters({getDeals: () => [], getStatus: () => status, onChange: () => {}});
  const show = dom.window.document.querySelector('.pc-filter-panel__show');
  assert.match(show.textContent, /Loading/);
  assert.equal(show.getAttribute('aria-disabled'), 'true');
  status = 'error';
  filters.refresh();
  assert.match(show.textContent, /unavailable/i);
  assert.equal(show.getAttribute('aria-disabled'), 'true');
  status = 'ready';
  filters.refresh();
  assert.match(show.textContent, /Show 0 bundles/);
  assert.equal(show.getAttribute('aria-disabled'), 'false');
});
