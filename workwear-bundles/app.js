import {availability, loadBundles, loadComponentOptions, loadDetail, validateSelection} from '../bundle-configurator/bundle-api.js?v=20261125-same-catalogue';
import {fillOptions, sizesFor, skuKey} from '../bundle-configurator/catalogue.js?v=20261116-printonly';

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
        if (!catalogue[code] || component.linked) catalogue[code] = {name, short: name, image: component.image};
        const item = byCode.get(code) || {code, quantity: 0};
        item.quantity += component.quantity;
        byCode.set(code, item);
      });
      if (byCode.size === 1 && byCode.has('GD005')) byCode.get('GD005').positions = printPositions.get(deal.slug);
      return {
        deal, id: deal.slug, title: printOnlyCopy(deal.title), items: [...byCode.values()],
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

    function garmentGroupKey(name) {
      const text = String(name || '').toLowerCase();
      if (/polo/.test(text)) return 'polo';
      if (/hoodie|sweat/.test(text)) return 'hoodie';
      if (/jacket|softshell|fleece|gilet|bodywarmer/.test(text)) return 'jacket';
      if (/beanie|cap\b|hat|headwear/.test(text)) return 'cap';
      if (/t-?shirt|\btee\b/.test(text)) return 'tee';
      return '';
    }

    function cardGroups(bundle) {
      const labels = {
        polo: 'Polo shirts',
        hoodie: 'Hoodies / Sweatshirts',
        jacket: 'Jackets',
        cap: 'Caps / Beanies',
        tee: 'T-shirts'
      };
      const buckets = new Map();
      bundle.items.forEach(item => {
        const name = catalogue[item.code]?.short || catalogue[item.code]?.name || item.code;
        const key = garmentGroupKey(name) || item.code;
        const bucket = buckets.get(key) || {key, icon: groupIcons[key] ? key : 'tee', quantity: 0, names: [], label: labels[key] || name};
        bucket.quantity += item.quantity;
        bucket.names.push(name);
        bucket.label = bucket.names.length === 1 ? bucket.names[0] : (labels[key] || name);
        buckets.set(key, bucket);
      });
      if (buckets.has('polo') && buckets.has('tee')) {
        const polo = buckets.get('polo');
        const tee = buckets.get('tee');
        buckets.delete('polo');
        buckets.delete('tee');
        buckets.set('polo', {key: 'polo', icon: 'polo', quantity: polo.quantity + tee.quantity, label: 'Polo shirts / T-shirts'});
      }
      return [...buckets.values()];
    }

    function statLabel(label) {
      return escape(label).replace(' / ', '/<br>');
    }

    function cardHero(bundle) {
      const lead = bundle.items[0];
      const image = lead ? photo(lead.code, 'card-hero-img') : '';
      const pieces = bundle.deal.qty || pieceCount(bundle);
      return {image, pieces};
    }

    function cardStats(bundle) {
      const groups = cardGroups(bundle);
      return `<ul class="card-stats" style="--groups:${Math.max(1, Math.min(groups.length, 4))}">
        ${groups.map(group => `<li>
          <svg viewBox="0 0 24 24" aria-hidden="true">${groupIcons[group.icon] || groupIcons.tee}</svg>
          <span><strong>${group.quantity}</strong><em>${statLabel(group.label)}</em></span>
        </li>`).join('')}
      </ul>`;
    }

    function renderShop() {
      get('bundle-count').textContent = `${bundles.length} buildable ${bundles.length === 1 ? 'bundle' : 'bundles'}`;
      get('bundle-grid').innerHTML = bundles.map(bundle => {
        const hero = cardHero(bundle);
        return `
        <article class="bundle-card" data-id="${escape(bundle.id)}" tabindex="0" role="button"
          aria-label="${escape('Build ' + bundle.title)}">
          <figure class="card-hero">
            ${hero.image}
            <figcaption>
              <span class="card-kicker">Workwear bundle</span>
              <h3>${escape(bundle.title)}</h3>
              <p>Create a custom uniform bundle for your team.</p>
            </figcaption>
          </figure>
          ${cardStats(bundle)}
          <div class="card-bar">
            <p><strong>${money(bundle.incVat)}</strong> <small>incl. VAT</small><span>${hero.pieces} items</span></p>
            <span class="card-cta">Build your bundle <span aria-hidden="true">→</span></span>
          </div>
        </article>`;
      }).join('');
    }

    function createDraft(bundle, variants) {
      return {
        bundle, variants, step: 0, activeCode: bundle.items[0].code,
        selections: Object.fromEntries(bundle.items.map(item => [item.code, []])),
        colours: Object.fromEntries(bundle.items.map(item => [item.code, variants.get(item.code).colours[0]])),
        method: bundle.methods.length === 1 ? bundle.methods[0] : '',
        family: 'all', colourPage: null, selectionPage: 0, itemView: 'edit',
        decoration: {},
        logo: null, logoUrl: '', notes: '', fileError: '',
      };
    }

    let openTimer = 0;

    function armBundle(card) {
      if (!card || opening || card.getAttribute('aria-disabled') === 'true') return;
      clearTimeout(openTimer);
      void openBundle(card.dataset.id, card);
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
      return draft.bundle.items.every(item => {
        const product = draft.variants.get(item.code);
        const lines = draft.selections[item.code];
        return allocated(item.code) === item.quantity && lines.every(line =>
          product.skus.has(skuKey(line.colour, line.size)) &&
          Number.isInteger(line.quantity) && line.quantity > 0);
      });
    }

    function logoComplete() {
      if (draft.bundle.items.length > 1) return Boolean(draft.logo) && !draft.fileError;
      return draft.bundle.methods.includes(draft.method) && Boolean(draft.logo) && !draft.fileError;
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

    function renderStep() {
      const bundle = draft.bundle;
      bundleDrawer.setAttribute('aria-label', bundle.title);
      bundleDrawer.classList.toggle('is-overview', draft.step === 0);
      get('flow-progress').innerHTML = stepNames.map((name, index) => {
        const complete = index < draft.step;
        const current = index === draft.step;
        const state = current ? ' is-active' : (complete ? ' is-complete' : '');
        const body = `<span class="bp-step-num">${complete ? '✓' : index + 1}</span><span>${name}</span>`;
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
      const hero = cardHero(bundle);
      return `
        <section class="bp-overview">
          <figure class="card-hero">
            ${hero.image}
            <figcaption>
              <span class="card-kicker">Workwear bundle</span>
              <h3 tabindex="-1">${escape(bundle.title)}</h3>
              <p>Create a custom uniform bundle for your team.</p>
            </figcaption>
          </figure>
          ${cardStats(bundle)}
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

    function garmentTabs() {
      if (draft.bundle.items.length < 2) return '';
      return `<div class="garment-tabs" aria-label="Bundle garments">
        ${draft.bundle.items.map(item => `
          <button class="garment-tab" type="button" data-action="garment" data-code="${escape(item.code)}"
            aria-pressed="${draft.activeCode === item.code}">
            ${photo(item.code, 'thumb')}
            <span>${escape(catalogue[item.code].short)}</span>
          </button>`).join('')}
      </div>`;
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

    function renderItemsEditor() {
      const code = draft.activeCode;
      const product = catalogue[code];
      const variants = draft.variants.get(code);
      const selected = draft.colours[code];
      const colours = variants.colours.map(name => ({name, image: variants.images.get(name)}));
      const selectedIndex = Math.max(0, colours.findIndex(entry => entry.name === selected));
      const page = draft.colourPage ?? Math.floor(selectedIndex / coloursPerPage);
      const pageStart = page * coloursPerPage;
      const preview = variants.images.get(selected) || product.image || photos[code];
      const sizes = sizesFor(variants, selected);
      const pages = Math.ceil(colours.length / coloursPerPage);
      return `
        <section class="bp-items">
          <div class="bp-head">
            <h3 tabindex="-1">Build your bundle – Items</h3>
            <p>Choose colours and sizes for each garment.</p>
          </div>
          <div class="progress-row colour-progress">
            <p class="alloc-readout" id="allocation-progress" aria-live="polite"></p>
            <div class="qty-bar" id="quantity-progress" role="progressbar" aria-valuemin="0"
              aria-valuemax="${pieceCount(draft.bundle)}" aria-valuenow="0" aria-label="Items allocated">
              <span class="qty-bar-fill"></span>
            </div>
          </div>
          <div class="bp-split">
            <div class="bp-groups" role="list">
              ${draft.bundle.items.map(item => {
                const done = allocated(item.code) === item.quantity;
                return `<button class="bp-group${item.code === code ? ' is-current' : ''}${done ? ' is-done' : ''}" type="button" data-action="garment" data-code="${escape(item.code)}" aria-pressed="${item.code === code}">
                  <span class="bp-tick" aria-hidden="true">${done ? '✓' : ''}</span>
                  <span>${escape(catalogue[item.code].short || catalogue[item.code].name)}</span>
                  <b data-counter="${escape(item.code)}">${allocated(item.code)} / ${item.quantity}</b>
                </button>`;
              }).join('')}
            </div>
            <div class="bp-editor">
              <div>
                <h4>${escape(product.name)}</h4>
                <p class="caption">${escape(selected || '')}</p>
                <div class="bp-swatch-head">
                  <span>Colour</span>
                  ${pager('colours', 'Colour pages', page, pages)}
                </div>
                <div class="bp-swatches">
                  ${colours.slice(pageStart, pageStart + coloursPerPage).map(entry => `
                    <button class="bp-swatch${selected === entry.name ? ' is-selected' : ''}" type="button" data-action="colour" data-colour="${escape(entry.name)}"
                      aria-pressed="${selected === entry.name}" title="${escape(entry.name)}">
                      ${entry.image || preview ? `<img src="${escape(entry.image || preview)}" alt="">` : ''}
                    </button>`).join('') || '<p class="caption">No colours for this garment.</p>'}
                </div>
                <section class="size-block" id="variant-editor" aria-label="Choose sizes">
                  <div class="editor-heading">
                    <h4>Sizes</h4><span class="remaining" id="remaining"></span>
                  </div>
                  <div class="size-grid bp-sizes${sizes.length < 4 ? ' few' : ''}">
                    ${sizes.map(size => escape(size)).map(size => `<div class="size-row">
                      <span class="size-label">${size}</span>
                      <div class="quantity-control">
                        <button type="button" data-action="decrease" data-size="${size}" aria-label="Decrease ${size}">−</button>
                        <input type="number" min="0" step="1" inputmode="numeric" data-quantity="${size}" aria-label="${size} quantity">
                        <button type="button" data-action="increase" data-size="${size}" aria-label="Increase ${size}">+</button>
                      </div>
                    </div>`).join('')}
                  </div>
                  <div class="bundle-size-actions">
                    <div class="selected-lines" id="selected-lines" aria-label="Selected variants"></div>
                    <button type="button" class="btn secondary next-garment" id="next-garment"
                      data-action="next-garment" hidden>Next garment →</button>
                  </div>
                </section>
              </div>
              <figure class="bp-preview">
                ${preview ? `<img src="${escape(preview)}" alt="${escape(product.name + ' ' + (selected || ''))}" width="432" height="432">` : ''}
              </figure>
            </div>
          </div>
        </section>`;
    }

    function renderItemsSummary() {
      const bundle = draft.bundle;
      const total = pieceCount(bundle);
      return `
        <section class="bp-items">
          <div class="bp-head">
            <h3 tabindex="-1">Items – All selected</h3>
            <p>Your bundle is complete. ${total} of ${total} items selected.</p>
          </div>
          <p class="bp-complete">${total} / ${total} items</p>
          <div class="bp-split">
            <div class="bp-groups">
              ${bundle.items.map(item => `<button class="bp-group is-done" type="button" data-action="garment" data-code="${escape(item.code)}">
                <span class="bp-tick" aria-hidden="true">✓</span>
                <span>${escape(catalogue[item.code].short || catalogue[item.code].name)}</span>
                <b>${item.quantity} / ${item.quantity}</b>
              </button>`).join('')}
            </div>
            <div class="bp-breakdown">
              <h4>Size &amp; colour breakdown</h4>
              ${bundle.items.map(item => `
                <article>
                  <strong>${escape(catalogue[item.code].name)}</strong>
                  <div class="bp-review-shots">
                    ${reviewByColour(item.code).map(group => {
                      const src = colourImage(item.code, group.colour);
                      return `<figure class="bp-review-shot">
                        ${src ? `<img src="${escape(src)}" alt="${escape(group.colour)}" width="128" height="128">` : '<span class="bp-review-fallback" aria-hidden="true"></span>'}
                        <figcaption>
                          <b>${escape(group.colour)}</b>
                          <span>${escape(group.sizes.join(', '))}</span>
                        </figcaption>
                      </figure>`;
                    }).join('')}
                  </div>
                </article>`).join('')}
            </div>
          </div>
        </section>`;
    }

    function decorationChosen() {
      if (!draft.bundle.items.some(item => item.positions?.length)) return true;
      return draft.bundle.items.every(item => {
        const chosen = draft.decoration[item.code] || {};
        return (item.positions || []).some(name => chosen[name]);
      });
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
        : '';
      return `
        <div class="upload-zone">
          <input class="visually-hidden" id="logo-file" type="file"
            accept=".png,.jpg,.jpeg,.pdf,.svg,.eps,.ai" aria-label="Upload your logo">
          ${preview}
          <label class="btn secondary" for="logo-file">${draft.logo ? 'Replace logo' : 'Upload your logo'}</label>
          ${draft.logo ? `<p class="file-name">${escape(draft.logo.name)}</p>
            <button class="text-action" type="button" data-action="remove-logo">Remove logo</button>`
            : '<p class="caption">PNG, JPG, PDF, SVG, EPS or AI.</p>'}
          <p class="error" role="alert">${escape(draft.fileError)}</p>
        </div>`;
    }

    function renderCustomise() {
      if (!draft.bundle.items.some(item => item.positions?.length)) {
        return `
          <ul class="bundle-lineup">
            ${draft.bundle.items.map(item => `<li>${item.quantity} × ${escape(catalogue[item.code].short)}</li>`).join('')}
          </ul>
          <div class="logo-standard">
            <h3 tabindex="-1">Add your bundle logo</h3>
            <p>Printing included</p>
          </div>
          ${renderUpload()}`;
      }
      const code = draft.activeCode;
      const offered = offeredPositions(code);
      const chosen = draft.decoration[code] || {};
      const methods = draft.bundle.methods.map(method => method.toLowerCase());
      return `
        <h3 tabindex="-1">Customise</h3>
        <p class="caption">Choose a print position, then upload the logo. Positions that are not in this bundle stay off.</p>
        <div class="pos-grid">
          ${offered.map(name => {
            const pick = chosen[name] || '';
            return `<article class="pos${pick ? ' is-on' : ''}">
              <div class="pos-photo">${photo(code)}</div>
              <h4>${name}</h4>
              ${['Embroidery', 'Print'].map(method => {
                const allowed = methods.includes(method.toLowerCase());
                return `<button class="pos-method ${method === 'Embroidery' ? 'emb' : 'print'}" type="button"
                  data-action="position" data-position="${name}" data-method="${method}"
                  aria-pressed="${pick === method}" ${allowed ? '' : 'disabled'}>${method}</button>`;
              }).join('')}
            </article>`;
          }).join('')}
        </div>
        ${renderUpload()}`;
    }

    function activeQuantity(size) {
      const code = draft.activeCode;
      return draft.selections[code].find(line => line.colour === draft.colours[code] && line.size === size)?.quantity ?? 0;
    }

    function changeQuantity(size, proposed, input) {
      const code = draft.activeCode;
      const colour = draft.colours[code];
      const item = draft.bundle.items.find(item => item.code === code);
      if (!draft.variants.get(code).skus.has(skuKey(colour, size))) return;
      draft.saveError = '';
      const existing = activeQuantity(size);
      const maximum = item.quantity - allocated(code) + existing;
      const quantity = Math.min(maximum, Math.max(0, Number.isFinite(proposed) ? Math.trunc(proposed) : 0));
      const otherLines = draft.selections[code].filter(line => line.colour !== colour || line.size !== size);
      if (quantity > 0) otherLines.push({colour, size, quantity});
      draft.selections[code] = otherLines;
      if (input && input.value !== '' && quantity !== proposed) input.value = quantity;
      const itemRemaining = item.quantity - allocated(code);
      if (itemRemaining === 0) {
        const next = draft.bundle.items.find(entry => allocated(entry.code) < entry.quantity);
        if (next) {
          chooseGarment(next.code);
          return;
        }
        draft.itemView = 'summary';
        renderStep();
        return;
      }
      draft.itemView = 'edit';
      refreshQuantities(input);
    }

    function refreshQuantities(activeInput) {
      const bundle = draft.bundle;
      const count = allocatedTotal();
      const code = draft.activeCode;
      const currentItem = bundle.items.find(item => item.code === code);
      const remaining = currentItem.quantity - allocated(code);
      const total = pieceCount(bundle);
      const full = total > 0 && count === total;
      const progress = get('quantity-progress');
      progress.setAttribute('aria-valuemax', total);
      progress.setAttribute('aria-valuenow', count);
      progress.classList.toggle('is-full', full);
      progress.querySelector('.qty-bar-fill').style.width = (total ? (count / total) * 100 : 0) + '%';
      progress.closest('.progress-row').classList.toggle('is-full', full);
      get('allocation-progress').innerHTML = `<strong>${count} / ${total}</strong> allocated`;
      get('remaining').textContent = remaining === 0 ? '✓ Complete' : remaining + ' remaining';
      for (const item of bundle.items) {
        const counter = [...stepContent.querySelectorAll('[data-counter]')].find(node => node.dataset.counter === item.code);
        if (!counter) continue;
        const assigned = allocated(item.code);
        counter.textContent = assigned + ' / ' + item.quantity;
        counter.classList.toggle('complete', assigned === item.quantity);
      }
      for (const input of stepContent.querySelectorAll('[data-quantity]')) {
        const size = input.dataset.quantity;
        const quantity = activeQuantity(size);
        input.max = quantity + remaining;
        if (input !== activeInput) input.value = quantity;
        input.previousElementSibling.disabled = quantity === 0;
        input.nextElementSibling.disabled = remaining === 0;
      }
      const lines = draft.selections[code];
      draft.selectionPage = Math.max(0, Math.min(draft.selectionPage, lines.length - 1));
      const index = draft.selectionPage;
      const line = lines[index];
      get('selected-lines').innerHTML = line ? `
        <button class="allocation" type="button" data-action="remove-variant" data-index="${index}"
          aria-label="Remove ${line.quantity} ${escape(line.colour)} ${escape(line.size)}">
          ${escape(line.colour)} · ${escape(line.size)} ×${line.quantity} <span aria-hidden="true">×</span>
        </button>${pager('selections', 'Selected variant pages', index, lines.length)}` : '';
      get('next-garment').hidden = remaining > 0 || quantitiesComplete();
      refreshFooter();
    }

    function chooseGarment(code) {
      if (!draft.bundle.items.some(item => item.code === code)) return;
      draft.activeCode = code;
      draft.itemView = 'edit';
      draft.colourPage = null;
      draft.selectionPage = 0;
      renderStep();
      stepContent.querySelector('.bp-group[aria-pressed="true"], .bp-swatch[aria-pressed="true"]')?.focus({preventScroll: true});
    }

    function chooseColour(colour) {
      if (!draft.variants.get(draft.activeCode).colours.includes(colour)) return;
      draft.colours[draft.activeCode] = colour;
      renderStep();
      stepContent.querySelector('[data-colour][aria-pressed="true"]')?.focus({preventScroll: true});
    }

    function focusPager(action, alternate) {
      (stepContent.querySelector(`[data-action="${action}"]:not(:disabled)`) ||
        stepContent.querySelector(`[data-action="${alternate}"]:not(:disabled)`))?.focus({preventScroll: true});
    }

    function renderLogo() {
      const methods = draft.bundle.methods;
      const notes = draft.notes.slice(0, 500);
      return `
        <section class="bp-logo">
          <h3 tabindex="-1">Add your logo</h3>
          <p>Upload your company logo and add any notes for your bundle.</p>
          ${methods.length === 1 ? '<p class="inclusion">Printing included</p>' : `
            <fieldset><legend>Application method</legend>
              <div class="methods">${methods.map(method => `
                <label class="method"><input type="radio" name="method" value="${method}"
                  ${draft.method === method ? 'checked' : ''}> ${method}</label>`).join('')}
              </div>
            </fieldset>`}
          ${renderUpload()}
          <label class="notes-label" for="notes">Additional notes <span>(optional)</span>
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
      const fromColour = product && product.images ? product.images.get(colour) : '';
      return fromColour || (catalogue[code] && catalogue[code].image) || '';
    }

    function reviewByColour(code) {
      const groups = new Map();
      (draft.selections[code] || []).forEach(line => {
        const group = groups.get(line.colour) || {colour: line.colour, sizes: []};
        group.sizes.push(line.size + ' ×' + line.quantity);
        groups.set(line.colour, group);
      });
      return [...groups.values()];
    }

    function renderReview() {
      ensureLogoPreview();
      const bundle = draft.bundle;
      const logoName = draft.logo?.name || 'No logo yet';
      return `
        <section class="bp-review">
          <h3 tabindex="-1">Review your bundle</h3>
          <p>Check your items, sizes, colours and logo before adding to basket.</p>
          ${bundle.items.map(item => `
            <article class="bp-review-row">
              <div class="bp-review-main">
                <p class="bp-review-title"><strong>${escape(catalogue[item.code].name)}</strong> <span>${item.quantity} items</span></p>
                <div class="bp-review-shots">
                  ${reviewByColour(item.code).map(group => {
                    const src = colourImage(item.code, group.colour);
                    return `<figure class="bp-review-shot">
                      ${src ? `<img src="${escape(src)}" alt="${escape(group.colour)}" width="128" height="128">` : '<span class="bp-review-fallback" aria-hidden="true"></span>'}
                      <figcaption>
                        <b>${escape(group.colour)}</b>
                        <span>${escape(group.sizes.join(', '))}</span>
                      </figcaption>
                    </figure>`;
                  }).join('')}
                </div>
              </div>
              <button class="text-action" type="button" data-action="edit-garment" data-code="${escape(item.code)}">Edit</button>
            </article>`).join('')}
          <article class="bp-review-row">
            <div class="bp-review-main">
              <div class="bp-review-shots">
                <figure class="bp-review-shot">
                  ${draft.logoUrl
                    ? `<img class="logo-preview" src="${escape(draft.logoUrl)}" alt="Preview of ${escape(logoName)}" width="128" height="128">`
                    : '<span class="bp-review-fallback" aria-hidden="true"></span>'}
                  <figcaption>
                    <b>Uploaded logo</b>
                    <span>${escape(logoName)}</span>
                    ${draft.notes.trim() ? `<p class="review-note">${escape(draft.notes.trim())}</p>` : ''}
                  </figcaption>
                </figure>
              </div>
            </div>
            <button class="text-action" type="button" data-action="step" data-step="2">Edit</button>
          </article>
        </section>`;
    }

    function refreshFooter() {
      const bundle = draft.bundle;
      const last = draft.step === stepNames.length - 1;
      const labels = ['Build your bundle', 'Continue to logo', 'Review your bundle', draft.lineId ? 'Save bundle' : 'Add bundle to basket'];
      continueButton.className = 'bp-next';
      continueButton.innerHTML = (saving && last ? 'Saving…' : labels[draft.step]) + ' <span aria-hidden="true">→</span>';
      get('back').hidden = draft.step === 0;
      get('bundle-title').textContent = money(bundle.incVat) + ' incl. VAT';
      get('bundle-caption').textContent = pieceCount(bundle) + ' items';
      let status = '';
      let ready = true;
      if (draft.step === 1 && !quantitiesComplete()) {
        const left = pieceCount(bundle) - allocatedTotal();
        status = left + ' left';
        ready = false;
      }
      if (draft.step === 2) {
        if (!decorationChosen()) status = 'Choose a print position to continue.';
        else if (!logoComplete()) status = 'Upload your logo to continue.';
        ready = decorationChosen() && logoComplete();
      }
      if (last) ready = quantitiesComplete() && decorationChosen() && logoComplete();
      continueButton.disabled = saving || !ready;
      get('step-status').textContent = status || (saving ? 'Checking your bundle…' : draft.saveError || '');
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
          itemCount: pieceCount(bundle),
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
      if (draft.step < stepNames.length - 1) {
        goToStep(draft.step + 1);
      } else if (quantitiesComplete() && decorationChosen() && logoComplete()) {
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

    document.addEventListener('click', event => {
      if (saving && popupOpen && bundleDrawer.contains(event.target)) return;
      const card = event.target.closest('.bundle-card');
      if (card && !popupOpen) {
        armBundle(card);
        return;
      }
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
        case 'garment': chooseGarment(button.dataset.code); break;
        case 'edit-garment':
          draft.step = 1;
          chooseGarment(button.dataset.code);
          break;
        case 'colour': chooseColour(button.dataset.colour); break;
        case 'family': {
          draft.family = button.dataset.family;
          draft.colourPage = null;
          renderStep();
          stepContent.querySelector('.p2-filter-chip[aria-pressed="true"]')?.focus({preventScroll: true});
          break;
        }
        case 'previous-colours':
        case 'next-colours': {
          draft.colourPage = Number(button.dataset.page);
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
          changeQuantity(size, activeQuantity(size) + (action === 'increase' ? 1 : -1));
          break;
        }
        case 'remove-variant':
          draft.selections[draft.activeCode].splice(Number(button.dataset.index), 1);
          refreshQuantities();
          break;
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
      if (input.matches('[data-quantity]')) input.value = activeQuantity(input.dataset.quantity);
      if (input.name === 'method') {
        draft.method = input.value;
        refreshFooter();
      }
      if (input.id === 'logo-file' && input.files.length > 0) {
        const file = input.files[0];
        if (artworkAccepted(file)) {
          attachLogo(file);
        } else {
          draft.fileError = 'Choose a PNG, JPG, PDF, SVG, EPS or AI file.';
        }
        renderStep();
      }
    });

    document.addEventListener('keydown', event => {
      const card = event.target.closest('.bundle-card');
      if (!card || popupOpen) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        armBundle(card);
      }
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
