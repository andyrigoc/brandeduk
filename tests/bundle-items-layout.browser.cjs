const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require(path.join(process.env.TEMP || process.env.TMPDIR, 'bk-pw', 'node_modules', 'playwright'));

const root = path.resolve(__dirname, '..');
const origin = 'http://bundle.test';
const bundle = {id: 21, slug: 'cap-kit', name: '8 Personalised Printed Work T-Shirts with Free Logo', orderable: true, status: 'active',
  priceExVat: 87.99, totalItemQuantity: 16, components: [{id: 31, styleCode: 'BC025', quantity: 16,
    componentStatus: 'linked', product: {name: 'Authentic 5-panel cap', brand: 'Beechfield', productType: 'Caps'}}]};
const options = Array.from({length: 100}, (_, i) => ({colourName: `Colour ${i + 1}`, sizeName: 'One size',
  skuCode: `BC025-${i}`, image: `${origin}/mobile/img/caps-photo.png`}));

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width: 960, height: 800}, reducedMotion: 'reduce'});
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
    await page.goto(origin + '/workwear-bundles/index.html', {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('[data-bundle-id="cap-kit"]');
    await page.evaluate(() => window.BrandedOpenBundle('cap-kit'));
    await page.waitForSelector('.card__header');
    for (const width of [960, 1280, 1920]) {
      await page.setViewportSize({width, height: 800});
      const header = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector)?.getBoundingClientRect();
        const title = rect('.card__header__id');
        const price = rect('.card__header__price');
        const basket = rect('.card__basket');
        const close = rect('.card__header__close-btn');
        const closeStyle = getComputedStyle(document.querySelector('.card__header__close-btn'));
        const headerNode = document.querySelector('.card__header');
        const headerStyle = headerNode ? getComputedStyle(headerNode) : null;
        return {title, price, basket, close,
          overlay: Boolean(document.querySelector('.card.is-pc-overlay')),
          grid: headerStyle?.gridTemplateColumns,
          paddingRight: headerStyle?.paddingRight,
          titleOverflow: getComputedStyle(document.querySelector('.card__header__id') || document.body).textOverflow,
          closeDisplay: closeStyle.display,
          closePlaceItems: closeStyle.placeItems,
          closeLineHeight: closeStyle.lineHeight};
      });
      if (header.title && header.price && header.basket?.width > 0 && header.close?.width > 0) {
        assert.ok(header.title.right <= header.price.left - 8,
          `${width}px: long bundle title must not enter the price box`);
        assert.ok(header.price.right <= header.basket.left - 8,
          `${width}px: ex VAT price must not enter the basket box`);
        assert.ok(header.basket.right <= header.close.left,
          `${width}px: basket and close boxes must not overlap`);
      }
      if (header.overlay) {
        assert.ok(header.paddingRight !== '58px',
          `${width}px: open card must reserve a separate right rail for basket and close`);
        assert.ok(header.grid?.includes('minmax'),
          `${width}px: open card title and price must use explicit grid columns`);
        assert.equal(header.closeDisplay, 'grid');
        assert.equal(header.closePlaceItems, 'center');
        assert.equal(header.closeLineHeight, '44px');
      }
    }
    for (const width of [960, 700, 1023, 1024, 1440]) {
      await page.setViewportSize({width, height: 800});
      const layout = await page.evaluate(() => {
        const banner = document.querySelector('.hero__team-banner img').getBoundingClientRect();
        const filters = document.querySelector('.pc-filter-panel').getBoundingClientRect();
        const cards = document.querySelector('#bundle-grid').getBoundingClientRect();
        return {banner: banner.width, sidebar: filters.width, gap: filters.left - banner.right,
          right: filters.right, aligned: Math.abs(filters.top - banner.top) <= 2,
          below: cards.top >= Math.max(filters.bottom, banner.bottom)};
      });
      assert.ok(layout.banner > 0 && layout.sidebar > 0 && layout.gap >= 0 &&
        layout.right <= width && layout.aligned && layout.below,
        `${width}px must show the team banner beside the filter sidebar above the catalogue: ${JSON.stringify(layout)}`);
      assert.equal(await page.getByRole('group', {name: 'Filter by', exact: true}).count(), 0);
    }
    await page.waitForSelector('.bbp-swatch');
    for (const [width, height] of [[960, 800], [1280, 720], [1920, 900]]) {
      await page.setViewportSize({width, height});
      const chrome = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const close = document.querySelector('.bbp-close');
        const closeStyle = getComputedStyle(close);
        const footer = rect('.bbp-footer');
        const price = rect('.bbp-price');
        const actions = rect('.bbp-footer-actions');
        const headerActions = rect('.bbp-header-actions');
        const basket = document.querySelector('.bbp-basket');
        const basketVisible = basket && getComputedStyle(basket).display !== 'none';
        return {
          footerHeight: footer.height,
          closeWidth: rect('.bbp-close').width,
          closeHeight: rect('.bbp-close').height,
          closeDisplay: closeStyle.display,
          closeAlign: closeStyle.alignItems,
          closeJustify: closeStyle.justifyContent,
          overlap: price.right > actions.left,
          headerActionsLeft: headerActions.left,
          basketVisible,
          basket: rect('.bbp-basket'),
          close: rect('.bbp-close'),
          headerActions: rect('.bbp-header-actions')
        };
      });
      assert.ok(chrome.footerHeight >= 54 && chrome.footerHeight <= 74,
        `${width}px: footer must be a compact, gradual 54–74px bar (got ${chrome.footerHeight}px)`);
      assert.deepEqual([chrome.closeWidth, chrome.closeHeight], [44, 44],
        `${width}px: close must use a 44px circular target`);
      assert.equal(chrome.closeDisplay, 'flex');
      assert.equal(chrome.closeAlign, 'center');
      assert.equal(chrome.closeJustify, 'center');
      assert.equal(chrome.overlap, false, `${width}px: price and footer actions must not overlap`);
      if (chrome.basketVisible) {
        assert.ok(chrome.basket.right <= chrome.close.left,
          `${width}px: the basket and close targets must not overlap`);
        assert.ok(chrome.headerActions.right <= width,
          `${width}px: header actions must stay inside the viewport`);
      }
    }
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
