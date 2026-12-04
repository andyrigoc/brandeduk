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
      if (/\/api\/upload-logo$/.test(url.pathname)) return route.fulfill({status: 500, json: {success: false, message: 'Missing upload credentials'}});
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
    await page.click('[data-action="change-logo"]');
    await page.waitForSelector('.bbp-dtf-frame');
    const frame = page.frameLocator('.bbp-dtf-frame');
    await frame.locator('#file').setInputFiles({
      name: 'Northline-logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#f16700"/></svg>`)
    });
    await page.waitForSelector('#continue:not([disabled])', {timeout: 15000});
    await page.waitForSelector('#continue:not([disabled])');
    assert.match(await page.locator('#continue').innerText(), /Add bundle to basket|Save bundle/i);
    await page.click('#continue');
    await page.waitForURL(url => url.pathname === '/basket' && url.hash === '#orderSummary', {timeout: 15000});
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('quoteBasket') || '[]'));
    assert.ok(saved.some(line => line.lineType === 'bundle'), 'A saved bundle must exist in quoteBasket');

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
