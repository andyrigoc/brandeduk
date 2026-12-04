const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, devices} = require(path.join(process.env.TEMP || process.env.TMPDIR, 'bk-pw', 'node_modules', 'playwright'));

const root = path.resolve(__dirname, '..');
const origin = 'http://basket.test';
const line = {
  lineType: 'bundle', id: 'cold-kit', bundleId: 'cold-weather', name: 'Cold Weather Bundle',
  qty: 1, itemCount: 2, bundlePrice: 48.99, bundleAccent: '#2a9b8f',
  thumbs: ['/mobile/img/jacket-photo.png', '/mobile/img/beanies-photo.png'],
  logos: [{filename: 'Screenshot_20261103_222222_FromMail.jpg',
    logo: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="70"><rect width="100" height="70" rx="8" fill="#204b63"/><text x="50" y="42" text-anchor="middle" fill="white" font-size="21">DEMO</text></svg>')}]
};

async function openBasket(page) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/basket' ? '/basket.html' : url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return route.fulfill({status: 404, body: ''});
    }
    return route.fulfill({path: file});
  });
  await page.addInitScript(item => {
    if (location.pathname === '/basket') localStorage.setItem('quoteBasket', JSON.stringify([item]));
  }, line);
  await page.goto(origin + '/basket', {waitUntil: 'load'});
}

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({...devices['iPhone 13'], viewport: {width: 390, height: 844}, deviceScaleFactor: 1});
    await openBasket(page);
    const row = page.locator('.bundle-line');
    await row.waitFor();
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({width, height: 844});
      const m = await row.evaluate(el => {
        const box = s => el.querySelector(s).getBoundingClientRect();
        const title = box('h3'), price = box('.bundle-line__price'), thumb = box('.bundle-line__thumbs img');
        const logo = box('.bundle-shop-card__logo'), edit = box('.bundle-row-edit'), remove = box('.item-row-remove');
        const face = el.querySelector('.bundle-row-edit__face') || el.querySelector('.bundle-row-edit');
        const removeStyle = getComputedStyle(el.querySelector('.item-row-remove'));
        return {accent: getComputedStyle(el).borderLeftColor, titleRight: title.right, priceLeft: price.left,
          titleTop: title.top, priceTop: price.top, thumbWidth: thumb.width, thumbTop: thumb.top, thumbRight: box('.bundle-line__thumbs').right,
          logoLeft: logo.left, logoWidth: logo.width, logoBottom: logo.bottom, editTop: edit.top, editHeight: edit.height,
          faceHeight: face.getBoundingClientRect().height, colour: getComputedStyle(face).backgroundColor,
          removeCentre: remove.left + remove.width / 2, removeTop: remove.top, underline: removeStyle.textDecorationLine,
          weight: Number(removeStyle.fontWeight)};
      });
      assert.equal(m.accent, 'rgb(42, 155, 143)', `Missing saved bundle colour at ${width}px`);
      assert.ok(m.titleRight < m.priceLeft && Math.abs(m.titleTop - m.priceTop) < 3, 'Title and price need separate space on the top row');
      assert.ok(m.thumbTop > m.titleTop && m.thumbWidth <= 40 && m.thumbRight < m.logoLeft && m.logoWidth <= 72,
        'Compact product and logo previews must not overlap');
      assert.ok(m.faceHeight >= 23 && m.faceHeight <= 25 && m.editHeight >= 44,
        `Expected a 24px visible Edit button with a 44px touch target; got ${m.faceHeight}/${m.editHeight}`);
      assert.equal(m.colour, 'rgb(134, 186, 237)');
      assert.ok(m.editTop >= m.logoBottom && m.removeTop >= m.logoBottom &&
        Math.abs(m.removeCentre - m.logoLeft - m.logoWidth / 2) <= 1, 'Remove must sit centred beneath the logo');
      assert.ok(m.underline.includes('underline') && m.weight <= 500, 'Remove must be a lightly underlined secondary action');
    }
    console.log('Mobile Cold Weather Bundle layout passed at 320, 390 and 430px');
    const desktop = await browser.newPage({viewport: {width: 1440, height: 900}});
    await openBasket(desktop);
    const edit = desktop.getByRole('button', {name: 'Edit bundle', exact: true});
    await edit.waitFor();
    assert.equal(await edit.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(134, 186, 237)',
      'Desktop Edit bundle must start with the same Blue Dawn background as mobile');
    await edit.hover();
    const waitForColour = colour => desktop.waitForFunction(expected =>
      getComputedStyle(document.querySelector('.bundle-row-edit')).backgroundColor === expected, colour, {timeout: 3000});
    await waitForColour('rgb(234, 107, 25)');
    await desktop.mouse.move(0, 0);
    await waitForColour('rgb(134, 186, 237)');
    console.log('Desktop Edit bundle: Blue Dawn → orange on hover → Blue Dawn');
  } finally { await browser.close(); }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
