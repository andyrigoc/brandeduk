const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require(path.join(process.env.TEMP || process.env.TMPDIR, 'bk-pw', 'node_modules', 'playwright'));

const root = path.resolve(__dirname, '..');
const origin = 'http://bundle.test';
const bundle = {id: 21, slug: 'cap-kit', name: 'Cap Kit', orderable: true, status: 'active',
  priceExVat: 87.99, totalItemQuantity: 16, components: [{id: 31, styleCode: 'BC025', quantity: 16,
    componentStatus: 'linked', product: {name: 'Authentic 5-panel cap', brand: 'Beechfield', productType: 'Caps'}}]};
const options = Array.from({length: 100}, (_, i) => ({colourName: `Colour ${i + 1}`, sizeName: 'One size',
  skuCode: `BC025-${i}`, image: `${origin}/mobile/img/caps-photo.png`}));

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width: 1920, height: 900}, reducedMotion: 'reduce'});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/bundles') return route.fulfill({json: {totalPages: 1, bundles: [bundle]}});
      if (url.pathname.endsWith('/components/31/options')) return route.fulfill({json: {totalPages: 1, options}});
      if (url.origin !== origin) return route.abort();
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        return route.fulfill({status: 404, body: ''});
      }
      return route.fulfill({path: file});
    });
    await page.goto(origin + '/workwear-bundles/index.html?force=desktop', {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('[data-bundle-id="cap-kit"]');
    await page.evaluate(() => window.BrandedOpenBundle('cap-kit'));
    await page.waitForSelector('.bbp-swatch');
    for (const [width, height] of [[1920, 900], [1280, 720], [1024, 600]]) {
      await page.setViewportSize({width, height});
      const metrics = await page.evaluate(() => {
        const $ = s => document.querySelector(s), box = s => $(s).getBoundingClientRect();
        const first = box('.bbp-swatch');
        return {
          perRow: [...document.querySelectorAll('.bbp-swatch')].filter(s => Math.abs(s.getBoundingClientRect().top - first.top) < 1).length,
          tile: first.width, logo: $('.bbp-size-panel img[alt="Beechfield"]')?.getBoundingClientRect().width || 0,
          readableSize: parseFloat(getComputedStyle([...document.querySelectorAll('.bbp-size > span')]
            .find(span => span.textContent === 'One size')).fontSize),
          minusWidth: box('.bbp-qty button').width, overflow: $('.bbp-product').scrollWidth - $('.bbp-product').clientWidth
        };
      });
      assert.equal(metrics.perRow, 5, `${width}: desktop palette must wrap after five colours`);
      assert.ok(metrics.tile >= 48 && metrics.logo >= 100 && metrics.readableSize >= 18 && metrics.minusWidth >= 40 &&
        metrics.overflow <= 1, `${width}: unusable desktop geometry ${JSON.stringify(metrics)}`);
    }
    const last = page.locator('.bbp-swatch').last();
    const footer = page.locator('#continue');
    const before = await footer.boundingBox();
    const input = page.locator('[data-quantity]');
    await input.fill('1');
    const firstColour = await page.locator('.bbp-swatch[aria-pressed=true]').getAttribute('data-colour');
    await last.click();
    assert.equal(await last.getAttribute('aria-pressed'), 'true');
    assert.ok(Math.abs((await footer.boundingBox()).y - before.y) < 1, 'Scrolling colours must not displace the footer');
    await input.fill('15');
    assert.equal(await page.locator('#flow-progress [aria-current=step] .bbp-step-num').innerText(), '✓');
    assert.match(await page.locator('#selected-lines').innerText(), /One size\s*×\s*15/);
    await page.locator(`#selected-lines [data-colour="${firstColour}"]`).click();
    const visible = await page.locator('.bbp-swatch[aria-pressed=true]').evaluate(button => {
      const bounds = button.getBoundingClientRect();
      const palette = button.closest('.bbp-swatch-row').getBoundingClientRect();
      return bounds.top >= palette.top - 1 && bounds.bottom <= palette.bottom + 1;
    });
    assert.ok(visible, 'Editing a selected line must reveal its colour in the scrollable palette');
    console.log('Desktop bundle Items layout and progress passed');
  } finally { await browser.close(); }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
