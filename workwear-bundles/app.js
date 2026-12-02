import {availability, loadBundles, loadComponentOptions, loadDetail, validateSelection} from '../bundle-configurator/bundle-api.js?v=20261125-same-catalogue';
import {renderFlipCard} from '../bundle-configurator/flip-card.js?v=20261202-mobile-sheet';
import {brandLogo} from './brand-logo.js?v=20261201-pc-uneek';
import {mountBundleFilters} from './filters.js?v=20261201-pc-filter-by';
import {fillOptions, sizesFor, skuKey} from '../bundle-configurator/catalogue.js?v=20261116-printonly';
import '../mobile/js/bundles-flip.js?v=20261202-mobile-sheet';

    const photos = {
  "GD005": "assets/gd005.webp",
  "RX101": "assets/rx101.webp",
  "RG045": "assets/rg045.webp",
  "RX301": "assets/rx301.webp",
  "BC045": "assets/bc045.webp",
  "YK001": "assets/yk001.webp"
};
    const colourFamilies = [
      ['all', 'All'], ['blacks', 'Blacks'], ['greens', 'Greens'], ['blues', 'Blues'],
      ['reds', 'Reds'], ['browns', 'Browns'], ['greys', 'Greys'], ['pinks', 'Pinks'], ['whites', 'Whites'],
    ];
    const coloursPerPage = 18;
    const familyDot = {
      blacks: '#111827', greens: '#36a852', blues: '#2749a8', reds: '#ef2f2f',
      browns: '#914915', greys: '#858585', pinks: '#ef3c8d', whites: '#fff',
    };
    // Preserve the print positions already offered by the desktop T-shirt bundles.
    const printPositions = new Map([
      ['gocustom-1-bundle-24-heavy-cotton-t-shirts-with-free-printing', ['Left Chest']],
      ['gocustom-5-bundle-100-heavy-cotton-t-shirts-with-free-printing', ['Centre Chest', 'Large Back']]
    ]);
    const catalogue = Object.create(null);
    let bundles = [];
    let bundleFilters = null;
    let opening = false;
    let saving = false;

    const stepNames = ['Overview', 'Items', 'Logo', 'Review'];
    const get = id => document.getElementById(id);
    const bundleDrawer = get('orderPopup');
    let popupOpen = false;
    const basketDrawer = get('basket-drawer');
    const stepContent = get('step-content');
    const continueButton = get('continue');
    const drafts = new Map();
    const basket = [];
    let draft;

    const moneyFormatter = new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP'});
    const money = pence => moneyFormatter.format(pence / 100);
    const escape = value => String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
    const pieceCount = bundle => bundle.items.reduce((sum, item) => sum + item.quantity, 0);
    // Same customer-facing names as the mobile catalogue.
    const printOnlyCopy = text => String(text || '')
      .replace(/embroidered/gi, word => (/^[A-Z]/.test(word) ? 'Printed' : 'printed'))
      .replace(/embroidery/gi, word => (/^[A-Z]/.test(word) ? 'Printing' : 'printing'))
      .replace(/\bPrinted\/Printed\b/g, 'Printed')
      .replace(/\bprinted\/printed\b/g, 'printed');
    const artworkAccepted = file => /\.(png|jpe?g|pdf|svg|eps|ai)$/i.test(file.name);

    function price(exVat, incVat) {
      return `<div class="price"><strong>${money(exVat)}</strong> <small>ex VAT</small>
        <span class="vat-included">${money(incVat)} inc VAT</span></div>`;
    }

    function cardPrice(pence) {
      const pounds = (Number(pence) || 0) / 100;
      return `<strong>${moneyFormatter.format(pounds)}</strong> <small class="vat-suffix">ex VAT</small>`;
    }

    function cardImage(code) {
      const product = catalogue[code];
      if (product && product.image) return product.image;
      return photos[code] || '';
    }

    function cardLabel(deal, code) {
      const component = (deal.components || []).find(item => item.code === code);
      if (!component) return code;
      return component.type || component.name || code;
    }

    function familyId(name) {
      const value = String(name || '').toLowerCase();
      if (value.includes('black') || value.includes('charcoal') || value.includes('graphite')) return 'blacks';
      if (value.includes('green') || value.includes('olive') || value.includes('lime')) return 'greens';
      if (value.includes('blue') || value.includes('navy') || value.includes('royal') || value.includes('surf')) return 'blues';
      if (value.includes('red') || value.includes('burgundy') || value.includes('maroon')) return 'reds';
      if (value.includes('brown') || value.includes('chocolate') || value.includes('caramel')) return 'browns';
      if (value.includes('grey') || value.includes('gray') || value.includes('silver')) return 'greys';
      if (value.includes('pink') || value.includes('fuchsia')) return 'pinks';
      if (value.includes('white') || value.includes('ivory') || value.includes('cream')) return 'whites';
      return 'other';
    }

    function photo(code, className = '') {
      const product = catalogue[code] || {};
      const src = product.image || photos[code] || '';
      const alt = product.name || code;
      return src ? `<img class="${className}" src="${escape(src)}" alt="${escape(alt)}"
        width="432" height="432" loading="lazy" decoding="async">` : '';
    }

    function bundlePhotos(bundle) {
      const kind = bundle.items.length === 1 ? 'one' : bundle.items.length === 2 ? 'two' : 'four';
      return `<div class="photo-grid ${kind}" aria-hidden="true">
        ${bundle.items.slice(0, 4).map(item => photo(item.code)).join('')}
      </div>`;
    }

    function inclusion(bundle) {
      const method = bundle.methods.length === 1 ? 'Printing included' : 'Logo included';
      return bundle.freeDelivery ? method + ' · Free delivery' : method;
    }

    function desktopOffer(deal) {
      const byCode = new Map();
      deal.components.forEach(component => {
        const code = component.code || 'Unlinked garment';
        const name = component.name || code;
        if (!catalogue[code] || component.linked) catalogue[code] = {name, short: name, image: component.image, type: component.type || ''};
        const item = byCode.get(code) || {code, quantity: 0};
        item.quantity += component.quantity;
        byCode.set(code, item);
      });
      if (byCode.size === 1 && byCode.has('GD005')) byCode.get('GD005').positions = printPositions.get(deal.slug);
      const items = [...byCode.values()].map(item => {
        const meta = catalogue[item.code] || {};
        item.family = familyOf(meta.name || item.code, meta.type || '');
        return item;
      });
      return {
        deal, id: deal.slug, title: printOnlyCopy(deal.title), items,
        methods: deal.methods, freeDelivery: deal.delivery,
        exVat: deal.price, incVat: Math.round(deal.price * 1.2)
      };
    }

    const groupIcons = {
      polo: '<path d="M8 7 4.5 9.2 6.2 12 8 11v8h8v-8l1.8 1 1.7-2.8L16 7"/><path d="M10 7.2c.4 1.5 1 2.2 2 2.2s1.6-.7 2-2.2"/>',
      hoodie: '<path d="M8 7.5 6 6 4 10l2 1.2V19h12v-7.8L20 10l-2-4-2 1.5"/><path d="M10 7.2c.4 1.4.9 2 2 2s1.6-.6 2-2"/><path d="M9 19v-3h6v3"/>',
      jacket: '<path d="M8 6.5 5 8.5 6.5 12 8.2 11v8h7.6V11L17.5 12 19 8.5 16 6.5"/><path d="M10 6.8c.3 1.3.8 2 2 2s1.7-.7 2-2"/><path d="M12 8.8v10"/>',
      cap: '<path d="M5 13a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1H5z"/><path d="M4 14h16l2.2 1.4c-1.6 1.6-4 1.8-8.2.2"/>',
      tee: '<path d="M8 6.5 4.8 8.8 6.4 11.4 8 10.6V19h8v-8.4l1.6.8 1.6-2.6L16 6.5"/><path d="M10.2 6.6c.4 1.4 1 2.1 1.8 2.1s1.4-.7 1.8-2.1"/>'
    };

    function familyOf(name, type) {
      const text = `${type || ''} ${name || ''}`.toLowerCase();
      if (/hoodie|sweat/.test(text)) return 'layers';
      if (/jacket|softshell|fleece|gilet|body\s?warmer/.test(text)) return 'jacket';
      if (/beanie|\bcaps?\b|\bhat\b|headwear/.test(text)) return 'headwear';
      if (/polo|t-?shirt|\btees?\b/.test(text)) return 'tops';
      return 'solo:' + String(type || name || 'garment').toLowerCase();
    }

    // Alternatives in one family share a single target. When every garment in the
    // family is stamped with the same quantity, that quantity is the target
    // (10 polos + 10 T-shirts = choose 10). Different quantities add up.
    function groupTarget(items) {
      const quantities = items.map(item => item.quantity);
      if (items.length > 1 && quantities.every(qty => qty === quantities[0])) return quantities[0];
      return quantities.reduce((sum, qty) => sum + qty, 0);
    }

    function buildGroups(items) {
      const groups = [];
      items.forEach(item => {
        const meta = catalogue[item.code] || {};
        const key = item.family || familyOf(meta.name || item.code, meta.type || '');
        let group = groups.find(entry => entry.key === key);
        if (!group) {
          group = {key, items: []};
          groups.push(group);
        }
        group.items.push(item);
      });
      groups.forEach(group => { group.target = groupTarget(group.items); });
      return groups;
    }

    function bundlePieceCount(bundle) {
      return buildGroups(bundle.items).reduce((sum, group) => sum + group.target, 0);
    }

    const blackThumbs = new Map();

    function slugifyColourName(value) {
      return String(value || '').trim().toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    }

    function ensureThumb(card, code, url) {
      const selector = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(code) : code;
      const existing = [...card.querySelectorAll(`[data-sku="${selector}"]`)];
      if (existing.length) {
        existing.forEach(img => { img.src = url; });
        return;
      }
      const preview = card.querySelector('.card__face__preview');
      if (!preview) return;
      let box = preview.querySelector('[data-sku-thumbs]');
      if (!box) {
        box = document.createElement('div');
        box.className = 'card__face__thumbs';
        box.setAttribute('data-sku-thumbs', '1');
        preview.insertBefore(box, preview.querySelector('.card__face__title-row'));
      }
      const figure = document.createElement('figure');
      figure.className = 'card__sku-thumb';
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.width = 72;
      img.height = 72;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.dataset.sku = code;
      const caption = document.createElement('figcaption');
      caption.textContent = code;
      figure.append(img, caption);
      box.appendChild(figure);
    }

    function paintSku(code, url) {
      const grid = get('bundle-grid');
      if (!grid || !url) return;
      bundles.forEach(bundle => {
        const codes = Object.keys(bundle.deal.fixed || {});
        if (!codes.includes(code)) return;
        const id = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(bundle.deal.id) : bundle.deal.id;
        const card = grid.querySelector(`[data-bundle-id="${id}"]`);
        if (card) ensureThumb(card, code, url);
      });
    }

    async function hydrateBlackThumbs() {
      const codes = [...new Set(bundles.flatMap(bundle => Object.keys(bundle.deal.fixed || {})))];
      const base = (typeof window.resolveBrandedApiBase === 'function'
        ? window.resolveBrandedApiBase()
        : (window.API_BASE_URL || 'https://api.brandeduk.com')).replace(/\/+$/, '');
      await Promise.all(codes.filter(code => !blackThumbs.has(code)).map(async code => {
        blackThumbs.set(code, '');
        try {
          const response = await fetch(`${base}/api/products/${encodeURIComponent(code)}`);
          if (!response.ok) return;
          const product = await response.json();
          const colours = Array.isArray(product?.colors) ? product.colors : [];
          const black = colours.find(colour => slugifyColourName(colour?.name) === 'black');
          const url = black ? (black.main || black.thumb || black.image || black.image_url || '') : '';
          if (!url) return;
          blackThumbs.set(code, url);
          paintSku(code, url);
        } catch (error) {
          blackThumbs.set(code, '');
        }
      }));
    }

    function visibleBundles() {
      if (!bundleFilters) return bundles;
      return bundles.filter(bundle => bundleFilters.matches(bundle.deal));
    }

    function renderShop() {
      const list = visibleBundles();
      const filtered = list.length !== bundles.length;
      get('bundle-count').textContent = filtered
        ? `${list.length} of ${bundles.length} bundles`
        : `${bundles.length} buildable ${bundles.length === 1 ? 'bundle' : 'bundles'}`;
      get('bundle-grid').innerHTML = list.map((bundle, index) => renderFlipCard(bundle.deal, index, {
        priceHtml: cardPrice,
        imageFor: cardImage,
        labelFor: code => cardLabel(bundle.deal, code),
        brandLogo,
        buildable: Boolean(bundle.deal.orderable && bundle.deal.buildable),
        actionLabel: availability(bundle.deal).label
      })).join('');
      if (window.BundlesFlip && typeof window.BundlesFlip.refresh === 'function') window.BundlesFlip.refresh();
      blackThumbs.forEach((url, code) => { if (url) paintSku(code, url); });
      void hydrateBlackThumbs();
    }

    function createDraft(bundle, variants) {
      const groups = buildGroups(bundle.items);
      return {
        bundle, variants, groups, step: 0,
        activeGroup: groups[0].key,
        activeCode: groups[0].items[0].code,
        selections: Object.fromEntries(bundle.items.map(item => [item.code, []])),
        colours: Object.fromEntries(bundle.items.map(item => [item.code, variants.get(item.code).colours[0]])),
        method: bundle.methods.includes('Print') ? 'Print' : (bundle.methods[0] || 'Print'),
        family: 'all', colourPage: null, colourPages: {}, selectionPage: 0, itemView: 'edit',
        decoration: {},
        logo: null, logoUrl: '', notes: '', fileError: '',
        priceLocked: false,
      };
    }

    async function openBundle(id, card) {
      const entry = bundles.find(item => item.id === id);
      if (!entry || popupOpen || opening) return;
      opening = true;
      card?.setAttribute('aria-busy', 'true');
      get('catalogue-error').textContent = '';
      try {
        const deal = await loadDetail(entry.deal);
        if (availability(deal).state !== 'ready') {
          get('catalogue-error').textContent = 'This bundle is not available to order yet.';
          return;
        }
        if (!drafts.has(id)) {
          const bundle = desktopOffer(deal);
          const variants = new Map(await Promise.all(deal.components.map(async component => {
            const product = {};
            const options = await loadComponentOptions(deal, component);
            fillOptions(product, options.filter(option => option.skuCode));
            if (!product.skus.size) throw new Error('No live variants');
            return [component.code, product];
          })));
          drafts.set(id, createDraft(bundle, variants));
        }
        draft = drafts.get(id);
        renderStep();
        popupOpen = true;
        bundleDrawer.classList.add('active');
        document.body.classList.add('popup-open');
        focusStep();
      } catch {
        get('catalogue-error').textContent = 'We couldn’t load the colours and sizes for this bundle. Please try again.';
      } finally {
        opening = false;
        card?.removeAttribute('aria-busy');
        card?.classList.remove('is-opening');
      }
    }

    function closeBundle() {
      if (saving) return;
      popupOpen = false;
      bundleDrawer.classList.remove('active');
      document.body.classList.remove('popup-open');
    }

    function allocated(code) {
      return draft.selections[code].reduce((sum, line) => sum + line.quantity, 0);
    }

    function allocatedTotal() {
      return draft.bundle.items.reduce((sum, item) => sum + allocated(item.code), 0);
    }

    function quantitiesComplete() {
      if (!draft.groups || !draft.groups.length) return false;
      return draft.groups.every(group => {
        if (groupAllocated(group) !== group.target) return false;
        return group.items.every(item => {
          const product = draft.variants.get(item.code);
          return (draft.selections[item.code] || []).every(line =>
            product.skus.has(skuKey(line.colour, line.size)) &&
            Number.isInteger(line.quantity) && line.quantity > 0);
        });
      });
    }

    function logoComplete() {
      return Boolean(draft.logo) && !draft.fileError;
    }

    function focusStep() {
      stepContent.scrollTop = 0;
      stepContent.querySelector('h3')?.focus({preventScroll: true});
    }

    function goToStep(step) {
      draft.step = step;
      renderStep();
      focusStep();
    }

    const SIZE_RANK = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL', 'ONE SIZE', 'ONESIZE'];
    const tickSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 9.2 17 19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    function sizeRank(size) {
      const compact = String(size || '').toUpperCase().replace(/\s+/g, '');
      const alias = {XXL: '2XL', XXXL: '3XL', XXXXL: '4XL', XXXXXL: '5XL', '2X': '2XL', '3X': '3XL', '4X': '4XL', '5X': '5XL'};
      const key = alias[compact] || compact;
      const index = SIZE_RANK.indexOf(key);
      return index === -1 ? 80 : index;
    }

    function sortSizes(sizes) {
      return [...sizes].sort((a, b) => sizeRank(a) - sizeRank(b) || String(a).localeCompare(String(b)));
    }

    function iconSvg(name) {
      return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${groupIcons[name] || groupIcons.tee}</svg>`;
    }

    function activeGroup() {
      return draft.groups.find(group => group.key === draft.activeGroup) || draft.groups[0];
    }

    function groupFor(code) {
      return draft.groups.find(group => group.items.some(item => item.code === code)) || activeGroup();
    }

    function groupAllocated(group) {
      return group.items.reduce((sum, item) => sum + allocated(item.code), 0);
    }

    function groupProfile(group) {
      const blob = group.items.map(item => {
        const meta = catalogue[item.code] || {};
        return `${meta.type || ''} ${meta.name || ''}`;
      }).join(' ').toLowerCase();
      const hasPolo = /polo/.test(blob);
      const hasTee = /t-?shirt|\btee/.test(blob);
      const hasHoodie = /hoodie/.test(blob);
      const hasSweat = /sweat/.test(blob);
      const hasCap = /\bcap/.test(blob);
      const hasBeanie = /beanie/.test(blob);
      const n = group.target;
      const plural = n === 1 ? '' : 's';
      if (group.key === 'tops') {
        const both = hasPolo && hasTee;
        return {
          icon: hasTee && !hasPolo ? 'tee' : 'polo',
          tab: both ? 'Polo / T-shirts' : hasPolo ? 'Polo shirts' : 'T-shirts',
          heading: both ? `Choose ${n} polo shirt${plural} or T-shirt${plural}` : hasPolo ? `Choose ${n} polo shirt${plural}` : `Choose ${n} T-shirt${plural}`,
          hint: both ? 'All polos, all T-shirts, or a mix of both.' : 'Choose the colour and sizes for this group.',
          one: both ? 'top' : hasPolo ? 'polo' : 'T-shirt',
          many: both ? 'tops' : hasPolo ? 'polos' : 'T-shirts'
        };
      }
      if (group.key === 'layers') {
        const both = hasHoodie && hasSweat;
        return {
          icon: 'hoodie',
          tab: both ? 'Hoodies / Sweatshirts' : hasHoodie ? 'Hoodies' : 'Sweatshirts',
          heading: both ? `Choose ${n} hoodie${plural} or sweatshirt${plural}` : hasHoodie ? `Choose ${n} hoodie${plural}` : `Choose ${n} sweatshirt${plural}`,
          hint: both ? 'All hoodies, all sweatshirts, or a mix of both.' : 'Choose the colour and sizes for this group.',
          one: 'layer',
          many: 'layers'
        };
      }
      if (group.key === 'jacket') {
        return {
          icon: 'jacket',
          tab: n === 1 ? 'Jacket' : 'Jackets',
          heading: `Choose ${n} jacket${plural}`,
          hint: 'Choose the colour and sizes for this jacket.',
          one: 'jacket',
          many: 'jackets'
        };
      }
      if (group.key === 'headwear') {
        const both = hasCap && hasBeanie;
        const beaniesOnly = hasBeanie && !hasCap;
        return {
          icon: 'cap',
          tab: both ? 'Caps / Beanies' : beaniesOnly ? 'Beanies' : 'Caps',
          heading: both ? `Choose ${n} cap${plural} or beanie${plural}` : beaniesOnly ? `Choose ${n} beanie${plural}` : `Choose ${n} cap${plural}`,
          hint: both ? 'All caps, all beanies, or a mix of both.' : 'Choose the colour and sizes for this group.',
          one: beaniesOnly ? 'beanie' : 'cap',
          many: beaniesOnly ? 'beanies' : 'caps'
        };
      }
      const meta = catalogue[group.items[0].code] || {};
      const name = meta.short || meta.name || 'item';
      return {
        icon: 'tee',
        tab: name,
        heading: `Choose ${n} ${name}`,
        hint: 'Choose the colour and sizes.',
        one: 'item',
        many: 'items'
      };
    }

    function openGroup(key, code) {
      const group = draft.groups.find(entry => entry.key === key);
      if (!group) return;
      draft.activeGroup = group.key;
      draft.activeCode = group.items.some(item => item.code === code) ? code : group.items[0].code;
      draft.itemView = 'edit';
      draft.colourPage = null;
      draft.selectionPage = 0;
      renderStep();
      stepContent.querySelector('.bbp-tab[aria-selected="true"]')?.focus({preventScroll: true});
    }

    function renderStep() {
      if (!draft.groups || !draft.groups.length) draft.groups = buildGroups(draft.bundle.items);
      const bundle = draft.bundle;
      bundleDrawer.setAttribute('aria-label', bundle.title);
      bundleDrawer.classList.toggle('is-overview', draft.step === 0);
      get('flow-progress').innerHTML = stepNames.map((name, index) => {
        const complete = index < draft.step;
        const current = index === draft.step;
        const state = current ? ' is-active' : (complete ? ' is-complete' : '');
        const body = `<span class="bbp-step-num">${complete ? '✓' : index + 1}</span><span>${escape(name)}</span>`;
        if (complete) {
          return `<li class="${state.trim()}"><button type="button" class="step-hit" data-action="step" data-step="${index}">${body}</button></li>`;
        }
        return `<li class="${state.trim()}" ${current ? 'aria-current="step"' : ''}>${body}</li>`;
      }).join('');
      const renderers = [renderOverview, renderItems, renderLogo, renderReview];
      stepContent.innerHTML = renderers[draft.step]();
      if (draft.step === 1 && draft.itemView !== 'summary') refreshQuantities();
      refreshFooter();
    }

    function renderOverview() {
      const bundle = draft.bundle;
      const lead = bundle.items[0];
      const image = lead ? photo(lead.code, 'bbp-hero-img') : '';
      const pieces = bundlePieceCount(bundle);
      return `
        <section class="bbp-overview">
          <figure class="bbp-hero">
            ${image || '<span class="bbp-shot-empty" aria-hidden="true"></span>'}
            <figcaption>
              <span class="bbp-kicker">Workwear bundle</span>
              <h3 tabindex="-1">${escape(bundle.title)}</h3>
              <p>Create a custom uniform bundle for your team.</p>
            </figcaption>
          </figure>
          <ul class="bbp-stats">
            ${draft.groups.map(group => {
              const profile = groupProfile(group);
              const names = group.items.map(item => (catalogue[item.code] || {}).short || (catalogue[item.code] || {}).name || item.code);
              const label = names.length === 1 ? names[0] : profile.tab;
              return `<li>${iconSvg(profile.icon)}<span><strong>${group.target}</strong><em>${escape(label)}</em></span></li>`;
            }).join('')}
          </ul>
          <p class="bbp-piece-count">${pieces} item${pieces === 1 ? '' : 's'}</p>
        </section>`;
    }

    function renderItems() {
      if (draft.itemView === 'summary' && quantitiesComplete()) return renderItemsSummary();
      draft.itemView = 'edit';
      return renderItemsEditor();
    }

    function offeredPositions(code) {
      const item = draft.bundle.items.find(entry => entry.code === code);
      return Array.isArray(item && item.positions) ? item.positions : [];
    }

    function colourPageFor(code, colours, selected) {
      const selectedIndex = Math.max(0, colours.findIndex(entry => entry.name === selected));
      const stored = draft.colourPages && draft.colourPages[code];
      if (stored != null) return stored;
      if (draft.colourPage != null && code === draft.activeCode) return draft.colourPage;
      return Math.floor(Math.max(0, selectedIndex) / coloursPerPage);
    }

    function colourPager(code, page, pages) {
      if (pages < 2) return '';
      return `<div class="bundle-pager" role="group" aria-label="Colour pages">
        <button type="button" data-action="previous-colours" data-page="${page - 1}" data-code="${escape(code)}"
          aria-label="Previous colours" ${page === 0 ? 'disabled' : ''}>‹</button>
        <span aria-live="polite">${page + 1} / ${pages}</span>
        <button type="button" data-action="next-colours" data-page="${page + 1}" data-code="${escape(code)}"
          aria-label="Next colours" ${page + 1 === pages ? 'disabled' : ''}>›</button>
      </div>`;
    }

    function updateGroupTabs() {
      if (!draft || !stepContent) return;
      for (const tab of stepContent.querySelectorAll('.bbp-tab')) {
        const group = draft.groups.find(entry => entry.key === tab.dataset.group);
        if (!group) continue;
        const count = groupAllocated(group);
        const done = group.target > 0 && count === group.target;
        const on = group.key === draft.activeGroup;
        const profile = groupProfile(group);
        tab.classList.toggle('is-done', done);
        tab.classList.toggle('is-current', on);
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        const countNode = tab.querySelector('.bbp-tab-count');
        if (countNode) countNode.textContent = count + ' / ' + group.target;
        const fill = tab.querySelector('.bbp-tab-meter > span');
        if (fill) fill.style.width = (group.target ? Math.min(100, (count / group.target) * 100) : 0) + '%';
        const icon = tab.querySelector('.bbp-tab-icon');
        if (icon) icon.innerHTML = done && !on ? tickSvg : iconSvg(profile.icon);
      }
    }

    function renderGroupTabs(current) {
      return `<div class="bbp-tabs" role="tablist" aria-label="Bundle groups">
        ${draft.groups.map(group => {
          const profile = groupProfile(group);
          const count = groupAllocated(group);
          const done = group.target > 0 && count === group.target;
          const on = group.key === current.key;
          const pct = group.target ? Math.min(100, (count / group.target) * 100) : 0;
          return `<button class="bbp-tab${on ? ' is-current' : ''}${done ? ' is-done' : ''}" type="button" role="tab"
            data-action="garment" data-group="${escape(group.key)}" aria-selected="${on}">
            <span class="bbp-tab-main">
              <span class="bbp-tab-icon">${done && !on ? tickSvg : iconSvg(profile.icon)}</span>
              <span class="bbp-tab-name">${escape(profile.tab)}</span>
              <span class="bbp-tab-count">${count} / ${group.target}</span>
            </span>
            <span class="bbp-tab-meter" aria-hidden="true"><span style="width:${pct}%"></span></span>
          </button>`;
        }).join('')}
      </div>`;
    }

    function renderProductCard(item) {
      const code = item.code;
      const product = catalogue[code] || {name: code, short: code};
      const variants = draft.variants.get(code);
      const selected = draft.colours[code];
      const colours = (variants.colours || []).map(name => ({name, image: variants.images.get(name) || ''}));
      const pages = Math.max(1, Math.ceil(colours.length / coloursPerPage));
      const page = Math.max(0, Math.min(colourPageFor(code, colours, selected), pages - 1));
      const pageStart = page * coloursPerPage;
      const shot = selected ? (variants.images.get(selected) || '') : '';
      const sizes = sortSizes(sizesFor(variants, selected));
      const swatches = colours.slice(pageStart, pageStart + coloursPerPage).map(entry => `
        <button class="bbp-swatch${selected === entry.name ? ' is-selected' : ''}" type="button" data-action="colour"
          data-colour="${escape(entry.name)}" data-code="${escape(code)}" aria-pressed="${selected === entry.name}" title="${escape(entry.name)}">
          ${entry.image ? `<img src="${escape(entry.image)}" alt="">` : '<span class="bbp-swatch-empty" aria-hidden="true"></span>'}
        </button>`).join('');
      const sizeHtml = sizes.map(size => {
        const label = escape(size);
        return `<label class="bbp-size"><span>${label}</span><span class="bbp-qty">
          <button type="button" data-action="decrease" data-size="${label}" data-code="${escape(code)}" aria-label="Decrease ${label}">−</button>
          <input type="number" min="0" step="1" inputmode="numeric" data-quantity="${label}" data-code="${escape(code)}" aria-label="${label} quantity" value="0">
          <button type="button" data-action="increase" data-size="${label}" data-code="${escape(code)}" aria-label="Increase ${label}">+</button>
        </span></label>`;
      }).join('') || '<p class="bbp-empty">No sizes for this colour.</p>';
      const linesBlock = code === draft.activeCode
        ? '<div class="selected-lines" id="selected-lines" aria-label="Selected variants"></div>'
        : '';
      return `<article class="bbp-product">
        <figure class="bbp-shot">${shot
          ? `<img src="${escape(shot)}" alt="${escape(product.name + ' in ' + (selected || 'the selected colour'))}">`
          : '<span class="bbp-shot-empty" aria-hidden="true"></span>'}</figure>
        <div class="bbp-product-copy">
          <h4>${escape(product.name)}</h4>
          <p class="bbp-colour-name">${escape(selected || 'Choose a colour')}</p>
          <div class="bbp-swatch-row">
            <div class="bbp-swatches">${swatches || '<p class="bbp-empty">No colours for this garment.</p>'}</div>
            ${colourPager(code, page, pages)}
          </div>
        </div>
        <div class="bbp-sizes">${sizeHtml}</div>
        ${linesBlock}
      </article>`;
    }

    function renderItemsEditor() {
      const group = activeGroup();
      const profile = groupProfile(group);
      const count = groupAllocated(group);
      const left = Math.max(0, group.target - count);
      const exact = group.target > 0 && count === group.target;
      return `
        <section class="bbp-items">
          <div class="bbp-intro">
            <h3 tabindex="-1">Build your bundle – Choose your items</h3>
            <p>Choose products, colours and sizes for each group.</p>
          </div>
          ${renderGroupTabs(group)}
          <div class="bbp-group-copy">
            <h4>${escape(profile.heading)}</h4>
            <p>${escape(profile.hint)}</p>
          </div>
          <div class="bbp-meter${exact ? ' is-exact' : ''}">
            <div class="bbp-meter-track qty-bar" id="quantity-progress" role="progressbar" aria-valuemin="0"
              aria-valuemax="${group.target}" aria-valuenow="${count}" aria-label="Items selected in this group">
              <span class="qty-bar-fill" style="width:${group.target ? (count / group.target) * 100 : 0}%"></span>
            </div>
            <p id="allocation-progress" aria-live="polite">${count} / ${group.target} selected${exact ? ' ✓' : ` · ${left} left`}</p>
          </div>
          <div class="bbp-products">${group.items.map(item => renderProductCard(item)).join('')}</div>
        </section>`;
    }

    function sizeTable(row) {
      const sizes = sortSizes([...row.qty.keys()]);
      if (!sizes.length) return '';
      return `<table class="bbp-size-table">
        <thead><tr>${sizes.map(size => `<th>${escape(size)}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody><tr>${sizes.map(size => `<td>${row.qty.get(size) || '–'}</td>`).join('')}<td>${row.total}</td></tr></tbody>
      </table>`;
    }

    function breakdownArticle(item) {
      const product = catalogue[item.code] || {name: item.code};
      const rows = reviewByColour(item.code);
      if (!rows.length) return '';
      return rows.map(row => {
        const src = colourImage(item.code, row.colour);
        return `<article class="bbp-break">
          <div class="bbp-break-row">
            ${src ? `<img src="${escape(src)}" alt="${escape(row.colour)}">` : '<span class="bbp-shot-empty" aria-hidden="true"></span>'}
            <div><strong>${escape(product.name)}</strong><b>${escape(row.colour)}</b></div>
          </div>
          ${sizeTable(row)}
        </article>`;
      }).join('');
    }

    function renderItemsSummary() {
      const total = bundlePieceCount(draft.bundle);
      const chosen = draft.groups.reduce((sum, group) => sum + groupAllocated(group), 0);
      return `
        <section class="bbp-items">
          <div class="bbp-intro">
            <h3 tabindex="-1">Items – All selected</h3>
            <p>Your bundle is complete. ${chosen} of ${total} items selected.</p>
          </div>
          <div class="bbp-all">
            <div class="bbp-rail">
              ${draft.groups.map(group => {
                const profile = groupProfile(group);
                return `<button class="bbp-rail-item is-done" type="button" data-action="garment" data-group="${escape(group.key)}">
                  <span class="bbp-tick" aria-hidden="true">✓</span>
                  <span>${escape(profile.tab)}</span>
                  <b>${groupAllocated(group)} / ${group.target}</b>
                </button>`;
              }).join('')}
              <p class="bbp-all-count">${chosen} / ${total} items</p>
            </div>
            <div class="bbp-breakdown">
              <h4>Size &amp; colour breakdown</h4>
              ${draft.groups.map(group => group.items.map(item => breakdownArticle(item)).join('')).join('')}
            </div>
          </div>
        </section>`;
    }

    function quantityFor(code, size) {
      const colour = draft.colours[code];
      return (draft.selections[code] || []).find(line => line.colour === colour && line.size === size)?.quantity ?? 0;
    }

    function activeQuantity(size) {
      return quantityFor(draft.activeCode, size);
    }

    function changeQuantity(size, proposed, input, code) {
      code = code || (input && input.dataset.code) || draft.activeCode;
      const colour = draft.colours[code];
      const group = groupFor(code);
      if (!draft.variants.get(code).skus.has(skuKey(colour, size))) return;
      draft.saveError = '';
      const existing = quantityFor(code, size);
      const maximum = group.target - groupAllocated(group) + existing;
      const quantity = Math.min(maximum, Math.max(0, Number.isFinite(proposed) ? Math.trunc(proposed) : 0));
      const otherLines = (draft.selections[code] || []).filter(line => line.colour !== colour || line.size !== size);
      if (quantity > 0) otherLines.push({colour, size, quantity});
      draft.selections[code] = otherLines;
      if (input && input.isConnected && input.value !== '' && quantity !== proposed) input.value = String(quantity);
      draft.activeCode = code;
      draft.activeGroup = group.key;
      draft.itemView = quantitiesComplete() ? 'summary' : 'edit';
      if (draft.itemView === 'summary') renderStep();
      else refreshQuantities(input);
    }

    function refreshQuantities(activeInput) {
      if (!draft || draft.step !== 1 || draft.itemView === 'summary') {
        refreshFooter();
        return;
      }
      const group = activeGroup();
      const count = groupAllocated(group);
      const target = group.target;
      const left = Math.max(0, target - count);
      const exact = target > 0 && count === target;
      const progress = get('quantity-progress');
      if (progress) {
        progress.setAttribute('aria-valuemax', String(target));
        progress.setAttribute('aria-valuenow', String(count));
        progress.classList.toggle('is-exact', exact);
        const fill = progress.querySelector('.qty-bar-fill');
        if (fill) fill.style.width = (target ? (count / target) * 100 : 0) + '%';
      }
      const meter = progress && progress.closest('.bbp-meter');
      if (meter) meter.classList.toggle('is-exact', exact);
      const readout = get('allocation-progress');
      if (readout) readout.textContent = exact ? `${count} / ${target} selected ✓` : `${count} / ${target} selected · ${left} left`;
      updateGroupTabs();
      for (const input of stepContent.querySelectorAll('[data-quantity]')) {
        const size = input.dataset.quantity;
        const code = input.dataset.code || draft.activeCode;
        const quantity = quantityFor(code, size);
        const itemGroup = groupFor(code);
        const remaining = itemGroup.target - groupAllocated(itemGroup);
        input.max = String(quantity + Math.max(0, remaining));
        if (input !== activeInput) input.value = String(quantity);
        const decrease = input.previousElementSibling;
        const increase = input.nextElementSibling;
        if (decrease) decrease.disabled = quantity === 0;
        if (increase) increase.disabled = remaining <= 0;
      }
      const code = draft.activeCode;
      const lines = draft.selections[code] || [];
      draft.selectionPage = Math.max(0, Math.min(draft.selectionPage || 0, Math.max(0, lines.length - 1)));
      const index = lines.length ? draft.selectionPage : 0;
      const line = lines[index];
      const selected = get('selected-lines');
      if (selected) {
        selected.innerHTML = line ? `
          <button class="allocation" type="button" data-action="remove-variant" data-index="${index}" data-code="${escape(code)}"
            aria-label="Remove ${line.quantity} ${escape(line.colour)} ${escape(line.size)}">
            ${escape(line.colour)} · ${escape(line.size)} ×${line.quantity} <span aria-hidden="true">×</span>
          </button>${pager('selections', 'Selected variant pages', index, lines.length)}` : '';
      }
      refreshFooter();
    }

    function chooseGarment(code) {
      const group = draft.groups.find(entry => entry.items.some(item => item.code === code));
      if (!group) return;
      openGroup(group.key, code);
    }

    function chooseColour(colour, code) {
      code = code || draft.activeCode;
      const variants = draft.variants.get(code);
      if (!variants || !variants.colours.includes(colour)) return;
      draft.colours[code] = colour;
      draft.activeCode = code;
      draft.activeGroup = groupFor(code).key;
      renderStep();
      stepContent.querySelector('[data-colour][aria-pressed="true"]')?.focus({preventScroll: true});
    }
    function focusPager(action, alternate) {
      (stepContent.querySelector(`[data-action="${action}"]:not(:disabled)`) ||
        stepContent.querySelector(`[data-action="${alternate}"]:not(:disabled)`))?.focus({preventScroll: true});
    }

    function decorationChosen() {
      return true;
    }

    function pager(key, label, page, pages) {
      if (pages < 2) return '';
      return `<div class="bundle-pager" role="group" aria-label="${label}">
        <button type="button" data-action="previous-${key}" data-page="${page - 1}"
          aria-label="Previous ${key}" ${page === 0 ? 'disabled' : ''}>‹</button>
        <span aria-live="polite">${page + 1} / ${pages}</span>
        <button type="button" data-action="next-${key}" data-page="${page + 1}"
          aria-label="Next ${key}" ${page + 1 === pages ? 'disabled' : ''}>›</button>
      </div>`;
    }

    function clearLogoPreview() {
      if (draft.logoUrl) {
        try { URL.revokeObjectURL(draft.logoUrl); } catch (error) { /* ignore */ }
      }
      draft.logoUrl = '';
    }

    function attachLogo(file) {
      clearLogoPreview();
      draft.logo = file;
      draft.fileError = '';
      const previewable = /^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name);
      if (!previewable || typeof URL.createObjectURL !== 'function') return;
      try { draft.logoUrl = URL.createObjectURL(file); } catch (error) { draft.logoUrl = ''; }
    }

    function renderUpload() {
      ensureLogoPreview();
      const preview = draft.logoUrl
        ? `<img class="logo-preview" src="${escape(draft.logoUrl)}" alt="Preview of ${escape(draft.logo?.name || 'your logo')}">`
        : `<span class="bbp-upload-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V5M8 9l4-4 4 4M5 19h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
      return `
        <div class="upload-zone bbp-upload">
          <input class="visually-hidden" id="logo-file" type="file"
            accept=".png,.jpg,.jpeg,.pdf,.svg,.eps,.ai,image/*,application/pdf" aria-label="Upload your logo">
          ${preview}
          <strong>${draft.logo ? 'Logo added' : 'Upload your logo'}</strong>
          <p>${draft.logo ? escape(draft.logo.name) : 'Drag and drop your file here or choose a file.'}</p>
          <label class="bbp-file" for="logo-file">${draft.logo ? 'Replace file' : 'Choose file'}</label>
          <small>PNG, JPG, PDF, AI or SVG (max 10MB)</small>
          ${draft.logo ? '<button class="text-action" type="button" data-action="remove-logo">Remove logo</button>' : ''}
          <p class="error" role="alert">${escape(draft.fileError)}</p>
        </div>`;
    }

    function renderLogo() {
      const notes = draft.notes.slice(0, 500);
      return `
        <section class="bbp-logo">
          <h3 tabindex="-1">Add your logo</h3>
          <p>Upload your company logo and add any notes for your bundle. One logo is used on the whole bundle.</p>
          ${renderUpload()}
          <label class="bbp-notes" for="notes">Additional notes <span>(optional)</span>
            <textarea id="notes" maxlength="500" placeholder="e.g. logo position, thread colour, or any other notes for your team…">${escape(notes)}</textarea>
            <small id="notes-count">${notes.length} / 500</small>
          </label>
        </section>`;
    }

    function selectionSummary(bundle, selections) {
      return bundle.items.map(item => `
        <section class="review-product">
          <strong>${catalogue[item.code].name} <span class="sku">· ${item.code} · ×${item.quantity}</span></strong>
          <ul class="variant-list">
            ${selections[item.code].map(line => `<li>
              <span>${line.colour} · ${line.size}</span><b>×${line.quantity}</b>
            </li>`).join('')}
          </ul>
        </section>`).join('');
    }

    function ensureLogoPreview() {
      if (!draft || draft.logoUrl || !draft.logo) return;
      const file = draft.logo;
      const previewable = /^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name);
      if (!previewable || typeof URL.createObjectURL !== 'function') return;
      try { draft.logoUrl = URL.createObjectURL(file); } catch (error) { draft.logoUrl = ''; }
    }

    function colourImage(code, colour) {
      const product = draft.variants.get(code);
      if (!product || !product.images || !colour) return '';
      return product.images.get(colour) || '';
    }

    function reviewByColour(code) {
      const groups = new Map();
      (draft.selections[code] || []).forEach(line => {
        const group = groups.get(line.colour) || {colour: line.colour, qty: new Map(), total: 0};
        group.qty.set(line.size, (group.qty.get(line.size) || 0) + line.quantity);
        group.total += line.quantity;
        groups.set(line.colour, group);
      });
      return [...groups.values()];
    }

    function sizeSummary(row) {
      return sortSizes([...row.qty.keys()]).map(size => size + ' ×' + row.qty.get(size)).join(', ');
    }

    function renderReview() {
      ensureLogoPreview();
      const logoName = draft.logo?.name || 'No logo yet';
      return `
        <section class="bbp-review">
          <h3 tabindex="-1">Review your bundle</h3>
          <p>Check your items, sizes, colours and logo before adding to basket.</p>
          ${draft.groups.map(group => {
            const profile = groupProfile(group);
            return `
            <article class="bbp-review-row">
              <span class="bbp-review-icon" aria-hidden="true">${iconSvg(profile.icon)}</span>
              <div>
                <p class="bbp-review-title"><strong>${escape(profile.tab)}</strong> <span>(${group.target})</span></p>
                ${group.items.map(item => {
                  const name = (catalogue[item.code] || {}).name || item.code;
                  const rows = reviewByColour(item.code);
                  if (!rows.length) return `<p class="bbp-review-line"><strong>${escape(name)}</strong> <span>None selected</span></p>`;
                  return rows.map(row => `<p class="bbp-review-line"><strong>${escape(name)} – ${escape(row.colour)}</strong> <span>${escape(sizeSummary(row))}</span></p>`).join('');
                }).join('')}
              </div>
              <button class="text-action" type="button" data-action="edit-garment" data-code="${escape(group.items[0].code)}">Edit</button>
            </article>`;
          }).join('')}
          <article class="bbp-review-row">
            <div>
              <p class="bbp-review-title"><strong>Uploaded logo</strong></p>
              <p class="bbp-review-line">
                ${draft.logoUrl ? `<img class="logo-preview" src="${escape(draft.logoUrl)}" alt="Preview of ${escape(logoName)}">` : ''}
                <span>${escape(logoName)}</span>
              </p>
              ${draft.notes.trim() ? `<p class="review-note">${escape(draft.notes.trim())}</p>` : ''}
            </div>
            <button class="text-action" type="button" data-action="step" data-step="2">Edit</button>
          </article>
        </section>`;
    }

    function missingCopy(group) {
      const left = Math.max(0, group.target - groupAllocated(group));
      const profile = groupProfile(group);
      return `Choose ${left} more ${left === 1 ? profile.one : profile.many}`;
    }

    function nextGroupLabel(group) {
      const start = Math.max(0, draft.groups.findIndex(entry => entry.key === group.key));
      for (let offset = 1; offset <= draft.groups.length; offset += 1) {
        const candidate = draft.groups[(start + offset) % draft.groups.length];
        if (groupAllocated(candidate) !== candidate.target) return groupProfile(candidate).tab;
      }
      return '';
    }

    function refreshFooter() {
      const bundle = draft.bundle;
      const last = draft.step === stepNames.length - 1;
      const pieces = bundlePieceCount(bundle);
      let ready = true;
      let label = 'Build your bundle';
      if (draft.step === 1) {
        const group = activeGroup();
        const groupDone = groupAllocated(group) === group.target;
        const allDone = quantitiesComplete();
        if (draft.itemView === 'summary' || allDone) {
          label = 'Continue to logo';
          ready = allDone;
        } else if (!groupDone) {
          label = missingCopy(group);
          ready = false;
        } else {
          const next = nextGroupLabel(group);
          label = next ? `Next: ${next}` : 'Continue to logo';
          ready = true;
        }
      } else if (draft.step === 2) {
        ready = logoComplete();
        label = ready ? 'Review your bundle' : 'Upload your logo';
      } else if (last) {
        label = saving ? 'Saving…' : (draft.lineId ? 'Save bundle' : 'Add bundle to basket');
        ready = quantitiesComplete() && logoComplete();
      }
      if (!label) label = 'Continue';
      const canGo = ready && !saving;
      continueButton.className = 'bbp-cta' + (canGo ? ' is-ready' : '');
      continueButton.disabled = !canGo;
      continueButton.innerHTML = `${escape(label)}${canGo ? ' <span aria-hidden="true">→</span>' : ''}`;
      const back = get('back');
      if (back) back.hidden = draft.step === 0;
      get('bundle-title').textContent = money(bundle.exVat);
      get('bundle-caption').textContent = `excl. VAT · ${pieces} item${pieces === 1 ? '' : 's'}`;
      get('step-status').textContent = draft.fileError || (saving ? 'Checking your bundle…' : draft.saveError || '');
    }

    function garmentSrc(code) {
      return catalogue[code]?.image || (photos[code] ? '/workwear-bundles/' + photos[code] : '');
    }

    function bundleLines(bundle) {
      return bundle.items.map(item => {
        const lines = (draft.selections[item.code] || []).map(line =>
          line.colour + ' · ' + line.size + ' ×' + line.quantity);
        const placed = Object.entries(draft.decoration[item.code] || {})
          .filter(([, method]) => method)
          .map(([position, method]) => position + ' · ' + method);
        const picks = draft.selections[item.code] || [];
        const detail = lines.concat(placed).join(', ');
        const colourShot = picks[0] ? colourImage(item.code, picks[0].colour) : '';
        return {
          quantity: item.quantity,
          label: catalogue[item.code].name,
          detail: detail,
          image: colourShot || garmentSrc(item.code)
        };
      });
    }

    function storeLogo(file) {
      return new Promise(resolve => {
        if (!file) {
          resolve(null);
          return;
        }
        if (!(file instanceof File)) {
          resolve({
            filename: file.name || file.filename || 'Uploaded logo',
            logoId: file.logoId || '',
            ref: file.ref || file.logo || '',
            logo: file.logo || file.ref || ''
          });
          return;
        }
        const image = /^image\//.test(file.type) || /\.(png|jpe?g|gif|webp)$/i.test(file.name);
        if (!image) {
          resolve({ filename: file.name, logoId: '', ref: '' });
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => resolve({ filename: file.name, logoId: '', ref: '' });
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const storage = window.BrandedQuoteStorage;
          if (!storage || typeof storage.persistLogo !== 'function' || dataUrl.indexOf('data:image') !== 0) {
            resolve({ filename: file.name, logoId: '', ref: '' });
            return;
          }
          storage.persistLogo(dataUrl, file.name).then(result => {
            const logoId = result && result.logoId ? result.logoId : '';
            resolve({
              filename: file.name,
              logoId: logoId,
              ref: logoId && storage.refFor ? storage.refFor(logoId) : ''
            });
          }).catch(() => resolve({ filename: file.name, logoId: '', ref: '' }));
        };
        reader.readAsDataURL(file);
      });
    }

    function readQuoteBasket() {
      try {
        if (window.BrandedQuoteStorage && typeof window.BrandedQuoteStorage.loadBasket === 'function') {
          const stored = window.BrandedQuoteStorage.loadBasket();
          return Array.isArray(stored) ? stored : [];
        }
        const parsed = JSON.parse(localStorage.getItem('quoteBasket') || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        return [];
      }
    }

    function writeQuoteBasket(next) {
      if (window.BrandedQuoteStorage && typeof window.BrandedQuoteStorage.saveBasket === 'function') {
        window.BrandedQuoteStorage.saveBasket(next);
      } else {
        localStorage.setItem('quoteBasket', JSON.stringify(next));
      }
      try { window.dispatchEvent(new Event('basketUpdated')); } catch (error) { /* ignore */ }
    }

    function refreshRealCount() {
      const node = document.getElementById('basket-count');
      if (node) node.textContent = String(readQuoteBasket().length);
    }

    async function commitBundle() {
      if (saving) return;
      saving = true;
      draft.saveError = '';
      refreshFooter();
      const {bundle, selections, variants} = draft;
      try {
        const remaining = new Map(Object.entries(selections).map(([code, rows]) => [code, rows.map(row => ({...row}))]));
        const check = await validateSelection(bundle.deal, {
          components: bundle.deal.components.map(component => {
            const rows = remaining.get(component.code);
            let needed = component.quantity;
            const picks = [];
            for (const row of rows) {
              const quantity = Math.min(row.quantity, needed);
              if (!quantity) continue;
              picks.push({skuCode: variants.get(component.code).skus.get(skuKey(row.colour, row.size)), quantity});
              row.quantity -= quantity;
              needed -= quantity;
            }
            return {componentId: component.id, selections: picks};
          })
        });
        const hardErrors = check.errors.filter(text =>
          !/not approved|not orderable|no longer available to order|pending.?customization|draft/i.test(String(text))
        );
        if (!check.valid && hardErrors.length) {
          draft.saveError = 'We couldn’t verify your selected colours and sizes. Please check your bundle and try again.';
          return;
        }
        const savedLogo = await storeLogo(draft.logo);
        const logoRecord = savedLogo ? {
          filename: savedLogo.filename,
          logoId: savedLogo.logoId || '',
          ref: savedLogo.ref || '',
          logo: savedLogo.logo || savedLogo.ref || '',
          position: 'bundle',
          positionLabel: 'Bundle logo',
          method: 'dtf',
          included: true,
          unitPrice: 0
        } : null;
        const lines = bundleLines(bundle);
        const quote = readQuoteBasket();
        const entryId = draft.lineId || ('bundle-' + bundle.id + '-' + Date.now());
        const entry = {
          lineType: 'bundle',
          id: entryId,
          name: bundle.title,
          bundleId: bundle.id,
          bundleSlug: bundle.deal.slug,
          bundleNumber: bundle.deal.bundleNumber,
          currency: 'GBP',
          vatExcluded: true,
          price: bundle.exVat / 100,
          bundlePrice: bundle.exVat / 100,
          qty: 1,
          image: lines.find(line => line.image)?.image || '',
          thumbs: lines.map(line => line.image).filter(Boolean),
          itemCount: bundlePieceCount(bundle),
          chosenLines: lines,
          logos: logoRecord ? [logoRecord] : [],
          selection: {
            logo: logoRecord,
            notes: draft.notes.trim(),
            allocations: selections,
            method: 'Print'
          }
        };
        const existing = draft.lineId ? quote.findIndex(item => item && item.id === draft.lineId) : -1;
        if (existing >= 0) quote[existing] = entry;
        else quote.push(entry);
        writeQuoteBasket(quote);
        window.location.href = '/basket#orderSummary';
      } catch {
        draft.saveError = 'We couldn’t save this bundle. Please try again.';
      } finally {
        saving = false;
        refreshFooter();
      }
    }

    function nextStep() {
      if (continueButton.disabled) return;
      if (draft.step === 1 && !quantitiesComplete()) {
        const group = activeGroup();
        if (groupAllocated(group) !== group.target) return;
        const nextLabel = nextGroupLabel(group);
        const next = draft.groups.find(entry => groupProfile(entry).tab === nextLabel && groupAllocated(entry) !== entry.target);
        if (next) {
          openGroup(next.key);
          return;
        }
      }
      if (draft.step < stepNames.length - 1) {
        goToStep(draft.step + 1);
      } else if (quantitiesComplete() && logoComplete()) {
        commitBundle();
      }
    }

    function renderBasket() {
      get('basket-count').textContent = basket.length;
      get('basket-total').innerHTML = price(
        basket.reduce((sum, line) => sum + line.bundle.exVat, 0),
        basket.reduce((sum, line) => sum + line.bundle.incVat, 0),
      );
      get('basket-content').innerHTML = basket.length === 0 ? '<p>Your basket is empty.</p>' : basket.map(line => `
        <article class="basket-line">
          <h3>${line.bundle.title}</h3>
          <p class="caption">${pieceCount(line.bundle)} items · ${line.method} · ${escape(line.logo.name)}</p>
          ${price(line.bundle.exVat, line.bundle.incVat)}
          <details>
            <summary>View configuration</summary>
            <div>${selectionSummary(line.bundle, line.selections)}
              ${line.notes ? `<p class="review-note">${escape(line.notes)}</p>` : ''}
            </div>
          </details>
          <button class="text-action" type="button" data-action="remove-basket" data-id="${line.id}"
            aria-label="Remove ${line.bundle.title}">Remove</button>
        </article>`).join('');
    }

    function openBasket() {
      renderBasket();
      if (!basketDrawer.open) basketDrawer.showModal();
      document.body.classList.add('dialog-open');
    }

    window.BrandedOpenBundle = (id, source) => {
      const card = source && source.closest ? source.closest('.card') : null;
      void openBundle(id, card || undefined);
      return true;
    };

    document.addEventListener('click', event => {
      if (saving && popupOpen && bundleDrawer.contains(event.target)) return;
      const button = event.target.closest('button[data-action]');
      if (!button || button.disabled) return;
      const action = button.dataset.action;
      switch (action) {
        case 'retry-catalogue': void refreshCatalogue(); break;
        case 'close-bundle': closeBundle(); break;
        case 'open-basket': openBasket(); break;
        case 'close-basket': basketDrawer.close(); break;
        case 'continue': nextStep(); break;
        case 'back': if (draft.step > 0) goToStep(draft.step - 1); break;
        case 'step': {
          const step = Number(button.dataset.step);
          if (step >= 0 && step < draft.step) goToStep(step);
          break;
        }
        case 'pick-item':
          if (draft.bundle.items.some(item => item.code === button.dataset.code)) {
            draft.step = 1;
            chooseGarment(button.dataset.code);
            focusStep();
          }
          break;
        case 'garment':
          if (button.dataset.group) openGroup(button.dataset.group, button.dataset.code);
          else chooseGarment(button.dataset.code);
          break;
        case 'edit-garment':
          draft.step = 1;
          chooseGarment(button.dataset.code);
          break;
        case 'colour': chooseColour(button.dataset.colour, button.dataset.code); break;
        case 'family': {
          draft.family = button.dataset.family;
          draft.colourPage = null;
          renderStep();
          stepContent.querySelector('.p2-filter-chip[aria-pressed="true"]')?.focus({preventScroll: true});
          break;
        }
        case 'previous-colours':
        case 'next-colours': {
          const page = Number(button.dataset.page);
          const code = button.dataset.code || draft.activeCode;
          draft.colourPages = draft.colourPages || {};
          draft.colourPages[code] = page;
          draft.colourPage = page;
          draft.activeCode = code;
          renderStep();
          focusPager(action, action === 'next-colours' ? 'previous-colours' : 'next-colours');
          break;
        }
        case 'previous-selections':
        case 'next-selections': {
          draft.selectionPage = Number(button.dataset.page);
          refreshQuantities();
          focusPager(action, action === 'next-selections' ? 'previous-selections' : 'next-selections');
          break;
        }
        case 'position': {
          const code = draft.activeCode;
          const position = button.dataset.position;
          const method = button.dataset.method;
          if (!offeredPositions(code).includes(position)) break;
          if (!draft.bundle.methods.some(entry => entry.toLowerCase() === method.toLowerCase())) break;
          const current = draft.decoration[code] || {};
          current[position] = current[position] === method ? '' : method;
          draft.decoration[code] = current;
          if (!draft.method) draft.method = method;
          renderStep();
          break;
        }
        case 'increase':
        case 'decrease': {
          const size = button.dataset.size;
          const code = button.dataset.code || draft.activeCode;
          draft.activeCode = code;
          changeQuantity(size, quantityFor(code, size) + (action === 'increase' ? 1 : -1), null, code);
          break;
        }
        case 'remove-variant': {
          const code = button.dataset.code || draft.activeCode;
          draft.selections[code].splice(Number(button.dataset.index), 1);
          draft.activeCode = code;
          draft.itemView = 'edit';
          refreshQuantities();
          break;
        }
        case 'next-garment': {
          const next = draft.bundle.items.find(item => allocated(item.code) < item.quantity);
          if (next) chooseGarment(next.code);
          break;
        }
        case 'remove-logo':
          clearLogoPreview();
          draft.logo = null;
          draft.fileError = '';
          renderStep();
          get('logo-file').focus();
          break;
        case 'remove-basket': {
          const index = basket.findIndex(line => line.id === Number(button.dataset.id));
          if (index >= 0) basket.splice(index, 1);
          renderBasket();
          break;
        }
      }
    });

    stepContent.addEventListener('input', event => {
      if (saving) return;
      const input = event.target;
      if (input.matches('[data-quantity]')) {
        changeQuantity(input.dataset.quantity, input.value === '' ? 0 : input.valueAsNumber, input);
      } else if (input.id === 'notes') {
        draft.notes = input.value.slice(0, 500);
        if (input.value !== draft.notes) input.value = draft.notes;
        const count = get('notes-count');
        if (count) count.textContent = draft.notes.length + ' / 500';
      }
    });
    stepContent.addEventListener('change', event => {
      if (saving) return;
      const input = event.target;
      if (input.matches('[data-quantity]')) input.value = quantityFor(input.dataset.code || draft.activeCode, input.dataset.quantity);
      if (input.name === 'method') {
        draft.method = input.value;
        refreshFooter();
      }
      if (input.id === 'logo-file' && input.files.length > 0) {
        const file = input.files[0];
        if (!artworkAccepted(file)) {
          draft.logo = null;
          draft.fileError = 'Choose a PNG, JPG, PDF, SVG, EPS or AI file.';
        } else if (file.size > 10 * 1024 * 1024) {
          draft.logo = null;
          draft.fileError = 'That file is larger than 10MB.';
        } else {
          attachLogo(file);
        }
        renderStep();
      }
    });

    document.addEventListener('keydown', event => {
      const card = event.target.closest('#bundle-grid .card');
      if (!card || popupOpen || !window.BundlesFlip) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (card.classList.contains('active')) window.BundlesFlip.close();
      else window.BundlesFlip.open(card);
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && popupOpen) closeBundle();
    });
    if (basketDrawer) {
      basketDrawer.addEventListener('close', () => {
        if (!popupOpen && !basketDrawer.open) document.body.classList.remove('dialog-open');
      });
    }

    async function resumeBasketEdit() {
      const params = new URLSearchParams(location.search);
      const editId = params.get('edit') || '';
      const bundleKey = params.get('bundle') || '';
      if (!editId && !bundleKey) return;
      const line = readQuoteBasket().find(item =>
        item && item.lineType === 'bundle' &&
        ((editId && item.id === editId) || (!editId && (item.bundleSlug === bundleKey || item.bundleId === bundleKey)))
      );
      if (!line) return;
      const entry = bundles.find(item => item.id === line.bundleSlug || item.id === line.bundleId || item.deal.slug === line.bundleSlug);
      if (!entry) return;
      try {
        await openBundle(entry.id);
      } catch (error) {
        return;
      }
      if (!popupOpen || !draft || draft.bundle.id !== entry.id) return;
      const saved = (line.selection && line.selection.allocations) || {};
      draft.lineId = line.id;
      draft.notes = (line.selection && line.selection.notes) || '';
      if (line.selection && draft.bundle.methods.includes(line.selection.method)) draft.method = line.selection.method;
      draft.selections = Object.fromEntries(draft.bundle.items.map(item => [
        item.code,
        (Array.isArray(saved[item.code]) ? saved[item.code] : []).map(row => ({
          colour: row.colour,
          size: row.size,
          quantity: Number(row.quantity) || 0
        })).filter(row => row.quantity > 0)
      ]));
      const logo = (line.selection && line.selection.logo) || (Array.isArray(line.logos) && line.logos[0]) || null;
      if (logo) {
        const raw = String(logo.logo || logo.ref || '');
        const storage = window.BrandedQuoteStorage;
        let logoUrl = '';
        if (storage && typeof storage.resolveSrc === 'function') logoUrl = storage.resolveSrc(raw, logo.logoId) || '';
        else if (raw.indexOf('bklogo:') !== 0) logoUrl = raw;
        draft.logo = {
          name: logo.filename || logo.name || 'Uploaded logo',
          filename: logo.filename || logo.name || 'Uploaded logo',
          logoId: logo.logoId || '',
          ref: logo.ref || raw,
          logo: raw
        };
        draft.logoUrl = logoUrl;
      }
      if (line.bundlePrice != null && line.bundlePrice !== '') {
        const pence = Math.round(Number(line.bundlePrice) * 100);
        if (Number.isFinite(pence) && pence > 0) {
          draft.bundle.exVat = pence;
          draft.bundle.incVat = Math.round(pence * 1.2);
          draft.priceLocked = true;
        }
      }
      const ready = quantitiesComplete();
      draft.itemView = ready ? 'summary' : 'edit';
      draft.step = ready && draft.logo ? 3 : (ready ? 2 : 1);
      renderStep();
    }

    async function refreshCatalogue() {
      const count = get('bundle-count');
      const grid = get('bundle-grid');
      count.textContent = 'Loading bundles…';
      grid.replaceChildren();
      try {
        bundles = (await loadBundles())
          .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))
          .map(desktopOffer);
        if (!bundleFilters) {
          bundleFilters = mountBundleFilters({
            getDeals: () => bundles.map(bundle => bundle.deal),
            onChange: renderShop
          });
        } else {
          bundleFilters.refresh();
        }
        renderShop();
        await resumeBasketEdit();
      } catch {
        count.textContent = '';
        grid.innerHTML = '<p role="alert">We couldn’t load the bundles. <button class="btn secondary" type="button" data-action="retry-catalogue">Try again</button></p>';
      }
    }

    get('hero-art').innerHTML = ['RG045', 'RX101', 'YK001'].map(code => photo(code)).join('');
    refreshRealCount();
    void refreshCatalogue();
