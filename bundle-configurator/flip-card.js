// Shared catalogue card used by the mobile shop and the PC bundles page.
import { brandLogo as brandLogoFor } from '../workwear-bundles/brand-logo.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

const printOnlyCopy = text => String(text || '')
  .replace(/embroidered/gi, word => (/^[A-Z]/.test(word) ? 'Printed' : 'printed'))
  .replace(/embroidery/gi, word => (/^[A-Z]/.test(word) ? 'Printing' : 'printing'))
  .replace(/\bPrinted\/Printed\b/g, 'Printed')
  .replace(/\bprinted\/printed\b/g, 'printed');

const facetList = (deal, key) => {
  const value = deal?.[key];
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
};

export function accentTheme(deal, index) {
  const sectors = new Set(facetList(deal, 'sector'));
  const types = new Set(facetList(deal, 'productType'));
  const features = facetList(deal, 'feature');
  if (sectors.has('construction') || features.includes('high-visibility') || types.has('safety-vests')) return 'construction';
  if (sectors.has('hospitality') || types.has('aprons')) return 'hospitality';
  if (sectors.has('cleaning')) return 'cleaning';
  if (sectors.has('logistics') || types.has('jackets')) return 'logistics';
  return ['construction', 'hospitality', 'cleaning', 'logistics'][index % 4];
}

export function bundleFaceNumber(deal) {
  if (Number(deal.bundleNumber) > 0) return String(deal.bundleNumber);
  const slug = String(deal.slug || deal.id || '');
  const match = slug.match(/(?:^|-)(\d+)(?:-|$)/);
  return match ? match[1] : '';
}

export function bundleSkuCodes(deal) {
  const fixed = Object.keys(deal?.fixed || {});
  if (fixed.length) return fixed;
  return Array.isArray(deal?.codes) ? deal.codes.slice() : [];
}

function garmentQty(deal) {
  const counted = Object.values(deal.fixed || {}).reduce((sum, count) => sum + (Number(count) || 0), 0);
  return Number(deal.qty) || counted || 0;
}

function teamOf(deal, qty) {
  return Number(deal.people) || Number(deal.qty) || qty || 0;
}

