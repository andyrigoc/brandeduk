import {availability, loadBundles, loadComponentOptions, loadDetail, validateSelection} from '../bundle-configurator/bundle-api.js?v=20261125-same-catalogue';
import {renderFlipCard} from '../bundle-configurator/flip-card.js?v=20261203-pc-basket';
import {brandLogo} from './brand-logo.js?v=20261201-pc-uneek';
import {mountBundleFilters} from './filters.js?v=20261204-clothing-multi';
import {fillOptions, sizesFor, skuKey} from '../bundle-configurator/catalogue.js?v=20261116-printonly';
import '../mobile/js/bundles-flip.js?v=20261202-pc-travel-grow';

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
    let catalogueStatus = 'loading';
    let opening = false;
    let saving = false;

    const stepNames = ['Overview', 'Items', 'Logo'];
    const get = id => document.getElementById(id);
    const bundleDrawer = get('orderPopup');
    let popupOpen = false;
    const basketDrawer = get('basket-drawer');
    const stepContent = get('step-content');
    const continueButton = get('continue');
    const drafts = new Map();
    const basket = [];
    let draft;
    let renderedPhase = '';
    let phaseTimer = 0;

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
    const artworkAccepted = file => /\.(png|jpe?g|svg|webp|gif)$/i.test(file.name);
    const localPreview = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

    function price(exVat, incVat) {
      return `<div class="price"><strong>${money(exVat)}</strong> <small>ex VAT</small>
        <span class="vat-included">${money(incVat)} inc VAT</span></div>`;
    }

    function cardPrice(pence) {
      const ex = (Number(pence) || 0) / 100;
      let include = false;
      try {
        include = window.brandedukv15 && window.brandedukv15.vat
          ? window.brandedukv15.vat.isOn()
          : localStorage.getItem('brandeduk-vat-mode') === 'on';
      } catch (error) {
        include = false;
      }
      const pounds = include ? ex * 1.2 : ex;
      const suffix = include ? 'inc VAT' : 'ex VAT';
      return `<strong>${moneyFormatter.format(pounds)}</strong> <small class="vat-suffix">${suffix}</small>`;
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
        if (!catalogue[code] || component.linked) catalogue[code] = {
          name, short: name, image: component.image, type: component.type || '', brand: component.brand || ''
        };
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
      const order = {tops: 0, layers: 1, jacket: 2, headwear: 3};
      groups.sort((left, right) => (order[left.key] ?? 4) - (order[right.key] ?? 4));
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
        showFaceItems: true,
        showBasketLink: true,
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
        bundle, variants, groups, step: 1,
        activeGroup: groups[0].key,
        activeCode: groups[0].items[0].code,
        selections: Object.fromEntries(bundle.items.map(item => [item.code, []])),
        colours: Object.fromEntries(bundle.items.map(item => [item.code, variants.get(item.code).colours[0]])),
        method: bundle.methods.includes('Print') ? 'Print' : (bundle.methods[0] || 'Print'),
        family: 'all', itemView: 'edit',
        decoration: {},
        logo: null, logoUrl: '', notes: '', fileError: '', animationComplete: false,
        priceLocked: false,
      };
    }

    async function openBundle(id, card) {
      const entry = bundles.find(item => item.id === id);
      if (!entry || popupOpen || opening) return;
      const desktopCard = card?.classList.contains('is-pc-overlay') || card?.classList.contains('is-pc-sheet');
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
        if (desktopCard && (!card.isConnected || card.getAttribute('aria-busy') !== 'true')) return;
        draft = drafts.get(id);
        if (window.innerWidth >= 700) {
          const sourceCard = card || [...get('bundle-grid').querySelectorAll('[data-bundle-id]')]
            .find(node => node.dataset.bundleId === String(id));
          if (sourceCard) {
            const accent = window.getComputedStyle(sourceCard).getPropertyValue('--card-accent').trim();
            draft.bundleAccent = accent;
            const header = sourceCard.querySelector('.card__mobile-head');
            const foreground = header ? window.getComputedStyle(header).color : '#fff';
            bundleDrawer.style.setProperty('--bundle-accent', accent);
            bundleDrawer.style.setProperty('--bundle-on-accent', foreground);
            bundleDrawer.style.setProperty('--bundle-button-ink',
              sourceCard.classList.contains('theme-construction') ? foreground : accent);
          }
        }
        renderStep(Boolean(card));
        bundleDrawer.classList.toggle('is-card-flow', Boolean(desktopCard));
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
      finishPhaseTransition();
      renderedPhase = '';
      popupOpen = false;
      const cardFlow = bundleDrawer.classList.contains('is-card-flow');
      bundleDrawer.classList.remove('active', 'is-card-flow');
      document.body.classList.remove('popup-open');
      if (cardFlow) window.BundlesFlip?.close(false);
      if (draft && draft.lineId) {
        clearLogoPreview();
        drafts.delete(draft.bundle.id);
      }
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
      return Boolean(draft.logo) && !draft.fileError && draft.animationComplete;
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

    function editingReview() {
      return Boolean(draft && draft.lineId && draft.reviewEdit);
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

    function allocationProgress(count, target) {
      if (count === target) return `${count} / ${target} selected ✓`;
      if (count > target) return `${count} / ${target} selected · ${count - target} over limit`;
      return `${count} / ${target} selected · ${target - count} left`;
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
        const types = new Map();
        group.items.forEach(item => {
          const meta = catalogue[item.code] || {};
          const type = meta.type || meta.name || item.code;
          let profile;
          if (/fleece/i.test(type)) profile = {tab: 'Fleece', one: 'fleece', many: 'fleeces'};
          else if (/softshell/i.test(type)) profile = {tab: 'Softshells', one: 'softshell', many: 'softshells'};
          else if (/gilet|body\s?warmer/i.test(type)) profile = {tab: 'Gilets & Body Warmers', one: 'item', many: 'items'};
          else if (/jacket/i.test(type)) profile = {tab: n === 1 ? 'Jacket' : 'Jackets', one: 'jacket', many: 'jackets'};
          else profile = {tab: type, one: 'item', many: 'items'};
          types.set(profile.tab, profile);
        });
        const profiles = [...types.values()];
        const label = profiles.length === 1 ? profiles[0] : {one: 'item', many: 'items'};
        return {
          icon: 'jacket',
          tab: profiles.map(profile => profile.tab).join(' / '),
          heading: `Choose ${n} ${n === 1 ? label.one : label.many}`,
          hint: 'Choose the colour and sizes for this group.',
          one: label.one,
          many: label.many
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
      const selected = editingReview() && group.items.find(item => draft.selections[item.code].length);
      draft.activeCode = group.items.some(item => item.code === code) ? code : (selected || group.items[0]).code;
      if (editingReview() && draft.itemView === 'summary') {
        const firstLine = draft.selections[draft.activeCode][0];
        if (firstLine) draft.colours[draft.activeCode] = firstLine.colour;
      }
      draft.itemView = 'edit';
      renderStep();
      stepContent.querySelector('.bbp-tab[aria-selected="true"]')?.focus({preventScroll: true});
    }

    function finishPhaseTransition() {
      window.clearTimeout(phaseTimer);
      phaseTimer = 0;
      stepContent.classList.remove('is-phase-entering');
    }

    function renderStep(enteringFromCard = false) {
      if (!draft.groups || !draft.groups.length) draft.groups = buildGroups(draft.bundle.items);
      const bundle = draft.bundle;
      bundleDrawer.setAttribute('aria-label', bundle.title);
      bundleDrawer.classList.toggle('is-overview', draft.step === 0);
      bundleDrawer.classList.toggle('is-items', draft.step === 1);
      get('flow-progress').innerHTML = stepNames.map((name, index) => {
        const complete = index < draft.step || (index === 2 && draft.step === 2 && logoComplete());
        const current = index === draft.step && !complete;
        const state = current ? ' is-active' : (complete ? ' is-complete' : '');
        const body = `<span class="bbp-step-num">${complete ? '✓' : index + 1}</span><span>${escape(name)}</span>`;
        if (complete && index > 0) {
          return `<li class="${state.trim()}"><button type="button" class="step-hit" data-action="step" data-step="${index}">${body}</button></li>`;
        }
        return `<li class="${state.trim()}" ${current ? 'aria-current="step"' : ''}>${body}</li>`;
      }).join('');
      const renderers = [renderItems, renderItems, renderLogo];
      const reset = draft.step === 2 ? '' : '<button class="bbp-reset" type="button" data-action="reset-bundle">Reset bundle</button>';
      const content = `${reset}${renderers[draft.step]()}`;
      const phase = `${bundle.id}:${draft.step}:${draft.itemView}:${draft.step === 1 && draft.itemView !== 'summary' ? draft.activeGroup : ''}`;
      const slide = window.innerWidth >= 700 &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches &&
        (enteringFromCard || (popupOpen && renderedPhase && phase !== renderedPhase));
      finishPhaseTransition();
      stepContent.innerHTML = content;
      renderedPhase = phase;
      if (slide) {
        stepContent.scrollTop = 0;
        // Restart the slide even when another phase was selected mid-transition.
        void stepContent.offsetWidth;
        stepContent.classList.add('is-phase-entering');
        phaseTimer = window.setTimeout(finishPhaseTransition, 500);
      }
      if (draft.step === 2) {
        if (stepContent.querySelector('.bbp-dtf-frame')) bindDtfUpload();
        else bindSavedLogoPreviews();
      }
      if (draft.step === 1 && draft.itemView !== 'summary') refreshQuantities();
      refreshFooter();
    }

    function resetBundle() {
      if (!window.confirm('Reset this bundle? Your selected items, logo and notes will be cleared.')) return;
      const {bundle, variants, lineId, priceLocked, reviewEdit} = draft;
      clearLogoPreview();
      draft = createDraft(bundle, variants);
      draft.colours = Object.fromEntries(bundle.items.map(item => [item.code, '']));
      if (lineId) draft.lineId = lineId;
      draft.priceLocked = priceLocked;
      draft.reviewEdit = reviewEdit;
      drafts.set(bundle.id, draft);
      renderStep();
      focusStep();
    }

    function resetItem() {
      const group = activeGroup();
      const code = draft.activeCode;
      const item = group.items.find(entry => entry.code === code);
      const profile = groupProfile({...group, items: [item]});
      if (!window.confirm(`Reset all colours and sizes for this ${profile.one}? Other items and your logo will be kept.`)) return;
      draft.selections[code] = [];
      draft.saveError = '';
      renderStep();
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
        if (icon && !icon.querySelector('img')) icon.innerHTML = done && !on ? tickSvg : iconSvg(profile.icon);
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
          const thumb = cardImage(group.items[0].code);
          return `<button class="bbp-tab${on ? ' is-current' : ''}${done ? ' is-done' : ''}" type="button" role="tab"
            data-action="garment" data-group="${escape(group.key)}" aria-selected="${on}">
            <span class="bbp-tab-main">
              <span class="bbp-tab-icon">${thumb ? `<img src="${escape(thumb)}" alt="" aria-hidden="true">` : (done && !on ? tickSvg : iconSvg(profile.icon))}</span>
              <span class="bbp-tab-name">${escape(profile.tab)}</span>
              <span class="bbp-tab-count">${count} / ${group.target}</span>
            </span>
            <span class="bbp-tab-meter" aria-hidden="true"><span style="width:${pct}%"></span></span>
          </button>`;
        }).join('')}
      </div>`;
    }

    function renderProductChoices(group) {
      return `<div class="bbp-item-choices" role="group" aria-label="Choose a product">
        ${group.items.map(item => {
          const product = catalogue[item.code] || {name: item.code};
          const selected = item.code === draft.activeCode;
          const image = cardImage(item.code);
          return `<button class="bbp-item-choice${selected ? ' is-selected' : ''}" type="button"
            data-action="garment" data-group="${escape(group.key)}" data-code="${escape(item.code)}"
            aria-pressed="${selected}">
            ${image ? `<img src="${escape(image)}" alt="" aria-hidden="true">` : '<span class="bbp-item-choice-empty" aria-hidden="true"></span>'}
            <span class="bbp-item-choice-name">${escape(product.name)}</span>
            <span class="bbp-item-choice-check" aria-hidden="true">${selected ? tickSvg : ''}</span>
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
      const shot = selected ? (variants.images.get(selected) || product.image || '') : (product.image || '');
      const sizes = sortSizes(sizesFor(variants, selected));
      const desktop = window.innerWidth >= 700;
      const singleSize = desktop && sizes.length === 1;
      const swatches = colours.map(entry => `
        <button class="bbp-swatch${selected === entry.name ? ' is-selected' : ''}" type="button" data-action="colour"
          data-colour="${escape(entry.name)}" data-code="${escape(code)}" aria-pressed="${selected === entry.name}" aria-label="${escape(entry.name)}">
          ${entry.image ? `<img src="${escape(entry.image)}" alt="">` : '<span class="bbp-swatch-empty" aria-hidden="true"></span>'}
        </button>`).join('');
      const sizeHtml = sizes.map(size => {
        const label = escape(size);
        // PC: a <div>, not a <label>. A label passes clicks anywhere in the
        // block on to its first button (minus); only the buttons should react.
        const box = desktop ? 'div' : 'label';
        return `<${box} class="bbp-size">${singleSize ? '<span class="bbp-size-caption">Size</span><span class="bbp-qty-caption">Quantity</span>' : ''}<span class="bbp-size-label">${label}</span><span class="bbp-qty">
          <button type="button" data-action="decrease" data-size="${label}" data-code="${escape(code)}" aria-label="Decrease ${label}">−</button>
          <input type="number" min="0" step="1" inputmode="numeric" data-quantity="${label}" data-code="${escape(code)}"
            aria-label="${label} quantity" value="${quantityFor(code, size)}">
          <button type="button" data-action="increase" data-size="${label}" data-code="${escape(code)}" aria-label="Increase ${label}">+</button>
        </span></${box}>`;
      }).join('') || `<p class="bbp-empty">${selected ? 'No sizes for this colour.' : 'Choose a colour to see sizes.'}</p>`;
      const linesBlock = code === draft.activeCode
        ? '<div class="selected-lines" id="selected-lines" aria-label="Selected variants"></div>'
        : '';
      const brand = product.brand || '';
      const logo = brandLogo(brand);
      const brandMark = brand ? `<div class="bbp-product-brand">${logo
        ? `<img src="${escape(logo)}" alt="${escape(brand)}">` : `<span>${escape(brand)}</span>`}</div>` : '';
      const colourLabel = `<p class="bbp-size-colour">Colour: <strong>${escape(selected || 'Choose a colour')}</strong></p>`;
      return `<article class="bbp-product">
        <div class="bbp-product-main">
          <figure class="bbp-shot">${shot
            ? `<img src="${escape(shot)}" alt="${escape(product.name + ' in ' + (selected || 'the selected colour'))}">`
            : '<span class="bbp-shot-empty" aria-hidden="true"></span>'}</figure>
          <div class="bbp-product-copy">
            ${desktop ? '' : brandMark}
            <h4>${escape(product.name)}</h4>
            <p class="bbp-colour-name">${escape(selected || 'Choose a colour')}</p>
            <div class="bbp-swatch-row">
              <div class="bbp-swatches">${swatches || '<p class="bbp-empty">No colours for this garment.</p>'}</div>
            </div>
          </div>
        </div>
        <span class="bbp-product-divider" aria-hidden="true"></span>
        <aside class="bbp-size-panel">
          <div class="bbp-size-heading">
            ${shot ? `<img src="${escape(shot)}" alt="" aria-hidden="true">` : '<span class="bbp-size-thumb-empty" aria-hidden="true"></span>'}
            ${desktop ? `<div class="bbp-size-title"><strong>${escape(product.name)}</strong>${colourLabel}</div>${brandMark}` : `<strong>${escape(product.name)}</strong>`}
          </div>
          ${desktop ? '' : colourLabel}
          <div class="bbp-sizes">${sizeHtml}</div>
          ${linesBlock}
        </aside>
      </article>`;
    }

    function renderItemsEditor() {
      const group = activeGroup();
      const profile = groupProfile(group);
      const count = groupAllocated(group);
      const exact = group.target > 0 && count === group.target;
      const item = group.items.find(entry => entry.code === draft.activeCode) || group.items[0];
      const itemProfile = groupProfile({...group, items: [item]});
      const desktop = window.innerWidth >= 700;
      const choices = renderProductChoices(group);
      return `
        <section class="bbp-items">
          <div class="bbp-intro">
            <h3 tabindex="-1">Build your bundle – Choose your items</h3>
            <p>Choose products, colours and sizes for each group.</p>
          </div>
          ${renderGroupTabs(group)}
          <div class="bbp-group-panel">
            <div class="bbp-group-header">
              <div class="bbp-group-copy">
                <h4>${escape(profile.heading)}</h4>
                <p>${escape(profile.hint)}</p>
              </div>
              ${desktop ? '' : choices}
            </div>
            <div class="bbp-meter${exact ? ' is-exact' : ''}">
              <div class="bbp-meter-track qty-bar" id="quantity-progress" role="progressbar" aria-valuemin="0"
                aria-valuemax="${group.target}" aria-valuenow="${Math.min(count, group.target)}" aria-label="Items selected in this group">
                <span class="qty-bar-fill" style="width:${group.target ? Math.min(100, (count / group.target) * 100) : 0}%"></span>
              </div>
              <p id="allocation-progress" aria-live="polite">${allocationProgress(count, group.target)}</p>
            </div>
            ${desktop ? choices : ''}
            ${desktop ? `<button type="button" class="bbp-reset-item" data-action="reset-item"${allocated(item.code) ? '' : ' disabled'}>Reset ${escape(itemProfile.one)}</button>` : ''}
            <div class="bbp-products">${renderProductCard(item)}</div>
          </div>
        </section>`;
    }

    function sizeTable(item, row) {
      const desktop = window.innerWidth >= 700;
      const available = desktop ? sizesFor(draft.variants.get(item.code), row.colour) : [];
      const sizes = sortSizes([...new Set([...available, ...row.qty.keys()])]);
      if (!sizes.length) return '';
      if (!desktop) return `<table class="bbp-size-table">
        <thead><tr>${sizes.map(size => `<th${row.qty.has(size) ? '' : ' class="is-unselected"'}>${escape(size)}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody><tr>${sizes.map(size => `<td>${row.qty.get(size) || '–'}</td>`).join('')}<td>${row.total}</td></tr></tbody>
      </table>`;
      const split = sizes.length > 6 ? Math.ceil(sizes.length / 2) : sizes.length;
      const groups = [sizes.slice(0, split), sizes.slice(split)].filter(group => group.length);
      return `<div class="bbp-size-tables">${groups.map((group, index) => {
       const last = index === groups.length - 1;
       return `<table class="bbp-size-table">
         <thead><tr>${group.map(size => `<th${row.qty.has(size) ? ' class="is-selected"' : ''}>${escape(size)}</th>`).join('')}${last ? '<th>Total</th>' : ''}</tr></thead>
         <tbody><tr>${group.map(size => `<td>${row.qty.get(size) || '–'}</td>`).join('')}${last ? `<td>${row.total}</td>` : ''}</tr></tbody>
       </table>`;
      }).join('')}</div>`;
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
          ${sizeTable(item, row)}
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
                const selectedItem = group.items.find(item => draft.selections[item.code].length);
                const selectedColour = selectedItem && draft.selections[selectedItem.code][0].colour;
                const thumbnail = selectedItem && colourImage(selectedItem.code, selectedColour);
                const image = window.innerWidth < 1024 ? '' : `<span class="bbp-rail-thumb">${thumbnail
                  ? `<img src="${escape(thumbnail)}" alt="" aria-hidden="true">`
                  : iconSvg(profile.icon)}</span>`;
                return `<button class="bbp-rail-item is-done" type="button" data-action="garment" data-group="${escape(group.key)}">
                  <span class="bbp-tick" aria-hidden="true">✓</span>
                  ${image}
                  <span>${escape(profile.tab)}</span>
                  <b>${groupAllocated(group)} / ${group.target}</b>
                </button>`;
              }).join('')}
              <p class="bbp-all-count">${window.innerWidth >= 700 ? '<span class="bbp-tick" aria-hidden="true">✓</span>' : ''}${chosen} / ${total} items</p>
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
      const count = groupAllocated(group);
      const existing = quantityFor(code, size);
      const maximum = Math.max(existing, group.target - count + existing);
      const quantity = Math.min(maximum, Math.max(0, Number.isFinite(proposed) ? Math.trunc(proposed) : 0));
      const otherLines = (draft.selections[code] || []).filter(line => line.colour !== colour || line.size !== size);
      if (quantity > 0) otherLines.push({colour, size, quantity});
      draft.selections[code] = otherLines;
      if (input && input.isConnected && input.value !== '' && quantity !== proposed) input.value = String(quantity);
      draft.activeCode = code;
      draft.activeGroup = group.key;
      draft.itemView = 'edit';
      refreshQuantities(input);
    }

    function refreshQuantities(activeInput) {
      if (!draft || draft.step !== 1 || draft.itemView === 'summary') {
        refreshFooter();
        return;
      }
      const group = activeGroup();
      const count = groupAllocated(group);
      const target = group.target;
      const exact = target > 0 && count === target;
      const progress = get('quantity-progress');
      if (progress) {
        progress.setAttribute('aria-valuemax', String(target));
        progress.setAttribute('aria-valuenow', String(Math.min(count, target)));
        progress.classList.toggle('is-exact', exact);
        const fill = progress.querySelector('.qty-bar-fill');
        if (fill) fill.style.width = (target ? Math.min(100, (count / target) * 100) : 0) + '%';
      }
      const meter = progress && progress.closest('.bbp-meter');
      if (meter) meter.classList.toggle('is-exact', exact);
      const readout = get('allocation-progress');
      if (readout) readout.textContent = allocationProgress(count, target);
      updateGroupTabs();
      const resetItemButton = stepContent.querySelector('[data-action="reset-item"]');
      if (resetItemButton) resetItemButton.disabled = allocated(draft.activeCode) === 0;
      for (const input of stepContent.querySelectorAll('[data-quantity]')) {
        const size = input.dataset.quantity;
        const code = input.dataset.code || draft.activeCode;
        const quantity = quantityFor(code, size);
        const itemGroup = groupFor(code);
        const remaining = itemGroup.target - groupAllocated(itemGroup);
        const unavailable = remaining <= 0 && quantity === 0;
        input.max = String(quantity + Math.max(0, remaining));
        if (input !== activeInput) input.value = String(quantity);
        input.disabled = unavailable;
        const sizeControl = input.closest('.bbp-size');
        if (sizeControl) {
          sizeControl.classList.toggle('is-unavailable', unavailable);
          sizeControl.classList.toggle('is-selected', quantity > 0);
        }
        const decrease = input.previousElementSibling;
        const increase = input.nextElementSibling;
        if (decrease) decrease.disabled = quantity === 0;
        if (increase) increase.disabled = remaining <= 0;
      }
      const selected = get('selected-lines');
      if (selected) {
        const desktop = window.innerWidth >= 700;
        const selections = group.items.flatMap(item =>
          (draft.selections[item.code] || [])
            .filter(line => desktop || item.code !== draft.activeCode || line.colour !== draft.colours[draft.activeCode])
            .map(line => ({code: item.code, ...line})));
        selected.innerHTML = selections.length ? `
          <span>${desktop ? 'Selected items' : 'Already selected (click to edit):'}</span>
          ${selections.map(line => `<button class="allocation" type="button" data-action="edit-selection"
            data-code="${escape(line.code)}" data-colour="${escape(line.colour)}">
            <span>${group.items.length > 1 ? `${escape(catalogue[line.code]?.name || line.code)} · ` : ''}${escape(line.colour)} · ${escape(line.size)}</span> <b>×${line.quantity}</b>
          </button>`).join('')}` : '';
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
      const scrollTop = stepContent.querySelector('.bbp-swatch-row')?.scrollTop || 0;
      draft.colours[code] = colour;
      draft.activeCode = code;
      draft.activeGroup = groupFor(code).key;
      renderStep();
      const palette = stepContent.querySelector('.bbp-swatch-row');
      if (palette && scrollTop) palette.scrollTop = scrollTop;
      const swatch = stepContent.querySelector('.bbp-swatch[aria-pressed="true"]');
      swatch?.focus({preventScroll: true});
      if (swatch && palette && palette.scrollHeight > palette.clientHeight) {
        swatch.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
      }
    }
    function decorationChosen() {
      return true;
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
      draft.animationComplete = false;
      const previewable = /^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name);
      if (!previewable || typeof URL.createObjectURL !== 'function') return;
      try { draft.logoUrl = URL.createObjectURL(file); } catch (error) { draft.logoUrl = ''; }
    }

    function logoSource(logo) {
      return String(logo && (logo.logo || logo.ref || logo.url) || '');
    }

    function reusableLogo(raw) {
      const source = logoSource(raw) || (raw && raw.logoId ? `bklogo:${raw.logoId}` : '');
      if (!source) return null;
      return {
        name: raw.filename || raw.name || 'Uploaded logo',
        filename: raw.filename || raw.name || 'Uploaded logo',
        logoId: raw.logoId || (source.startsWith('bklogo:') ? source.slice(7) : ''),
        ref: raw.ref || source,
        logo: source,
        localOnly: Boolean(raw.localOnly)
      };
    }

    function savedLogoChoices(current) {
      let gallery = [];
      try {
        const stored = JSON.parse(localStorage.getItem('brandeduk-logos') || '[]');
        if (Array.isArray(stored)) gallery = stored;
        else console.warn('[bundle] Saved logo gallery is not a list');
      } catch (error) {
        console.warn('[bundle] Could not read saved logo gallery:', error);
      }
      const basketLogos = readQuoteBasket().flatMap(line => line && Array.isArray(line.logos) ? line.logos : []);
      const seen = new Set();
      return [current, ...gallery, ...basketLogos].map(reusableLogo).filter(logo => {
        if (!logo) return false;
        const identity = logo.logoId || logo.logo;
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      });
    }

    function savedLogoPreview(logo) {
      if (!logo) return '';
      const storage = window.BrandedQuoteStorage;
      const src = logoSource(logo);
      return storage && typeof storage.resolveSrc === 'function'
        ? storage.resolveSrc(src, logo.logoId) || ''
        : (/^(https?:|data:image|blob:)/i.test(src) ? src : '');
    }

    function renderLogo() {
      if (editingReview() && draft.savedLogos && draft.savedLogos.length && !draft.logoUploadMode) {
        const count = draft.savedLogos.length;
        return `<section class="bbp-saved-logos">
          <h3 tabindex="-1">Your bundle logo</h3>
          <p>Choose one logo for your bundle.</p>
          <div class="bbp-saved-logo-head"><h4>Available logos</h4><span>${count} saved logo${count === 1 ? '' : 's'}</span></div>
          <div class="bbp-saved-logo-list">${draft.savedLogos.map((logo, index) => {
            const selected = draft.logo === logo;
            const src = savedLogoPreview(logo);
            return `<button type="button" class="bbp-saved-logo${selected ? ' is-selected' : ''}" data-action="select-saved-logo" data-index="${index}" aria-pressed="${selected}">
              <span class="bbp-saved-logo-image">${src ? `<img src="${escape(src)}" alt="">` : '<span>Preview unavailable</span>'}</span>
              <span class="bbp-saved-logo-name">${escape(logo.name)}</span>
              <span class="bbp-saved-logo-status"><span class="bbp-saved-logo-dot" aria-hidden="true">${selected ? '✓' : ''}</span>${selected ? 'Selected' : 'Select logo'}</span>
            </button>`;
          }).join('')}<button type="button" class="bbp-saved-logo bbp-saved-logo-upload" data-action="change-logo">
              <span class="bbp-saved-logo-image" aria-hidden="true">+</span>
              <span class="bbp-saved-logo-name">Upload new logo</span>
              <span class="bbp-saved-logo-status">PNG, JPG, SVG</span>
            </button></div>
          <p class="bbp-saved-logo-hint">One logo will be used across this bundle.</p>
        </section>`;
      }
      const desktop = window.innerWidth >= 700;
      const keepLogo = editingReview() && draft.logoUploadMode
        ? '<button type="button" class="bbp-change-logo" data-action="cancel-logo-change">Keep selected logo</button>'
        : '';
      return `
        <section class="bbp-logo${desktop ? ' bbp-logo-upload' : ''}">
          <h3 class="visually-hidden" tabindex="-1">Upload your logo</h3>
          ${desktop ? `<aside class="bbp-dtf-description">
            <span class="bbp-dtf-badge">DTF Printing</span>
            <h3>DTF Printing</h3>
            <p class="bbp-dtf-subtitle">Direct to Film</p>
            <p class="bbp-dtf-copy">A modern garment decoration technique that transfers full-colour designs onto fabric using heat and pressure.</p>
            <ul class="bbp-dtf-benefits">
              <li class="bbp-dtf-benefit">
                <span class="bbp-dtf-benefit-icon" aria-hidden="true">
                  <svg viewBox="0 0 40 40"><defs><linearGradient id="bbp-dtf-colours" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff341f"/><stop offset=".25" stop-color="#ffdb00"/><stop offset=".5" stop-color="#00d277"/><stop offset=".75" stop-color="#008dff"/><stop offset="1" stop-color="#c000e9"/></linearGradient></defs><path fill="url(#bbp-dtf-colours)" d="M20 3C17 8 7 19 7 25a13 13 0 0 0 26 0C33 19 23 8 20 3Z"/><circle cx="17" cy="27" r="3.2" fill="#fff" opacity=".8"/></svg>
                </span>
                <span><strong>Vibrant Colours</strong> <span>Rich, high-impact prints</span></span>
              </li>
              <li class="bbp-dtf-benefit">
                <span class="bbp-dtf-benefit-icon" aria-hidden="true">
                  <svg viewBox="0 0 40 40" fill="#405e7a"><path d="M20 6 3 12l17 6 17-6-17-6Zm-17 11 17 6 17-6v4l-17 6-17-6v-4Zm0 9 17 6 17-6v4l-17 6L3 30v-4Z"/></svg>
                </span>
                <span><strong>Great Detail</strong> <span>Perfect for complex logos</span></span>
              </li>
              <li class="bbp-dtf-benefit">
                <span class="bbp-dtf-benefit-icon" aria-hidden="true">
                  <svg viewBox="0 0 40 40" fill="none" stroke="#101f3d" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4c4 3 8 4 13 5v10c0 8-5 13-13 17C12 32 7 27 7 19V9c5-1 9-2 13-5Z"/><path d="m14 20 4 4 8-9"/></svg>
                </span>
                <span><strong>Durable &amp; Versatile</strong> <span>Long-lasting on cotton, polyester and blends</span></span>
              </li>
            </ul>
            ${keepLogo}
          </aside>` : keepLogo}
          ${desktop
            ? '<iframe class="bbp-dtf-frame" src="branded-v54-all.html?v=20261205-hoop5" title="Logo preview"></iframe>'
            : '<iframe class="bbp-dtf-frame" src="branded-v54-dtf.html" title="DTF logo preview"></iframe>'}
          ${localPreview() ? '<p class="bbp-dtf-local">Local preview: your logo is saved in this browser only.</p>' : ''}
          <p class="bbp-dtf-error" role="alert">${escape(draft.fileError)}</p>
        </section>`;
    }

    function bindSavedLogoPreviews() {
      const storage = window.BrandedQuoteStorage;
      if (!storage || typeof storage.getQuoteFile !== 'function') return;
      stepContent.querySelectorAll('.bbp-saved-logo').forEach(button => {
        const logo = draft.savedLogos[Number(button.dataset.index)];
        const container = button.querySelector('.bbp-saved-logo-image');
        if (!logo || container.querySelector('img')) return;
        storage.getQuoteFile(logoSource(logo), logo.logoId).then(file => {
          if (!button.isConnected || !file) return;
          if (typeof file === 'string') {
            if (!/^(https?:|data:image|blob:)/i.test(file)) return;
            const image = document.createElement('img');
            image.alt = '';
            image.src = file;
            container.replaceChildren(image);
          } else {
            const reader = new FileReader();
            reader.onload = () => {
              if (!button.isConnected || typeof reader.result !== 'string') return;
              const image = document.createElement('img');
              image.alt = '';
              image.src = reader.result;
              container.replaceChildren(image);
            };
            reader.onerror = () => console.warn('[bundle] Could not read saved logo preview');
            reader.readAsDataURL(file);
          }
        }).catch(error => console.warn('[bundle] Could not load saved logo preview:', error));
      });
    }

    // Decoration methods a bundle may use. All three buttons are always shown
    // in the logo step; only the allowed ones are active. Bundle rules:
    //   - DTF print: every bundle.
    //   - Embroidery: bundles with at least 16 beanies or at least 16 caps.
    //     Fewer beanies use a special beanie that can be printed.
    //   - Screen print: bundles with at least 25 screen-print compatible items
    //     (one logo, printed on all of them).
    // To open a method for one bundle by hand, add its slug here, e.g.
    //   'six-college-hoodies': ['dtf', 'embroidery'],
    // A bundle may also carry the list itself as deal.decorations.
    const DECORATION_METHODS = ['dtf', 'embroidery', 'screen'];
    const BUNDLE_DECORATIONS = {};
    const SCREEN_MIN_ITEMS = 25;
    const EMBROIDERY_MIN_ITEMS = 16;
    // Screen print compatibility per product type and name: the same table as
    // the shop popup (test-order-popup/order.js, P4_CATEGORY_METHODS and
    // P4_NAME_METHOD_OVERRIDES). Only 'yes' counts; 'poa' needs a fabric check.
    const SCREEN_BY_TYPE = {
      tshirts: 'yes', 'vests-t-shirt': 'yes', polos: 'yes', sweatshirts: 'yes', hoodies: 'yes',
      shirts: 'poa', fleece: 'no', softshells: 'poa', jackets: 'poa', 'gilets-body-warmers': 'no',
      'safety-vests': 'poa', trousers: 'poa', shorts: 'yes', sweatpants: 'yes', aprons: 'yes',
      bags: 'yes', caps: 'poa', hats: 'no', beanies: 'no',
    };
    const TYPE_KEYS = {
      't-shirts': 'tshirts', 't-shirt': 'tshirts', tshirt: 'tshirts', 'gilets-and-body-warmers': 'gilets-body-warmers',
      'hi-vis': 'safety-vests', 'hi-viz': 'safety-vests', 'high-vis': 'safety-vests',
    };
    const SCREEN_BY_NAME = [
      [/rugby|long ?sleeve|tank ?top|\bjoggers?\b|tote|canvas|cotton (?:apron|bag|workwear)/i, 'yes'],
      [/performance|technical|polyester|breathable|active|training|sport|football/i, 'poa'],
      [/\bhi[\s\-_]?vi[sz]|\bhigh[\s\-_]?vi[sz]|\bhivis\b|\bhiviz\b/i, 'poa'],
      [/oxford|formal|dress shirt|blouse/i, 'poa'],
      [/softshell|windbreaker|wind ?shirt|bomber/i, 'poa'],
      [/waterproof|rain ?(?:jacket|coat|suit)|parka/i, 'poa'],
      [/overall|coverall|boiler ?suit|dungaree|work(?:wear)? trousers?/i, 'poa'],
      [/backpack|rucksack|gym ?bag|holdall|sports? bag|kit ?bag/i, 'poa'],
      [/\bknit|jumper|cardigan/i, 'no'],
      [/\bwool\b/i, 'no'],
      [/padded|puffer|quilted|insulated|down\b|body ?warmer/i, 'no'],
      [/micro ?fleece|sherpa|beanie|towel|bath ?robe|dressing gown/i, 'no'],
    ];
    function productTypeKey(type) {
      const key = String(type || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return TYPE_KEYS[key] || key;
    }
    function screenStatus(component) {
      let status = SCREEN_BY_TYPE[productTypeKey(component.type)] || 'yes';
      SCREEN_BY_NAME.forEach(([pattern, rule]) => { if (pattern.test(component.name || '')) status = rule; });
      return status;
    }
    function beanieCount(components) {
      return components.reduce((sum, component) =>
        sum + (productTypeKey(component.type) === 'beanies' || /beanie/i.test(component.name || '') ? Number(component.quantity) || 0 : 0), 0);
    }
    function capCount(components) {
      return components.reduce((sum, component) =>
        sum + (productTypeKey(component.type) === 'caps' || /caps?|snapback|trucker/i.test(component.name || '') ? Number(component.quantity) || 0 : 0), 0);
    }
    function screenItemCount(components) {
      return components.reduce((sum, component) => sum + (screenStatus(component) === 'yes' ? Number(component.quantity) || 0 : 0), 0);
    }
    function allowedDecorations(bundle) {
      const deal = bundle && bundle.deal;
      const fromDeal = deal && Array.isArray(deal.decorations) ? deal.decorations : null;
      let list = fromDeal || BUNDLE_DECORATIONS[deal && deal.slug];
      if (!list) {
        const components = (deal && deal.components) || [];
        list = ['dtf'];
        if (beanieCount(components) >= EMBROIDERY_MIN_ITEMS || capCount(components) >= EMBROIDERY_MIN_ITEMS) list.push('embroidery');
        if (screenItemCount(components) >= SCREEN_MIN_ITEMS) list.push('screen');
      }
      list = list.map(method => String(method).toLowerCase()).filter(method => DECORATION_METHODS.includes(method));
      return list.length ? list : ['dtf'];
    }

    // The preview page calls screen printing "print". Show the three methods
    // as DTF, Embroidery, Screen print; the not-allowed ones stay visible but off.
    function setupDecorationTabs(doc, child, card, visual, currentDraft) {
      const tabs = doc.querySelector('.tabs');
      if (!tabs || typeof child.setMode !== 'function') return;
      const allowed = allowedDecorations(currentDraft.bundle);
      const buttons = {
        dtf: doc.getElementById('dtf'),
        embroidery: doc.getElementById('embroidery'),
        screen: doc.getElementById('print'),
      };
      const previewMode = {dtf: 'dtf', embroidery: 'embroidery', screen: 'print'};
      const labels = {dtf: 'DTF', embroidery: 'Embroidery', screen: 'Screen print'};
      DECORATION_METHODS.forEach(method => {
        const button = buttons[method];
        if (!button) return;
        button.type = 'button';
        button.textContent = labels[method];
        tabs.append(button);
        const on = allowed.includes(method);
        button.disabled = !on;
        button.classList.toggle('is-off', !on);
        if (!on) button.title = 'Not available for this bundle';
        button.addEventListener('click', () => {
          if (on) currentDraft.decorationMethod = method;
        });
      });
      const eyebrow = visual.querySelector('.eyebrow');
      if (eyebrow) eyebrow.after(tabs);
      else visual.prepend(tabs);
      const start = allowed.includes(currentDraft.decorationMethod) ? currentDraft.decorationMethod : allowed[0];
      currentDraft.decorationMethod = start;
      child.setMode(previewMode[start]);
    }

    // While the preview prints each colour of the logo, the popup's top and
    // bottom bars take that colour; they go back to the bundle colour after.
    // The preview marks the colour with body.colour-pulse and --production-colour.
    function mirrorProductionColour(frame, doc) {
      const popup = frame.closest('#orderPopup');
      if (!popup) return;
      const bars = () => popup.querySelectorAll('.bbp-header, .bbp-footer');
      const inkFor = colour => {
        const hex = colour.replace('#', '');
        if (!/^[0-9a-f]{6}$/i.test(hex)) return '#fff';
        const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 150 ? '#0c1e3b' : '#fff';
      };
      const sync = () => {
        if (!frame.isConnected) {
          observer.disconnect();
          bars().forEach(bar => {
            bar.style.removeProperty('--bundle-accent');
            bar.style.removeProperty('--bundle-on-accent');
          });
          return;
        }
        const body = doc.body;
        const colour = body && body.classList.contains('colour-pulse')
          ? body.style.getPropertyValue('--production-colour').trim() : '';
        bars().forEach(bar => {
          if (colour) {
            bar.style.setProperty('--bundle-accent', colour);
            bar.style.setProperty('--bundle-on-accent', inkFor(colour));
          } else {
            bar.style.removeProperty('--bundle-accent');
            bar.style.removeProperty('--bundle-on-accent');
          }
        });
      };
      const observer = new window.MutationObserver(sync);
      observer.observe(doc.body, {attributes: true, attributeFilter: ['class', 'style']});
      // Leaving the logo step removes the iframe: put the bundle colour back.
      observer.observe(popup, {childList: true, subtree: true});
      sync();
    }

    // The logo step shows a photo behind the iframe. Glass boxes inside the
    // iframe can only blur what the iframe itself paints, so the same photo is
    // drawn on the iframe's root, sized and offset to line up with the parent.
    //
    // Camera: while the machine works the camera stands back (the machine is
    // drawn at CAMERA_FAR scale). For the final result the camera moves closer:
    // the room photo and the machine grow together around the same point, so
    // the machine comes forward between the two boxes and nothing is cropped.
    const CAMERA_FAR = 0.82;
    function mirrorStepPhoto(frame, doc, phase) {
      const body = frame.closest('.bbp-body');
      if (!body || typeof ResizeObserver !== 'function') return;
      const image = getComputedStyle(body).backgroundImage;
      if (!image || image === 'none') return;
      const natural = new Image();
      const card = doc.querySelector('.card');
      const CAMERA_MOVE = '1.8s cubic-bezier(.45, 0, .2, 1)';
      let close = false;
      let moveTimer = 0;
      // The room photo sits on its own layer, in this page and in the preview,
      // and the camera only scales that layer: a GPU transform, so the zoom
      // runs smoothly instead of redrawing the photo on every frame.
      const makeRoom = (ownerDoc, fixed) => {
        const room = ownerDoc.createElement('div');
        room.className = 'bbp-room';
        room.setAttribute('aria-hidden', 'true');
        room.style.cssText = `position:${fixed ? 'fixed' : 'absolute'};inset:0;z-index:-1;overflow:hidden;pointer-events:none`;
        const photo = ownerDoc.createElement('div');
        photo.style.cssText = `position:absolute;inset:0;background-image:${image};background-repeat:no-repeat;will-change:transform;backface-visibility:hidden`;
        room.append(photo);
        return {room, photo};
      };
      const outer = makeRoom(document, false);
      const inner = makeRoom(doc, true);
      frame.closest('.bbp-logo-upload')?.prepend(outer.room);
      doc.body.prepend(inner.room);
      doc.documentElement.style.removeProperty('background-image');
      const sync = () => {
        if (!frame.isConnected || !natural.naturalWidth) return;
        const box = body.getBoundingClientRect();
        const rect = frame.getBoundingClientRect();
        const cover = Math.max(box.width / natural.naturalWidth, box.height / natural.naturalHeight);
        const width = natural.naturalWidth * cover;
        const height = natural.naturalHeight * cover;
        const left = (box.width - width) / 2;
        let focusX = box.width / 2;
        let focusY = box.height / 2;
        const machine = doc.querySelector('.frame');
        const shown = machine && machine.getBoundingClientRect();
        if (shown && shown.width) {
          // The machine scales around 50% / 60% of its area (see dtf-preview.css).
          focusX = rect.left - box.left + shown.left + shown.width * 0.5;
          focusY = rect.top - box.top + shown.top + shown.height * 0.6;
        }
        const zoom = close ? `scale(${1 / CAMERA_FAR})` : 'none';
        const dx = rect.left - box.left;
        const dy = rect.top - box.top;
        outer.photo.style.backgroundSize = `${width}px ${height}px`;
        outer.photo.style.backgroundPosition = `${left}px 0px`;
        outer.photo.style.transformOrigin = `${focusX}px ${focusY}px`;
        outer.photo.style.transform = zoom;
        inner.photo.style.backgroundSize = `${width}px ${height}px`;
        inner.photo.style.backgroundPosition = `${left - dx}px ${-dy}px`;
        inner.photo.style.transformOrigin = `${focusX - dx}px ${focusY - dy}px`;
        inner.photo.style.transform = zoom;
      };
      const fileName = doc.getElementById('filename');
      const followPhase = () => {
        // The preloaded sample waits with the camera back; only a logo the
        // customer uploads brings the camera closer once it is printed.
        const sample = fileName && fileName.textContent.trim() === 'Sample logo';
        // The move starts once the machine has finished drawing, so the zoom
        // has every frame to itself and runs smoothly.
        const next = !sample && /^Logo ready/.test(phase.textContent.trim());
        if (next === close) return;
        // Only the move closer is animated: going back (a replay or another
        // method) happens at once, so the next machine is simply there.
        const move = next ? `transform ${CAMERA_MOVE}` : 'none';
        const machine = doc.querySelector('.frame');
        [outer.photo, inner.photo, machine].forEach(node => { if (node) node.style.transition = move; });
        // Place the focus point before the move starts, then move.
        sync();
        close = next;
        if (card) card.classList.toggle('is-camera-close', close);
        sync();
        window.clearTimeout(moveTimer);
        moveTimer = window.setTimeout(() => {
          [outer.photo, inner.photo, machine].forEach(node => node && node.style.removeProperty('transition'));
        }, 1900);
      };
      natural.addEventListener('load', sync);
      natural.src = image.replace(/^url\(["']?|["']?\)$/g, '');
      const observer = new ResizeObserver(sync);
      observer.observe(body);
      observer.observe(frame);
      new window.MutationObserver(followPhase)
        .observe(phase, {childList: true, characterData: true, subtree: true});
      followPhase();
    }

    function bindDtfUpload() {
      const frame = stepContent.querySelector('.bbp-dtf-frame');
      const currentDraft = draft;
      frame.addEventListener('load', () => {
        if (!frame.isConnected || draft !== currentDraft) return;
        const doc = frame.contentDocument;
        const child = frame.contentWindow;
        const input = doc && doc.getElementById('file');
        const drop = doc && doc.getElementById('drop');
        const phase = doc && doc.getElementById('phase');
        const status = doc && doc.getElementById('status');
        const card = doc && doc.querySelector('.card');
        const stage = doc && doc.getElementById('stage');
        const upload = doc && doc.getElementById('upload');
        const desktop = window.innerWidth >= 700;
        const showError = message => {
          currentDraft.fileError = message;
          stepContent.querySelector('.bbp-dtf-error').textContent = message;
          refreshFooter();
        };
        if (!input || !drop || !phase || !status || !card || !stage || !upload) {
          showError('The DTF preview could not be loaded. Please try again.');
          return;
        }
        let syncPreview;
        if (desktop) {
          doc.documentElement.classList.add('bbp-dtf-pc');
          const stylesheet = doc.createElement('link');
          stylesheet.rel = 'stylesheet';
          stylesheet.href = new URL('dtf-preview.css?v=20261205-zoom2', frame.src).href;
          stylesheet.addEventListener('load', () => frame.classList.add('is-preview-ready'));
          stylesheet.addEventListener('error', () => {
            if (frame.isConnected && draft === currentDraft) {
              showError('The DTF preview could not be loaded. Please try again.');
            }
          });
          doc.head.append(stylesheet);
          const visual = doc.createElement('div');
          visual.className = 'dtf-visual';
          const controls = doc.createElement('div');
          controls.className = 'dtf-controls';
          const note = doc.querySelector('.note');
          const localNote = stepContent.querySelector('.bbp-dtf-local');
          [
            phase, status, doc.getElementById('filename'), stage.querySelector('.progress'),
            stage.querySelector('.bg-option'), doc.getElementById('bgInfo'),
            doc.getElementById('liveTools'), doc.getElementById('actions')
          ].forEach(node => { if (node) controls.append(node); });
          const eyebrow = card.querySelector('.eyebrow');
          if (eyebrow) visual.append(eyebrow);
          visual.append(upload, stage);
          card.append(visual, controls);
          [note, localNote].forEach(node => { if (node) controls.append(node); });
          syncPreview = () => {
            if (!stage.hidden) return;
            if (phase.textContent !== 'Ready to upload') phase.textContent = 'Ready to upload';
            if (status.textContent !== '0% · Waiting for artwork') status.textContent = '0% · Waiting for artwork';
            if (status.classList.contains('success')) status.classList.remove('success');
            doc.getElementById('actions').hidden = true;
            doc.getElementById('bgInfo').hidden = true;
          };
          syncPreview();
          setupDecorationTabs(doc, child, card, visual, currentDraft);
          mirrorStepPhoto(frame, doc, phase);
          mirrorProductionColour(frame, doc);
        }
        const clearSelection = () => {
          clearLogoPreview();
          currentDraft.logo = null;
          currentDraft.animationComplete = false;
          currentDraft.saveError = '';
          showError('');
        };
        const selectFile = (file, event) => {
          if (!file) return;
          if (!artworkAccepted(file) || !file.size || file.size > 5 * 1024 * 1024) {
            event.preventDefault();
            event.stopImmediatePropagation();
            clearSelection();
            showError('Choose a PNG, JPG, SVG, WebP or GIF image up to 5MB.');
            return;
          }
          attachLogo(file);
          currentDraft.saveError = '';
          showError('');
        };
        doc.addEventListener('change', event => {
          if (event.target === input) selectFile(input.files[0], event);
        }, true);
        doc.addEventListener('drop', event => {
          if (drop.contains(event.target)) selectFile(event.dataTransfer?.files[0], event);
        }, true);
        ['reset', 'newLogo', 'demo'].forEach(id => {
          doc.getElementById(id)?.addEventListener('click', clearSelection);
        });
        const originalReset = child.reset;
        if (typeof originalReset === 'function') {
          child.reset = () => {
            originalReset();
            if (frame.isConnected && draft === currentDraft) clearSelection();
          };
        }
        const observer = new window.MutationObserver(() => {
          if (!frame.isConnected || draft !== currentDraft) {
            observer.disconnect();
            return;
          }
          const savedLogo = currentDraft.lineId && currentDraft.logo
            && Object.prototype.toString.call(currentDraft.logo) !== '[object File]'
            && (currentDraft.logo.ref || currentDraft.logo.logo);
          currentDraft.animationComplete = Boolean(savedLogo || (currentDraft.logo
            && phase.textContent === 'Logo ready' && status.classList.contains('success')));
          syncPreview?.();
          refreshFooter();
        });
        observer.observe(phase, {childList: true, characterData: true, subtree: true});
        observer.observe(status, {attributes: true, attributeFilter: ['class']});
        if (syncPreview) observer.observe(stage, {attributes: true, attributeFilter: ['hidden']});
        if (!desktop && typeof window.ResizeObserver === 'function') {
          const resize = new window.ResizeObserver(() => {
            if (!frame.isConnected) {
              resize.disconnect();
              return;
            }
            frame.style.height = `${Math.ceil(card.getBoundingClientRect().height + 36)}px`;
          });
          resize.observe(card);
        }
        if (currentDraft.logo && Object.prototype.toString.call(currentDraft.logo) === '[object File]' && typeof child.file === 'function') {
          child.file(currentDraft.logo);
        } else if (currentDraft.logo && currentDraft.logoUrl && typeof child.load === 'function') {
          child.load(currentDraft.logoUrl, currentDraft.logo.name || 'Uploaded logo');
        } else if (desktop && typeof child.load === 'function') {
          // No logo yet: show the Branded UK sample, already finished.
          child.load('assets/sample-logo-workwear.webp', 'Sample logo');
        }
      });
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

    function missingCopy(group) {
      const left = group.target - groupAllocated(group);
      const profile = groupProfile(group);
      if (left < 0) return `Remove ${-left} ${left === -1 ? profile.one : profile.many} to continue`;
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
      let ready = true;
      let label = 'Build your bundle';
      if (draft.step === 1) {
        const group = activeGroup();
        const groupDone = groupAllocated(group) === group.target;
        const allDone = quantitiesComplete();
        const currentStep = get('flow-progress').querySelector('[aria-current="step"]');
        if (currentStep && window.innerWidth >= 700) {
          currentStep.classList.toggle('is-complete', allDone);
          currentStep.classList.toggle('is-active', !allDone);
          currentStep.querySelector('.bbp-step-num').textContent = allDone ? '✓' : '2';
        }
        if (draft.itemView === 'summary' || allDone) {
          label = editingReview() && draft.itemView !== 'summary' ? 'Continue to items' : 'Continue to logo';
          ready = allDone;
        } else if (!groupDone) {
          label = missingCopy(group);
          ready = false;
        } else {
          const next = nextGroupLabel(group);
          label = next ? `Next: ${next}` : 'Continue to logo';
          ready = true;
        }
      } else if (last) {
        label = saving ? 'Saving…' : (draft.lineId ? 'Save bundle' : 'Add bundle to basket');
        ready = quantitiesComplete() && logoComplete();
        const logoStep = get('flow-progress').querySelector('[aria-current="step"], li:last-child');
        if (logoStep && window.innerWidth >= 700) {
          const logoReady = ready;
          logoStep.classList.toggle('is-complete', logoReady);
          logoStep.classList.toggle('is-active', !logoReady);
          const logoNumber = logoStep.querySelector('.bbp-step-num');
          if (logoNumber) logoNumber.textContent = logoReady ? '✓' : '3';
          if (logoReady) logoStep.removeAttribute('aria-current');
          else logoStep.setAttribute('aria-current', 'step');
        }
      }
      if (!label) label = 'Continue';
      const canGo = ready && !saving;
      continueButton.className = 'bbp-cta' + (canGo ? ' is-ready' : '');
      continueButton.disabled = !canGo;
      continueButton.innerHTML = `${escape(label)}${canGo ? ' <span aria-hidden="true">→</span>' : ''}`;
      const frame = stepContent.querySelector('.bbp-dtf-frame');
      if (frame) frame.inert = saving;
      const back = get('back');
      if (back) back.hidden = draft.step <= 1 && (!editingReview() || draft.itemView === 'summary');
      let includeVat = false;
      try {
        includeVat = window.brandedukv15 && window.brandedukv15.vat
          ? window.brandedukv15.vat.isOn()
          : localStorage.getItem('brandeduk-vat-mode') === 'on';
      } catch (error) {
        includeVat = false;
      }
      get('bundle-title').textContent = money(includeVat ? bundle.incVat : bundle.exVat);
      const itemCount = allocatedTotal();
      const showItemCount = window.innerWidth >= 700 && draft.step === 1 && draft.itemView === 'summary';
      get('bundle-caption').textContent = `${includeVat ? 'incl.' : 'excl.'} VAT${showItemCount ? ` · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : ''}`;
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

    function artworkStoredLocally(id, dataUrl) {
      return new Promise(resolve => {
        if (!window.indexedDB) {
          resolve(false);
          return;
        }
        const request = window.indexedDB.open('brandeduk-artwork');
        request.onupgradeneeded = () => request.transaction.abort();
        request.onerror = request.onblocked = () => resolve(false);
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('logos')) {
            db.close();
            resolve(false);
            return;
          }
          try {
            const read = db.transaction('logos', 'readonly').objectStore('logos').get(id);
            read.onsuccess = () => {
              const matches = Boolean(read.result && read.result.dataUrl === dataUrl);
              db.close();
              resolve(matches);
            };
            read.onerror = () => {
              db.close();
              resolve(false);
            };
          } catch (error) {
            db.close();
            resolve(false);
          }
        };
      });
    }

    function storeLogo(file) {
      return new Promise((resolve, reject) => {
        if (!file) {
          reject(new Error('No logo selected'));
          return;
        }
        if (Object.prototype.toString.call(file) !== '[object File]') {
          if (!file.ref && !file.logo) {
            reject(new Error('The saved logo is unavailable'));
            return;
          }
          resolve({
            filename: file.name || file.filename || 'Uploaded logo',
            logoId: file.logoId || '',
            ref: file.ref || file.logo || '',
            logo: file.logo || file.ref || '',
            localOnly: Boolean(file.localOnly)
          });
          return;
        }
        const storage = window.BrandedQuoteStorage;
        if (!storage || typeof storage.persistLogo !== 'function') {
          reject(new Error('Logo storage is unavailable'));
          return;
        }
        const ext = file.name.split('.').pop().toLowerCase();
        const mime = {png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp', gif: 'image/gif'}[ext];
        if (!mime) {
          reject(new Error('Unsupported logo format'));
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the logo'));
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          storage.persistLogo(dataUrl, file.name).then(async result => {
            let localOnly = false;
            if (result && !result.ok && result.pending && result.logoId
              && typeof storage.flushArtwork === 'function' && typeof storage.refFor === 'function') {
              await storage.flushArtwork();
              localOnly = await artworkStoredLocally(result.logoId, dataUrl);
            }
            if (!result || (!result.ok && !localOnly) || (!result.logoId && !result.url)) {
              const fileProblem = result && /^(file_too_large|invalid_file)$/.test(result.category || '');
              reject(saveFailure('logo', new Error((result && result.category) || 'upload failed'), fileProblem
                ? result.customerMessage
                : 'Your logo couldn’t be uploaded and this browser couldn’t keep a copy of it. Please try again, or use a smaller PNG or JPG version.'));
              return;
            }
            const logoId = result.logoId || '';
            resolve({
              filename: file.name,
              logoId: logoId,
              ref: logoId && storage.refFor ? storage.refFor(logoId) : result.url,
              localOnly
            });
          }).catch(reject);
        };
        reader.readAsDataURL(new window.Blob([file], {type: mime}));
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
        const result = window.BrandedQuoteStorage.saveBasket(next);
        if (!result || !result.ok) {
          throw saveFailure('basket', new Error((result && result.category) || 'basket save failed'),
            (result && result.customerMessage) ||
            'Your browser couldn’t store this bundle. Remove old items from your basket or try another browser, then try again.');
        }
      } else {
        localStorage.setItem('quoteBasket', JSON.stringify(next));
      }
      try { window.dispatchEvent(new Event('basketUpdated')); } catch (error) { /* ignore */ }
    }

    function refreshRealCount() {
      const node = document.getElementById('basket-count');
      if (node) node.textContent = String(readQuoteBasket().length);
    }

    // Tags a save error with the step that failed and the message the customer should see.
    function saveFailure(stage, error, customerMessage) {
      const failure = error instanceof Error ? error : new Error(String(error));
      failure.saveStage = stage;
      failure.customerMessage = customerMessage;
      return failure;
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
        }).catch(error => {
          throw saveFailure('service', error,
            'The bundle service is busy right now. Please wait a moment and try again. Your bundle is still here.');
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
          method: allowedDecorations(bundle).includes(draft.decorationMethod) ? draft.decorationMethod : 'dtf',
          included: true,
          unitPrice: 0,
          ...(savedLogo.localOnly ? {localOnly: true} : {})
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
          ...(draft.bundleAccent ? {bundleAccent: draft.bundleAccent} : {}),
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
        if (draft.lineId && existing < 0) throw new Error('The saved bundle no longer exists in the basket');
        if (existing >= 0) quote[existing] = entry;
        else quote.push(entry);
        writeQuoteBasket(quote);
        window.location.href = '/basket#orderSummary';
      } catch (error) {
        console.warn('[bundles] save failed', {stage: error && error.saveStage || 'unknown', reason: String(error && error.message || error)});
        draft.saveError = (error && error.customerMessage) || 'We couldn’t save this bundle. Please try again.';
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
      if (editingReview() && draft.step === 1 && draft.itemView !== 'summary' && quantitiesComplete()) {
        draft.itemView = 'summary';
        renderStep();
        focusStep();
        return;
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
        case 'reset-bundle': resetBundle(); break;
        case 'reset-item': resetItem(); break;
        case 'open-basket': openBasket(); break;
        case 'close-basket': basketDrawer.close(); break;
        case 'continue': nextStep(); break;
        case 'select-saved-logo': {
          if (!editingReview() || draft.step !== 2 || !draft.savedLogos) break;
          const logo = draft.savedLogos[Number(button.dataset.index)];
          if (!logo) break;
          draft.logo = logo;
          draft.logoUrl = savedLogoPreview(logo);
          draft.animationComplete = true;
          draft.fileError = '';
          draft.saveError = '';
          renderStep();
          break;
        }
        case 'change-logo':
          if (editingReview() && draft.step === 2 && draft.savedLogos && draft.savedLogos.length) {
            draft.previousLogo = draft.logo;
            draft.logo = null;
            draft.logoUrl = '';
            draft.logoUploadMode = true;
            draft.animationComplete = false;
            draft.fileError = '';
            renderStep();
          }
          break;
        case 'cancel-logo-change':
          if (editingReview() && draft.step === 2 && draft.logoUploadMode) {
            if (Object.prototype.toString.call(draft.logo) === '[object File]') clearLogoPreview();
            draft.logo = draft.previousLogo;
            draft.logoUrl = savedLogoPreview(draft.logo);
            draft.logoUploadMode = false;
            draft.animationComplete = Boolean(draft.logo);
            draft.fileError = '';
            draft.saveError = '';
            renderStep();
          }
          break;
        case 'back':
          if (editingReview() && draft.step === 1 && quantitiesComplete()) {
            draft.itemView = 'summary';
            renderStep();
            focusStep();
          }
          else if (draft.step > 1) goToStep(draft.step - 1);
          break;
        case 'step': {
          const step = Number(button.dataset.step);
          if (step >= 1 && step < draft.step) goToStep(step);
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
        case 'colour': chooseColour(button.dataset.colour, button.dataset.code); break;
        case 'edit-selection': chooseColour(button.dataset.colour, button.dataset.code); break;
        case 'family': {
          draft.family = button.dataset.family;
          renderStep();
          stepContent.querySelector('.p2-filter-chip[aria-pressed="true"]')?.focus({preventScroll: true});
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
        case 'next-garment': {
          const next = draft.bundle.items.find(item => allocated(item.code) < item.quantity);
          if (next) chooseGarment(next.code);
          break;
        }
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
    });

    document.addEventListener('keydown', event => {
      const card = event.target.closest('#bundle-grid .card');
      if (!card || popupOpen || !window.BundlesFlip) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (card.classList.contains('is-pc-overlay') || card.classList.contains('is-pc-sheet')) return;
      event.preventDefault();
      if (card.classList.contains('active')) window.BundlesFlip.close();
      else window.BundlesFlip.open(card);
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && popupOpen && window.innerWidth < 1024 &&
          !bundleDrawer.classList.contains('is-card-flow')) closeBundle();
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
      if (!line) throw new Error('The saved bundle could not be found in the basket.');
      const entry = bundles.find(item => item.id === line.bundleSlug || item.id === line.bundleId || item.deal.slug === line.bundleSlug);
      if (!entry) throw new Error('The saved bundle is no longer available.');
      await openBundle(entry.id);
      if (!popupOpen || !draft || draft.bundle.id !== entry.id) {
        throw new Error(get('catalogue-error').textContent || 'The bundle editor could not be opened.');
      }
      const saved = (line.selection && line.selection.allocations) || {};
      draft.lineId = line.id;
      draft.reviewEdit = window.matchMedia
        ? window.matchMedia('(min-width: 1024px)').matches
        : window.innerWidth >= 700;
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
          logo: raw,
          localOnly: Boolean(logo.localOnly)
        };
        draft.logoUrl = logoUrl;
        draft.animationComplete = Boolean(draft.reviewEdit && (draft.logo.ref || draft.logo.logo));
      }
      if (draft.reviewEdit) {
        draft.savedLogos = savedLogoChoices(draft.logo);
        if (draft.logo && draft.savedLogos.length) draft.logo = draft.savedLogos[0];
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
      draft.step = draft.reviewEdit ? 1 : (ready ? 2 : 1);
      const url = new URL(location.href);
      url.searchParams.delete('edit');
      url.searchParams.delete('bundle');
      window.history.replaceState(window.history.state, '', url);
      renderStep();
      document.documentElement.classList.remove('is-restoring-bundle');
    }

    async function refreshCatalogue() {
      const count = get('bundle-count');
      const grid = get('bundle-grid');
      const restoring = document.documentElement.classList.contains('is-restoring-bundle');
      if (restoring) {
        get('bundle-edit-error').hidden = true;
        get('bundle-edit-loading').hidden = false;
      }
      count.textContent = 'Loading bundles…';
      grid.replaceChildren();
      catalogueStatus = 'loading';
      try {
        if (!bundleFilters) {
          bundleFilters = mountBundleFilters({
            getDeals: () => bundles.map(bundle => bundle.deal),
            getStatus: () => catalogueStatus,
            onChange: () => { if (catalogueStatus === 'ready') renderShop(); }
          });
        } else {
          bundleFilters.refresh();
        }
        bundles = (await loadBundles())
          .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))
          .map(desktopOffer);
        catalogueStatus = 'ready';
        bundleFilters.refresh();
        renderShop();
        document.addEventListener('brandeduk:vat-change', () => {
          if (bundles.length) renderShop();
          if (popupOpen) refreshFooter();
        });
        await resumeBasketEdit();
      } catch (error) {
        catalogueStatus = 'error';
        if (bundleFilters) bundleFilters.refresh();
        else document.querySelector('.pc-filter-panel__subtitle').textContent = 'Filters unavailable. Please try again.';
        console.error('Unable to load bundles:', error);
        if (restoring) {
          get('bundle-edit-loading').hidden = true;
          get('bundle-edit-error').hidden = false;
        }
        count.textContent = '';
        grid.innerHTML = '<p role="alert">We couldn’t load the bundles. <button class="btn secondary" type="button" data-action="retry-catalogue">Try again</button></p>';
      }
    }

    get('hero-art').innerHTML = ['RG045', 'RX101', 'YK001'].map(code => photo(code)).join('');
    refreshRealCount();
    void refreshCatalogue();
