'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(__dirname, '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2'
};

function serveRepository(req, res) {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
}

const bundle = {
  id: 21, slug: 'logo-kit', name: 'Logo Kit', orderable: true, status: 'active', priceExVat: 44.49, totalItemQuantity: 2,
  components: [{
    id: 31, styleCode: 'TEST01', quantity: 2, componentStatus: 'linked',
    product: {name: 'Test polo', brand: 'Example', productType: 'Polos'}
  }]
};
const svgLogo = (width, height) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#f16700"/></svg>`);
const savedLine = {
  lineType: 'bundle', id: 'saved-bundle', bundleSlug: 'logo-kit',
  selection: {
    allocations: {TEST01: [{colour: 'Black', size: 'M', quantity: 2}]},
    logo: {name: 'logo ico branded.png', logo: svgLogo(600, 600), localOnly: true}
  }
};
const library = [
  {filename: 'northline-construction-official-logo-final.png', url: svgLogo(1800, 650)},
  {filename: 'atlas-fitness-vertical.svg', url: svgLogo(85, 150)}
];

async function main() {
  const {chromium} = require(path.join(process.env.TEMP || process.env.TMPDIR, 'bk-pw', 'node_modules', 'playwright'));
  const server = http.createServer(serveRepository);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width: 1920, height: 900}});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (/\/api\/bundles$/.test(url.pathname)) return route.fulfill({json: {totalPages: 1, bundles: [bundle]}});
      if (/\/api\/bundles\/logo-kit\/validate-selection$/.test(url.pathname)) return route.fulfill({json: {success: true, valid: true}});
      if (/\/api\/bundles\/logo-kit\/components\/31\/options$/.test(url.pathname)) {
        return route.fulfill({json: {totalPages: 1, options: ['M', 'L'].map(size => (
          {colourName: 'Black', sizeName: size, skuCode: 'TEST01BLACK' + size, image: origin + '/missing.png'}))}});
      }
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.addInitScript(([line, logos]) => {
      localStorage.setItem('quoteBasket', JSON.stringify([line]));
      localStorage.setItem('brandeduk-logos', JSON.stringify(logos));
    }, [savedLine, library]);

    await page.goto(origin + '/workwear-bundles/?force=desktop&bundle=logo-kit&edit=saved-bundle', {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('.bbp-all', {timeout: 15000});
    await page.click('#continue');
    await page.waitForSelector('[data-action="select-saved-logo"] img', {timeout: 15000});
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('[data-action="select-saved-logo"] img')];
      return images.length === 3 && images.every(img => img.complete && img.naturalWidth > 0) &&
        !document.querySelector('#step-content.is-phase-entering');
    });
    await page.waitForTimeout(400);
    assert.equal(await page.locator('#flow-progress li').nth(2).getAttribute('class'), 'is-complete',
      'Selecting a saved logo must mark the Logo step complete with a tick');
    assert.equal(await page.locator('#flow-progress li').nth(2).locator('.bbp-step-num').innerText(), '✓');

    const layout = await page.evaluate(() => {
      const rect = element => {
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return {top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height};
      };
      const text = element => element ? element.innerText.replace(/\s+/g, ' ').trim() : null;
      const section = document.querySelector('.bbp-saved-logos');
      return {
        head: text(section.querySelector('.bbp-saved-logo-head')),
        hint: text(section.querySelector('.bbp-saved-logo-hint')),
        upload: text(section.querySelector('.bbp-saved-logo-list [data-action="change-logo"]')),
        cards: [...section.querySelectorAll('[data-action="select-saved-logo"]')].map(card => {
          const preview = card.querySelector('.bbp-saved-logo-image');
          const name = card.querySelector('.bbp-saved-logo-name');
          const status = card.querySelector('.bbp-saved-logo-status');
          return {
            card: rect(card), preview: rect(preview), logo: rect(preview.querySelector('img')),
            name: rect(name), nameText: text(name), status: rect(status), statusText: text(status)
          };
        })
      };
    });

    assert.equal(layout.head, 'Available logos 3 saved logos');
    assert.equal(layout.hint, 'One logo will be used across this bundle.');
    assert.equal(layout.upload, '+ Upload new logo PNG, JPG, SVG', 'Uploading a new logo must be offered as the last card');
    assert.deepEqual(layout.cards.map(card => card.statusText), ['✓ Selected', 'Select logo', 'Select logo']);
    for (const card of layout.cards) {
      const label = card.nameText;
      assert.ok(card.preview.width >= 155 && Math.abs(card.preview.width - card.preview.height) <= 1,
        `${label}: the preview must be a square of at least 155px (got ${card.preview.width}x${card.preview.height})`);
      assert.ok(card.logo.top >= card.preview.top - 0.5 && card.logo.bottom <= card.preview.bottom + 0.5 &&
        card.logo.left >= card.preview.left - 0.5 && card.logo.right <= card.preview.right + 0.5,
        `${label}: the logo must stay inside its preview (preview ${JSON.stringify(card.preview)}, logo ${JSON.stringify(card.logo)})`);
      assert.ok(Math.abs(card.name.top - card.preview.bottom - 12) <= 1,
        `${label}: the file name must sit 12px below the preview (got ${card.name.top - card.preview.bottom}px)`);
      assert.ok(card.name.left >= card.card.left && card.name.right <= card.card.right,
        `${label}: the file name must wrap inside its card`);
      assert.ok(card.status.top - card.name.bottom >= 11,
        `${label}: the status must sit below the file name (got ${card.status.top - card.name.bottom}px)`);
    }
    const statusTops = layout.cards.map(card => Math.round(card.status.top));
    assert.ok(Math.max(...statusTops) - Math.min(...statusTops) <= 1,
      `Statuses must line up across cards (got ${statusTops.join(', ')})`);
    console.log('bundle saved logo layout browser test passed');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