export function renderFlipCard(deal, index, hooks) {
  const priceHtml = hooks.priceHtml;
  const imageFor = hooks.imageFor || (() => '');
  const labelFor = hooks.labelFor || (code => code);
  const build = Boolean(hooks.buildable);
  const qty = garmentQty(deal);
  const team = teamOf(deal, qty);
  const theme = accentTheme(deal, index);
  const shownTitle = printOnlyCopy(deal.title);
  const shortTitle = shownTitle.length > 42 ? `${shownTitle.slice(0, 40)}…` : shownTitle;
  const skuCodes = bundleSkuCodes(deal);
  const items = Object.entries(deal.fixed || {});
  const faceQuantities = new Map();
  if (hooks.showFaceItems) items.forEach(([code, count]) => {
    const quantity = Number(count);
    if (!Number.isFinite(quantity) || quantity <= 0) return;
    const label = String(labelFor(code) || code);
    faceQuantities.set(label, (faceQuantities.get(label) || 0) + quantity);
  });
  const faceSummary = [...faceQuantities].map(([label, count]) => `${count} ${label}`).join(', ');
  const thumb = (code, width, height) => {
    const url = imageFor(code);
    if (!url) return '';
    return `<img src="${escape(url)}" alt="" width="${width}" height="${height}" loading="lazy" decoding="async" data-sku="${escape(code)}">`;
  };
  const closedFigures = skuCodes.map(code => {
    const img = thumb(code, 72, 72);
    if (!img) return '';
    return `<figure class="card__sku-thumb">${img}<figcaption>${escape(code)}</figcaption></figure>`;
  }).filter(Boolean).join('');
  const closedThumbs = closedFigures
    ? `<div class="card__face__thumbs" data-sku-thumbs="1">${closedFigures}</div>`
    : '';
  const componentFor = code => (deal.components || []).find(item => item.code === code) || {};
  const brandOf = (component, code) => {
    let brand = component.brand || component.product?.brand || '';
    const image = component.image || component.product?.image || imageFor(code) || '';
    if (!brand && /uneekclothing\.com/i.test(image)) brand = 'Uneek';
    return brand;
  };
  const brandMark = (component, code) => {
    const brand = brandOf(component, code);
    const logo = brandLogoFor(brand) || (typeof hooks.brandLogo === 'function' ? hooks.brandLogo(brand) : '');
    return logo
      ? `<img class="card__bundle-shot__brand" src="${escape(logo)}" alt="${escape(brand)}">`
      : '';
  };
  const shotItems = items.length ? items : skuCodes.map(code => [code, '']);
  const openFigs = shotItems.map(([code, count]) => {
    const img = thumb(code, 320, 400);
    if (!img) return '';
    const component = componentFor(code);
    const name = component.name || labelFor(code);
    const styleCode = component.code || code;
    const kind = component.type && component.type !== name ? component.type : '';
    const detail = [kind, count === '' ? '' : `× ${count}`].filter(Boolean).join(' · ');
    const detailHtml = detail ? `<span class="card__bundle-shot__meta">${escape(detail)}</span>` : '';
    return `<figure class="card__bundle-shot">${img}<figcaption>${brandMark(component, code)}<span class="card__bundle-shot__code">${escape(styleCode)}</span><strong>${escape(name)}</strong>${detailHtml}</figcaption></figure>`;
  }).filter(Boolean).join('');
  const openThumbs = openFigs ? `<div class="card__stats-panel__thumbs">${openFigs}</div>` : '';
  const includedInline = items.length
    ? items.map(([code, count]) => {
        const img = thumb(code, 28, 28);
        return `<li>${img}<span>${escape(labelFor(code))} × ${count}</span></li>`;
      }).join('')
    : `<li><span>${escape((deal.codes || []).join(', ') || 'See bundle details')}</span></li>`;
  const ctaLabel = build ? 'Build Your Bundle' : (hooks.actionLabel || 'Coming soon');
  const ctaDisabled = build ? '' : 'disabled';
  const faceNumber = bundleFaceNumber(deal);
  const faceNumberHtml = faceNumber
    ? `<p class="card__face__number">Bundle n\u00B0 ${escape(faceNumber)}</p>`
    : '';
  const priced = deal.price ? priceHtml(deal.price) : '';
  const headerTitleSource = shownTitle.replace(/\s+with\s+free\b[\s\S]*$/i, '').trim() || shownTitle;
  const headerTitle = headerTitleSource.length > 52 ? `${headerTitleSource.slice(0, 50)}\u2026` : headerTitleSource;
  const lineItems = items.length ? items : shotItems;
  const mobileLines = lineItems.map(([code, count]) => {
    const img = thumb(code, 36, 36);
    const component = componentFor(code);
    const name = component.name || labelFor(code);
    const qtyLabel = count === '' || count == null ? name : `${name} \u00D7 ${count}`;
    const logo = brandMark(component, code);
    return `<li>${img}<span class="card__item-copy">${logo}<span>${escape(qtyLabel)}</span></span></li>`;
  }).join('');
  const heroImg = (skuCodes.length ? skuCodes : lineItems.map(([code]) => code))
    .map(code => thumb(code, 96, 96))
    .find(Boolean) || '';
  const mobileSheet = `<div class="card__mobile-sheet">
      <header class="card__mobile-head">
        <h3 class="card__mobile-title">${escape(headerTitle)}</h3>
        <p class="card__mobile-price">${priced}</p>
      </header>
      <div class="card__mobile-body">
        <div class="card__mobile-hero">
          <div class="card__mobile-shots">${openThumbs || `<div class="card__mobile-photo">${heroImg}</div>`}</div>
          <div class="card__mobile-dots" aria-hidden="true"><span></span></div>
          <div class="card__mobile-stats">
            <div>
              <p class="card__text__heading">Team</p>
              <p class="card__text__middle">Team of ${team}</p>
            </div>
            <div>
              <p class="card__text__heading">Items</p>
              <p class="card__text__middle">${qty} items</p>
            </div>
          </div>
        </div>
        <div class="card__mobile-included">
          <h4>What\u2019s included</h4>
          <h5>${escape(shownTitle)}</h5>
          <ul>${mobileLines}</ul>
        </div>
        <div class="card__mobile-summary">
          <div>
            <p class="card__text__heading">Team</p>
            <p>Team of ${team}</p>
          </div>
          <div>
            <p class="card__text__heading">Items</p>
            <p>${qty} items</p>
          </div>
          <div>
            <p class="card__text__heading">Bundle price</p>
            <p class="card__mobile-sum-price">${priced}</p>
          </div>
          <div>
            <p class="card__text__heading">Logo</p>
            <p class="card__mobile-logo"><i aria-hidden="true">\u2713</i><span>Included</span></p>
          </div>
        </div>
        <button type="button" class="card__request-btn" data-id="${escape(deal.id)}" ${ctaDisabled}>
          <span class="card__request-btn__text-1">${escape(ctaLabel)}</span>
        </button>
        <p class="card__mobile-foot">${qty} garments \u00B7 Team of ${team}</p>
      </div>
    </div>`;

  return `<section class="card theme-${theme}${build ? '' : ' is-blocked'}" data-bundle-id="${escape(deal.id)}" data-can-build="${build ? '1' : '0'}" tabindex="0" aria-expanded="false">
    <div class="card__map">
      <div class="card__map__inner">
        <p class="card__map__title">${escape(shownTitle)}</p>
        <p class="card__map__meta">${priced} · Team of ${team} · ${qty} items</p>
        <ul class="card__map__list">${includedInline}</ul>
      </div>
    </div>
    <section class="card__part card__part-1">
      <div class="card__part__inner">
        ${hooks.showBasketLink ? `<a class="card__basket" href="/basket" aria-label="View basket"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h2l2.4 11h10.8l2-8H6"></path><circle cx="9" cy="19" r="1.5"></circle><circle cx="18" cy="19" r="1.5"></circle></svg></a>` : ''}
        <div class="card__header__close-btn" role="button" tabindex="0" aria-label="Close bundle details">&times;</div>
        <header class="card__header">
          <span class="card__header__id">${escape(shownTitle)}</span>
          <span class="card__header__price">${priced}</span>
        </header>
        <div class="card__stats-panel">
          ${openThumbs}
          <div>
            <p class="card__text__heading">Team</p>
            <p class="card__text__middle">Team of ${team}</p>
            <p class="card__text__heading" style="margin-top:6px">Items</p>
            <p class="card__text__middle">${qty} items</p>
          </div>
        </div>
      </div>
    </section>
    <section class="card__part card__part-2">
      <div class="card__part__side m--back">
        <div class="card__part__inner card__face">
          <div class="card__face__colored-side" aria-hidden="true"></div>
          <div class="card__face__meta">
            <h3 class="card__face__price">${priced}</h3>
            <span class="card__face__team">Team of ${team}</span>
            <span class="card__face__items">${qty} items</span>
            ${faceNumberHtml}
          </div>
          <div class="card__face__preview">
            ${closedThumbs}
            <div class="card__face__rail" aria-hidden="true"><span></span></div>
            <div class="card__face__title-row">
              ${hooks.showFaceItems ? `<span class="card__face__summary">${escape(faceSummary || 'See bundle details')}</span>` : ''}
              <h3 class="card__face__title">${escape(shortTitle)}</h3>
              <span class="card__face__chev" aria-hidden="true">›</span>
            </div>
          </div>
        </div>
      </div>
      <div class="card__part__side m--front">
        <div class="card__sender">
          <h4 class="card__sender__heading">What's included</h4>
          <p class="card__sender__name">${escape(shownTitle)}</p>
          <ul class="card__included-inline">${includedInline}</ul>
        </div>
        <div class="card__from-to">
          <div class="card__from-to__inner">
            <div class="card__text card__text--left">
              <p class="card__text__heading">Team</p>
              <p class="card__text__middle">Team of ${team}</p>
            </div>
            <div class="card__text card__text--right">
              <p class="card__text__heading">Items</p>
              <p class="card__text__middle">${qty} items</p>
            </div>
          </div>
        </div>
        <section class="card__part card__part-3">
          <div class="card__part__side m--back"></div>
          <div class="card__part__side m--front">
            <div class="card__timings">
              <div class="card__timings__inner">
                <div class="card__text card__text--left">
                  <p class="card__text__heading">Bundle price</p>
                  <p class="card__text__middle">${priced}</p>
                </div>
                <div class="card__text card__text--right">
                  <p class="card__text__heading">Logo</p>
                  <p class="card__text__middle">Included</p>
                </div>
              </div>
            </div>
            <div class="card__timer" aria-hidden="true"></div>
            <section class="card__part card__part-4">
              <div class="card__part__side m--back"></div>
              <div class="card__part__side m--front">
                <button type="button" class="card__request-btn" data-id="${escape(deal.id)}" ${ctaDisabled}>
                  <span class="card__request-btn__text-1">${ctaLabel}</span>
                  <span class="card__request-btn__text-2">Start</span>
                </button>
                <p class="card__counter">${qty} garments · Team of ${team}</p>
              </div>
            </section>
          </div>
        </section>
      </div>
    </section>
    ${mobileSheet}
  </section>`;
}
