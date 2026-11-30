(function () {
    'use strict';

    /*
     * Deals: products currently on supplier promotion, from GET /api/products/promotions.
     *
     *  1. A "Deals" button in the header (next to "Get a quote") opens a dropdown of
     *     the best-selling offers, with a link to the full Offers page.
     *  2. Any element with data-deals-box renders the same cards inline, so the deals
     *     can be placed anywhere:  <div data-deals-box data-limit="8"></div>
     *
     * The API decides what counts as a deal, so when supplier discount percentages
     * are added the cards show them (promotion.label) without changes here.
     */

    if (window.BrandedPcDealsInitialized) return;
    window.BrandedPcDealsInitialized = true;

    var OFFERS_PATH = '/shop-pc?flag=offers';
    var DROPDOWN_LIMIT = 8;
    var CLOSE_DELAY_MS = 200;
    var requests = Object.create(null);

    function apiBase() {
        var base = typeof window.resolveBrandedApiBase === 'function'
            ? window.resolveBrandedApiBase()
            : (window.API_BASE_URL || 'https://api.brandeduk.com');
        return String(base || 'https://api.brandeduk.com').replace(/\/+$/, '');
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function absolute(path) {
        return new URL(path, window.location.origin).href;
    }

    function productUrl(code) {
        var path = (window.BrandedShopRoute && typeof window.BrandedShopRoute.productUrl === 'function')
            ? window.BrandedShopRoute.productUrl(code)
            : '/product/' + encodeURIComponent(code);
        return absolute(path);
    }

    function viewAllUrl(data) {
        var view = data && data.viewAll;
        if (view && view.path) {
            var url = new URL(view.path, window.location.origin);
            Object.keys(view.query || {}).forEach(function (key) {
                url.searchParams.set(key, view.query[key]);
            });
            return url.href;
        }
        return absolute(OFFERS_PATH);
    }

    function fallbackImage() {
        return absolute('/brandedukv15-child/assets/images/ui/no-image.png');
    }

    function load(limit) {
        var key = String(limit);
        if (!requests[key]) {
            requests[key] = fetch(apiBase() + '/api/products/promotions?limit=' + encodeURIComponent(limit))
                .then(function (response) {
                    if (!response.ok) throw new Error('Deals request failed');
                    return response.json();
                })
                .catch(function (error) {
                    delete requests[key];
                    throw error;
                });
        }
        return requests[key];
    }

    function card(item) {
        var code = item.code || '';
        var price = Number(item.price);
        var badge = item.promotion && item.promotion.label ? item.promotion.label : 'Offer';
        return '<a class="pcd-card" href="' + escapeHtml(productUrl(code)) + '" data-code="' + escapeHtml(code) + '">' +
            '<span class="pcd-card__media">' +
                '<img src="' + escapeHtml(item.image || fallbackImage()) + '" alt="" loading="lazy" decoding="async"' +
                ' onerror="this.onerror=null;this.style.visibility=\'hidden\'">' +
                '<span class="pcd-card__badge">' + escapeHtml(badge) + '</span>' +
            '</span>' +
            '<span class="pcd-card__name">' + escapeHtml(item.name || code) + '</span>' +
            '<span class="pcd-card__meta">' + escapeHtml([item.brand, code].filter(Boolean).join(' · ')) + '</span>' +
            (Number.isFinite(price) && price > 0
                ? '<span class="pcd-card__price">From <strong>£' + price.toFixed(2) + '</strong> ex. VAT</span>'
                : '') +
        '</a>';
    }

    function grid(data) {
        var items = Array.isArray(data && data.items) ? data.items : [];
        if (!items.length) {
            return '<p class="pcd-empty">No offers right now. Please check back soon.</p>';
        }
        return '<div class="pcd-grid">' + items.map(card).join('') + '</div>';
    }

    function footer(data) {
        var total = Number(data && data.total) || 0;
        return '<a class="pcd-all" href="' + escapeHtml(viewAllUrl(data)) + '">' +
            (total ? 'See all ' + total.toLocaleString('en-GB') + ' offers' : 'See all offers') + ' →</a>';
    }

    function failed() {
        return '<p class="pcd-empty">Offers could not be loaded. ' +
            '<a href="' + escapeHtml(absolute(OFFERS_PATH)) + '">See all offers →</a></p>';
    }

    function rememberProduct(event) {
        var link = event.target.closest && event.target.closest('.pcd-card');
        if (!link || !link.dataset.code) return;
        try { window.sessionStorage.setItem('selectedProduct', link.dataset.code); } catch (error) { /* ignore */ }
    }

    // ------------------------------------------------------------------
    // 1. Header button + dropdown (desktop)
    // ------------------------------------------------------------------

    var TAG_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>';

    function initHeaderButton() {
        if (window.innerWidth < 700) return;
        var actions = document.querySelector('.site-header .searchbar-header__actions');
        if (!actions || actions.querySelector('.header-deals')) return;
        var anchor = actions.querySelector(':scope > .header-util-link');

        var wrap = document.createElement('div');
        wrap.className = 'header-deals';
        wrap.innerHTML =
            '<a class="header-util-link header-deals-link" href="' + escapeHtml(absolute(OFFERS_PATH)) + '"' +
                ' aria-haspopup="true" aria-expanded="false" aria-label="Deals">' + TAG_ICON + 'Deals</a>' +
            '<div class="pcd-panel" role="region" aria-label="Deals on now" hidden>' +
                '<div class="pcd-head"><strong>Deals on now</strong><span>Best-selling products on supplier offer</span></div>' +
                '<div class="pcd-body"><div class="pcd-loading">Loading offers…</div></div>' +
            '</div>';
        actions.insertBefore(wrap, anchor || null);

        var trigger = wrap.querySelector('.header-deals-link');
        var panel = wrap.querySelector('.pcd-panel');
        var body = wrap.querySelector('.pcd-body');
        var closeTimer = null;
        var loaded = false;

        function fill() {
            if (loaded) return;
            loaded = true;
            load(DROPDOWN_LIMIT).then(function (data) {
                body.innerHTML = grid(data) + footer(data);
            }).catch(function () {
                loaded = false;
                body.innerHTML = failed();
            });
        }

        function open() {
            clearTimeout(closeTimer);
            fill();
            panel.hidden = false;
            wrap.classList.add('is-open');
            trigger.setAttribute('aria-expanded', 'true');
        }

        function close() {
            panel.hidden = true;
            wrap.classList.remove('is-open');
            trigger.setAttribute('aria-expanded', 'false');
        }

        function closeSoon() {
            clearTimeout(closeTimer);
            closeTimer = setTimeout(close, CLOSE_DELAY_MS);
        }

        wrap.addEventListener('mouseenter', open);
        wrap.addEventListener('mouseleave', closeSoon);
        wrap.addEventListener('focusin', open);
        wrap.addEventListener('focusout', function (event) {
            if (!wrap.contains(event.relatedTarget)) closeSoon();
        });
        wrap.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                close();
                trigger.focus();
            }
        });
        // Touch screens: first tap opens the dropdown, second tap follows the link.
        trigger.addEventListener('click', function (event) {
            if (panel.hidden) {
                event.preventDefault();
                open();
            }
        });
        document.addEventListener('click', function (event) {
            if (!wrap.contains(event.target)) close();
        });
        panel.addEventListener('click', rememberProduct);

        // Warm the request when the page is idle so the first hover is instant.
        var warm = function () { load(DROPDOWN_LIMIT).catch(function () {}); };
        if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 5000 });
        else setTimeout(warm, 3000);
    }

    // ------------------------------------------------------------------
    // 2. Inline boxes anywhere on a page: <div data-deals-box data-limit="8">
    // ------------------------------------------------------------------

    function initBoxes() {
        var boxes = document.querySelectorAll('[data-deals-box]:not([data-deals-ready])');
        Array.prototype.forEach.call(boxes, function (box) {
            box.setAttribute('data-deals-ready', 'true');
            box.classList.add('pcd-box');
            var limit = Math.min(48, Math.max(1, parseInt(box.getAttribute('data-limit'), 10) || DROPDOWN_LIMIT));
            box.innerHTML = '<div class="pcd-loading">Loading offers…</div>';
            box.addEventListener('click', rememberProduct);
            load(limit).then(function (data) {
                box.innerHTML = grid(data) + footer(data);
            }).catch(function () {
                box.innerHTML = failed();
            });
        });
    }

    window.BrandedDeals = { refresh: initBoxes, load: load };

    function init() {
        initHeaderButton();
        initBoxes();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
