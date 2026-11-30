// order-integration.js
// To integrate order popup into home-pc.html

(function() {
    'use strict';

    const PRODUCT_IMAGE_FALLBACK = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">' +
        '<rect width="800" height="800" fill="#f5f7fa"/>' +
        '<path d="M278 315h244v190H278z" fill="none" stroke="#c7cfdb" stroke-width="12"/>' +
        '<circle cx="345" cy="375" r="24" fill="#c7cfdb"/>' +
        '<path d="m300 476 72-72 55 52 38-36 57 56" fill="none" stroke="#c7cfdb" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<text x="400" y="570" text-anchor="middle" fill="#667085" font-family="Arial,sans-serif" font-size="28">Image coming soon</text>' +
        '</svg>'
    );
    const productDetailRequests = new Map();
    let activeProductRequest = 0;

    function getApiBase() {
        if (typeof window.resolveBrandedApiBase === 'function') {
            return window.resolveBrandedApiBase();
        }
        return String(window.API_BASE_URL || 'https://api.brandeduk.com').replace(/\/+$/, '');
    }

    function fetchJson(url) {
        return fetch(url).then(function (response) {
            if (!response.ok) throw new Error('Product request failed');
            return response.json();
        });
    }

    function getCatalogueProduct(code) {
        const cached = window.BrandedPcProductCache && window.BrandedPcProductCache[code];
        if (cached) return Promise.resolve(cached);

        return fetchJson(getApiBase() + '/api/products?q=' + encodeURIComponent(code) + '&limit=1')
            .then(function (payload) {
                const items = Array.isArray(payload && payload.items)
                    ? payload.items
                    : (Array.isArray(payload) ? payload : []);
                const product = items.find(function (item) {
                    return item && String(item.code || item.style_code || '') === String(code);
                }) || items[0] || null;
                if (product) {
                    window.BrandedPcProductCache = window.BrandedPcProductCache || {};
                    window.BrandedPcProductCache[code] = product;
                }
                return product;
            });
    }

    function requestProductData(code, includeCatalogue) {
        const cacheKey = code + ':' + (includeCatalogue ? 'full' : 'detail');
        if (productDetailRequests.has(cacheKey)) return productDetailRequests.get(cacheKey);

        const request = Promise.allSettled([
            fetchJson(getApiBase() + '/api/products/' + encodeURIComponent(code)),
            includeCatalogue ? getCatalogueProduct(code) : Promise.resolve(null)
        ]).then(function (results) {
            return {
                fullData: results[0].status === 'fulfilled' ? results[0].value : null,
                catalogueProduct: results[1].status === 'fulfilled' ? results[1].value : null
            };
        }).finally(function () {
            productDetailRequests.delete(cacheKey);
        });

        productDetailRequests.set(cacheKey, request);
        return request;
    }

    function getProductImageCandidates(product) {
        const candidates = [];

        function add(value) {
            const url = String(value || '').trim();
            if (url && !candidates.includes(url)) candidates.push(url);
        }

        const modelFirst = collectGalleryImages(product);
        modelFirst.forEach(function (item) { add(item.url); });

        add(product.image);
        add(product.mainImage);
        add(product.main_image);
        add(product.imageUrl);
        add(product.image_url);

        const images = Array.isArray(product.images) ? product.images : [];
        images.filter(image => String(image && image.type || '').toLowerCase() === 'main')
            .forEach(image => add(image && (image.url || image.src)));

        const colours = Array.isArray(product.colors)
            ? product.colors
            : (Array.isArray(product.colours) ? product.colours : []);
        colours.filter(colour => String(colour && colour.name || '').trim().toLowerCase() === 'model')
            .forEach(colour => add(colour && (colour.main || colour.image || colour.thumb)));

        return candidates;
    }

    function setProductMainImage(product, candidates) {
        const image = document.getElementById('productMainImage');
        if (!image) return;

        const urls = candidates && candidates.length ? candidates.slice() : getProductImageCandidates(product);
        let candidateIndex = 0;

        image.onload = function() {
            image.classList.remove('is-image-fallback');
        };
        image.onerror = function() {
            if (candidateIndex < urls.length) {
                image.src = urls[candidateIndex++];
                return;
            }

            image.onerror = null;
            image.classList.add('is-image-fallback');
            image.src = PRODUCT_IMAGE_FALLBACK;
        };

        image.removeAttribute('src');
        if (urls.length) {
            image.src = urls[candidateIndex++];
        } else {
            image.classList.add('is-image-fallback');
            image.src = PRODUCT_IMAGE_FALLBACK;
        }
    }

    function isHumanModelShot(url, label) {
        const src = String(url || '');
        const name = String(label || '');
        const file = src.split('/').pop() || '';
        if (/_FT(\.|$)/i.test(file)) return false;
        if (/^(model|lifestyle|worn|on[\s-]?body|hero)$/i.test(name.trim())) return true;
        if (/LS\d+|lifestyle|onbody|on-body|worn|model[-_]?shot/i.test(src + ' ' + name)) return true;
        return false;
    }

    function collectGalleryImages(product) {
        const items = [];
        const seen = new Set();

        function push(url, label) {
            const src = String(url || '').trim();
            if (!src || seen.has(src)) return;
            if (!isHumanModelShot(src, label)) return;
            seen.add(src);
            items.push({ url: src, label: label || 'Model' });
        }

        const colours = Array.isArray(product.colors)
            ? product.colors
            : (Array.isArray(product.colours) ? product.colours : []);
        colours.forEach(function (colour) {
            const name = String(colour && colour.name || '').trim();
            push(colour && (colour.main || colour.image || colour.thumb), name || 'Model');
        });

        const images = Array.isArray(product.images) ? product.images : [];
        images.forEach(function (image) {
            push(image && (image.url || image.src), image && (image.type || image.label) || 'Model');
        });

        push(product.image || product.mainImage || product.main_image, 'Model');
        return items.slice(0, 8);
    }

    function renderProductGallery(product) {
        const carousel = document.getElementById('productThumbsCarousel');
        const mainImage = document.getElementById('productMainImage');
        if (!carousel || !mainImage) return;

        const gallery = collectGalleryImages(product);
        carousel.innerHTML = '';
        carousel.hidden = gallery.length < 2;

        if (!gallery.length) {
            setProductMainImage(product);
            return;
        }

        mainImage.src = gallery[0].url;
        mainImage.alt = (product.name || 'Product') + ' — ' + gallery[0].label;

        gallery.forEach(function (item, index) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'product-thumb' + (index === 0 ? ' is-active' : '');
            btn.setAttribute('role', 'option');
            btn.setAttribute('aria-label', item.label);
            btn.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
            btn.innerHTML = '<img src="' + item.url.replace(/"/g, '&quot;') + '" alt="">';
            btn.addEventListener('click', function () {
                mainImage.src = item.url;
                mainImage.alt = (product.name || 'Product') + ' — ' + item.label;
                carousel.querySelectorAll('.product-thumb').forEach(function (el) {
                    el.classList.remove('is-active');
                    el.setAttribute('aria-selected', 'false');
                });
                btn.classList.add('is-active');
                btn.setAttribute('aria-selected', 'true');
            });
            carousel.appendChild(btn);
        });
    }

    function shortFabricLabel(fabric) {
        const text = String(fabric || '').trim();
        if (!text) return '';
        // Prefer first sentence / clause before composition lists explode
        const first = text.split(/[.;]/)[0] || text;
        return first.trim().slice(0, 42);
    }

    function getProductSizeList(product) {
        const fromSizes = Array.isArray(product.sizes)
            ? product.sizes.map(function (s) { return String(s || '').trim(); }).filter(Boolean)
            : [];
        if (fromSizes.length) return Array.from(new Set(fromSizes));

        const fromVariants = Array.isArray(product.variants)
            ? product.variants.map(function (v) { return String(v && v.size || '').trim(); }).filter(Boolean)
            : [];
        if (fromVariants.length) return Array.from(new Set(fromVariants));

        return [];
    }

    function renderFeatureStack(product) {
        const fabric = (product.details && product.details.fabric) || product.fabric || product.composition || '';
        const care = (product.details && product.details.care) || product.care || '';
        const description = String(product.description || '');
        const sizes = getProductSizeList(product);

        const materialEl = document.getElementById('p1FeatureMaterial');
        const sizeEl = document.getElementById('p1FeatureSize');
        const careEl = document.getElementById('p1FeatureCare');

        if (materialEl) {
            const label = shortFabricLabel(fabric);
            if (label) {
                materialEl.hidden = false;
                const title = document.getElementById('p1FeatureMaterialTitle');
                const sub = document.getElementById('p1FeatureMaterialSub');
                if (title) title.textContent = label;
                if (sub) sub.textContent = 'Premium feel, everyday wear';
            } else {
                materialEl.hidden = true;
            }
        }

        if (sizeEl) {
            if (sizes.length) {
                sizeEl.hidden = false;
                const title = document.getElementById('p1FeatureSizeTitle');
                const sub = document.getElementById('p1FeatureSizeSub');
                const isOne = sizes.length === 1 && /one\s*size|os|onesize/i.test(sizes[0]);
                const sizeLabel = isOne
                    ? 'One size'
                    : (sizes.length === 1 ? sizes[0] : (sizes.length + ' sizes'));
                if (title) title.textContent = sizeLabel;
                if (sub) {
                    sub.textContent = isOne
                        ? 'A comfortable fit for all'
                        : sizes.join(' · ');
                }
                const p2Size = document.getElementById('p2SizeLine');
                if (p2Size) p2Size.textContent = isOne ? 'One size' : sizes.join(' · ');
            } else {
                sizeEl.hidden = true;
            }
        }

        if (careEl) {
            const washable = /wash/i.test(care) || /machine wash/i.test(description);
            if (washable || care) {
                careEl.hidden = false;
                const title = document.getElementById('p1FeatureCareTitle');
                const sub = document.getElementById('p1FeatureCareSub');
                if (title) title.textContent = washable ? 'Machine washable' : care.slice(0, 36);
                if (sub) sub.textContent = washable ? 'Easy care, long lasting' : 'Care guidance';
            } else {
                careEl.hidden = true;
            }
        }
    }

    // Badge colour family per accreditation slug; anything unmatched uses the neutral style.
    var ACCREDITATION_TONES = [
        { tone: 'eco', pattern: /organic|recycl|recylced|gots|grs|ocs|rcs|tencel|better-cotton|bci|polylana|bluesign|made-in-green|sustainable|b-corp|iso-?14001/ },
        { tone: 'vegan', pattern: /vegan|certified-down|rds/ },
        { tone: 'safety', pattern: /oeko-tex|reach/ },
        { tone: 'ethical', pattern: /fair|amfori|bsci|sedex|wrap|fla|eti|ethical|sa8000|rsc|fama|global-compact|usctp/ }
    ];

    // Logo file per API accreditation slug. Licensed-only marks (GRS, OCS, RCS, RDS,
    // PETA-Approved Vegan, ...) have no public artwork and fall back to a text badge.
    var ACCREDITATION_LOGO_DIR = 'brandedukv15-child/assets/images/ui/accreditations/';
    var ACCREDITATION_LOGOS = {
        'amfori-bsci': 'amfori-bsci.png',
        'reach': 'reach.png',
        'reach-1': 'reach.png',
        'sedex': 'sedex.png',
        'sedex-1': 'sedex.png',
        'oeko-tex': 'oeko-tex.svg',
        'oeko-tex-standard-100': 'oeko-tex-standard-100.svg',
        'oeko-tex-garment-licence': 'oeko-tex-standard-100.svg',
        'oeko-tex-garment-recycled-licence': 'oeko-tex-standard-100.svg',
        'oeko-tex-home-licence': 'oeko-tex-standard-100.svg',
        'oeko-tex-home-recycled-licence': 'oeko-tex-standard-100.svg',
        'oeko-tex-step': 'oeko-tex-step.svg',
        'oeko-tex-made-in-green': 'oeko-tex-made-in-green.svg',
        'fair-wear-foundation': 'fair-wear-foundation.svg',
        'gots-licence': 'gots.svg',
        'b-corp': 'b-corp.svg',
        'better-cotton': 'better-cotton.svg',
        'bci-better-cotton-initiative': 'better-cotton.svg',
        'bluesign': 'bluesign.png',
        'fair-labour-association': 'fla.svg',
        'fair-labour-association-fla': 'fla.svg',
        'fair-labour-association-fla-': 'fla.svg',
        'wrap': 'wrap.svg',
        'ethical-trading-initiative': 'eti.svg',
        'ethical-trading-initiative-eti': 'eti.svg',
        'sa8000': 'sa8000.png',
        'usctp': 'usctp.png',
        'sustainable-apparel-coalition': 'cascale.svg',
        'rsc-accord': 'rsc.png',
        'tenceltm': 'tencel.svg',
        'iso14001': 'iso-14001.svg',
        'iso-14001': 'iso-14001.svg',
        'recycled': 'recycled.svg',
        'recylced': 'recycled.svg',
        'certified-recycled': 'recycled.svg',
        'organic': 'organic.svg',
        'certified-organic': 'organic.svg',
        'vegan-tested': 'vegan.svg'
    };

    var accreditationCache = {};
    var currentAccreditationCode = '';

    function accreditationTone(slug) {
        var match = ACCREDITATION_TONES.find(function (entry) { return entry.pattern.test(slug); });
        return match ? match.tone : 'neutral';
    }

    function accreditationBadge(item) {
        const name = String(item.name || item.slug).trim();
        const logo = ACCREDITATION_LOGOS[item.slug];
        if (logo) {
            const wrap = document.createElement('span');
            wrap.className = 'product-accreditation-logo';
            wrap.title = name;
            const img = document.createElement('img');
            img.src = ACCREDITATION_LOGO_DIR + logo;
            img.alt = name;
            img.loading = 'lazy';
            img.onerror = function () { wrap.replaceWith(accreditationChip(item)); };
            wrap.appendChild(img);
            return wrap;
        }
        return accreditationChip(item);
    }

    function accreditationChip(item) {
        const badge = document.createElement('span');
        badge.className = 'product-accreditation-chip product-accreditation-chip--' + accreditationTone(item.slug);
        badge.textContent = String(item.name || item.slug).trim();
        return badge;
    }

    function renderAccreditations(list) {
        const wrap = document.getElementById('productAccreditations');
        const row = document.getElementById('productAccreditationsRow');
        if (!wrap || !row) return;

        row.innerHTML = '';
        row.className = 'product-accreditations-row product-accreditations-row--badges';
        if (!list || !list.length) {
            wrap.hidden = true;
            return;
        }

        const seenLogos = {};
        list.slice().sort(function (a, b) {
            return (ACCREDITATION_LOGOS[a.slug] ? 0 : 1) - (ACCREDITATION_LOGOS[b.slug] ? 0 : 1);
        }).forEach(function (item) {
            const logo = ACCREDITATION_LOGOS[item.slug];
            if (logo && seenLogos[logo]) return;
            if (logo) seenLogos[logo] = true;
            row.appendChild(accreditationBadge(item));
        });
        wrap.hidden = false;
    }

    function fetchJson(url) {
        return fetch(url).then(function (res) { return res.ok ? res.json() : null; }).catch(function () { return null; });
    }

    function productListHasCode(data, code) {
        const items = (data && (data.items || data.products)) || [];
        return items.some(function (item) {
            return String(item && item.code || '').toUpperCase() === code;
        });
    }

    // The product detail endpoint has no accreditations, so read the facet counts for a
    // search on the product code, then confirm per slug when the search matches other products.
    function fetchProductAccreditations(code) {
        const apiBase = (window.API_BASE_URL || 'https://api.brandeduk.com').replace(/\/+$/, '');
        const q = encodeURIComponent(code);
        return Promise.all([
            fetchJson(apiBase + '/api/products/filters?q=' + q),
            fetchJson(apiBase + '/api/products?limit=5&q=' + q)
        ]).then(function (responses) {
            const filters = responses[0] && (responses[0].filters || responses[0]);
            const candidates = ((filters && filters.accreditations) || []).filter(function (entry) {
                return entry && entry.slug && Number(entry.count) > 0;
            });
            const search = responses[1];
            const items = (search && (search.items || search.products)) || [];
            if (!candidates.length || !productListHasCode(search, code)) return [];
            if (items.length === 1) return candidates;

            return Promise.all(candidates.map(function (entry) {
                return fetchJson(apiBase + '/api/products?limit=20&q=' + q + '&accreditations[]=' + encodeURIComponent(entry.slug))
                    .then(function (data) { return productListHasCode(data, code) ? entry : null; });
            })).then(function (results) { return results.filter(Boolean); });
        });
    }

    function loadProductAccreditations(productCode) {
        const code = String(productCode || '').trim().toUpperCase();
        currentAccreditationCode = code;
        renderAccreditations([]);
        if (!code) return Promise.resolve([]);

        if (!accreditationCache[code]) {
            accreditationCache[code] = fetchProductAccreditations(code).catch(function () {
                delete accreditationCache[code];
                return [];
            });
        }
        return accreditationCache[code].then(function (list) {
            if (currentAccreditationCode === code) renderAccreditations(list);
            return list;
        });
    }
    
    // Check if popup HTML is already in DOM
    if (!document.getElementById('orderPopup')) {
        // You need to load order.html content here or include it directly in home-pc.html
        console.error("Order popup HTML not found. Include order.html content in your page.");
    }
    
    // Open popup function
    window.openOrderPopup = function(productCode, productData = null) {
        const requestId = ++activeProductRequest;
        // Show popup immediately with whatever data we have
        $('#orderPopup').fadeIn(300);
        $('body').css('overflow', 'hidden').addClass('popup-open');
        
        // Reset to first page
        if (typeof window.goToPage === 'function') {
            window.goToPage(0);
        }

        // Fresh popup session AFTER goToPage so a leftover page-3 DOM cannot
        // re-sync old qtys. In-session BACK/forward still restores via
        // window.quantities; same-product partial→full reload keeps qty
        // because setupProductSizes only resets on product change.
        window.quantities = {};
        window._orderQtyProductKey = '';
        
        // Load partial data immediately if available (image, name, price)
        if (productData) {
            window.currentOrderProduct = productData;
            loadProductIntoPopup(productData);
        }
        
        // ALWAYS fetch the full single-product endpoint to get description, details.fabric, details.weight etc.
        const code = productCode || (productData && productData.code);
        if (!code) return;

        return requestProductData(code, true).then(function (result) {
            if (requestId !== activeProductRequest) return;

            const fullData = result.fullData;
            const catalogueProduct = productData || result.catalogueProduct;
            if (!fullData && !catalogueProduct) {
                loadFallbackProduct(code);
                return;
            }

            const merged = Object.assign({}, catalogueProduct || {}, productData || {}, fullData || {});
            if (fullData && String(fullData.description || '').trim()) {
                merged.description = fullData.description;
            }
            const hasColourPrices = fullData && Array.isArray(fullData.variants) && fullData.variants.length;
            if (hasColourPrices) {
                merged.variants = fullData.variants;
                if (Array.isArray(fullData.priceBreaks) && fullData.priceBreaks.length) {
                    merged.priceBreaks = fullData.priceBreaks;
                    delete merged._cataloguePriceBreaks;
                }
            } else {
                const pricingSource = catalogueProduct || productData || fullData || merged;
                ['price', 'basePrice', 'priceBreaks', 'tiers', 'priceTiers'].forEach(function (field) {
                    if (pricingSource[field] !== undefined) merged[field] = pricingSource[field];
                });
                if (Number.isFinite(Number(pricingSource.price)) &&
                    (!Number.isFinite(Number(pricingSource.basePrice)) || Number(pricingSource.basePrice) <= 0)) {
                    merged.basePrice = pricingSource.price;
                }
                if (catalogueProduct && Number.isFinite(Number(catalogueProduct.price))) {
                    merged.basePrice = catalogueProduct.price;
                }
            }
            if (window.BrandedColourPricing) {
                window.BrandedColourPricing.apply(merged, window.selectedColour || '');
            }

            window.currentOrderProduct = merged;
            window.BrandedPcProductCache = window.BrandedPcProductCache || {};
            window.BrandedPcProductCache[code] = merged;
            sessionStorage.setItem('selectedProductData', JSON.stringify(merged));
            loadProductIntoPopup(merged);
            if (window.current === 3 && typeof window.refreshPage4Summary === 'function') {
                window.refreshPage4Summary();
            }
        });

    };
    
    // Fallback product data (used only when API is fully unavailable)
    function loadFallbackProduct(productCode) {
        const fallbackProducts = {
            'GD002': {
                code: 'GD002',
                name: 'Ultra Cotton® adult t-shirt',
                brand: 'Gildan',
                price: 4.53,
                basePrice: 4.53,
                description: '100% cotton pre-shrunk jersey knit. Seamless twin needle 7/8" collar. Taped neck and shoulders. Twin needle sleeve and bottom hems. Quarter turned to eliminate centre crease. Tearaway label. Classic fit.',
                details: {
                    fabric: '100% US Cotton. Ash: 99% US Cotton, 1% Polyester. Sport Grey: 90% US Cotton, 10% Polyester. Heathers, Safety Colours: 50% US Cotton, 50% Polyester',
                    weight: 'White 193gsm, Colours 203gsm',
                    sizeDescription: 'S 34/36" M 38/40" L 42/44" XL 46/48" 2XL 50/52" 3XL 54/56" 4XL* 58/60" 5XL* 62/64"'
                },
                sizes: ["S","M","L","XL","2XL","3XL","4XL","5XL"],
                priceBreaks: [
                    {min:1,max:9,price:4.53,percentage:0},
                    {min:10,max:24,price:4.08,percentage:10},
                    {min:25,max:49,price:3.94,percentage:13},
                    {min:50,max:99,price:3.85,percentage:15},
                    {min:100,max:249,price:3.71,percentage:18},
                    {min:250,max:99999,price:3.67,percentage:19}
                ],
                image: "https://cdn.pimber.ly/public/asset/raw/571f95845f13380f0056d06a/fc1e389e/6748416615b286ee281f13ae/GD002_LS00_2025.jpg"
            }
        };

        // Keep the requested code visible when a product endpoint is missing,
        // so the UI does not silently jump to a different SKU.
        const requestedCode = String(productCode || '').trim().toUpperCase();
        const genericFallback = {
            code: requestedCode || 'UNKNOWN',
            name: requestedCode ? ('Product ' + requestedCode) : 'Selected product',
            brand: '',
            price: 0,
            basePrice: 0,
            description: 'We could not load full product details for this code right now. Please return to the catalogue and open the item from the product card.',
            details: {
                fabric: '',
                weight: '',
                sizeDescription: ''
            },
            sizes: ["S", "M", "L", "XL", "2XL"],
            colors: [
                { name: 'Black', hex: '#000000' },
                { name: 'White', hex: '#FFFFFF' },
                { name: 'Navy', hex: '#001F3F' },
                { name: 'Red', hex: '#FF4136' }
            ],
            priceBreaks: [{ min: 1, max: 99999, price: 0, percentage: 0 }],
            image: "https://cdn.pimber.ly/public/asset/raw/571f95845f13380f0056d06a/fc1e389e/6748416615b286ee281f13ae/GD002_LS00_2025.jpg"
        };

        const product = fallbackProducts[requestedCode] || genericFallback;
        window.currentOrderProduct = product;
        loadProductIntoPopup(product);
    }
    
    // Close popup
    window.closeOrderPopup = function() {
        $('#orderPopup').fadeOut(300);
        $('body').css('overflow', 'auto').removeClass('popup-open');
    };
    
    // 250+ break: open-ended tier (max >= 99999), otherwise the highest minimum.
    function volumeFromAmount(product, fallback) {
        var breaks = Array.isArray(product && product.priceBreaks) ? product.priceBreaks : [];
        var parsed = breaks.map(function (tier) {
            var price = parseFloat(tier && (tier.price != null ? tier.price : tier.unitPrice));
            var min = Number(tier && (tier.min != null ? tier.min : (tier.minQty != null ? tier.minQty : tier.qty))) || 0;
            var max = Number(tier && (tier.max != null ? tier.max : tier.maxQty)) || 0;
            return { price: price, min: min, max: max };
        }).filter(function (tier) {
            return Number.isFinite(tier.price) && tier.price > 0;
        });
        if (!parsed.length) return fallback;
        var openEnded = parsed.filter(function (tier) { return tier.max >= 99999; });
        var pool = openEnded.length ? openEnded : parsed;
        pool.sort(function (a, b) {
            if (b.min !== a.min) return b.min - a.min;
            return a.price - b.price;
        });
        return pool[0].price;
    }

    // Mode of per-colour sell prices. A colour is discounted at 5% or more under that mode.
    function colourDiscountPercents(product) {
        var prices = window.BrandedColourPricing && typeof window.BrandedColourPricing.colourPrices === 'function'
            ? window.BrandedColourPricing.colourPrices(product)
            : null;
        var names = prices ? Object.keys(prices) : [];
        if (!names.length) return {};
        var counts = {};
        var seen = [];
        names.forEach(function (name) {
            var value = prices[name];
            var key = value.toFixed(2);
            if (!counts[key]) {
                counts[key] = { count: 0, value: value };
                seen.push(key);
            }
            counts[key].count += 1;
        });
        var normal = 0;
        var normalCount = 0;
        seen.forEach(function (key) {
            var entry = counts[key];
            if (entry.count > normalCount || (entry.count === normalCount && entry.value > normal)) {
                normal = entry.value;
                normalCount = entry.count;
            }
        });
        var badges = {};
        if (!(normal > 0)) return badges;
        names.forEach(function (name) {
            var colourPrice = prices[name];
            if (!(colourPrice > 0)) return;
            var ratio = 1 - (colourPrice / normal);
            if (ratio >= 0.05) badges[name] = Math.round(ratio * 100);
        });
        return badges;
    }

    function colourOffBadgeHtml(colorName, discounts) {
        var percent = discounts && discounts[String(colorName || '').trim().toLowerCase()];
        if (!percent) return '';
        return '<span class="colour-off-badge">' + percent + '% OFF</span>';
    }

    // Load product data into popup
    function loadProductIntoPopup(product) {
        console.log('Loading product into popup:', product);

        const imageCandidates = getProductImageCandidates(product);
        if (!product.image && imageCandidates.length) {
            product.image = imageCandidates[0];
        }

        $('#p3InitialActions').show();
        $('#addQuoteSuccess').hide();
        $('#btnAddToQuote').show();
        
        // Set global product data
        if (typeof window.setProductData === 'function') {
            window.setProductData(product);
        }
        
        // Title & code
        $("#productTitle").text(product.name);
        const code = product.code || product.sku || '';
        $("#productCodeDisplay").text(code);
        $("#productCode").text(code);
        $("#productName").text(product.name);
        $("#p3ProductCode").text(code);
        $("#p3ProductName").text(product.name || 'Product');
        
        // Page 2 identity bar
        $("#p2ProductCode").text(code);
        $("#p2ProductName").text(product.name);
        // Page 4 & 5 identity bars
        $("#p4ProductCode, #p5ProductCode").text(code);
        $("#p4ProductName, #p5ProductName").text(product.name);
        
        // Brand: logo or text (Page 1 + Page 2 + Page 4 + Page 5)
        const brandName = product.brand || '';
        $("#productBrand").text(brandName);
        $("#p2BrandText, #p4BrandText, #p5BrandText").text(brandName);
        if (brandName && typeof window.getBrandLogo === 'function') {
            const logoPath = window.getBrandLogo(brandName);
            if (logoPath) {
                $("#productBrandLogo").attr({src: logoPath, alt: brandName}).show();
                $("#p3BrandLogo").attr({src: logoPath, alt: brandName}).show();
                $("#productBrand").hide();
                $("#p2BrandLogo, #p4BrandLogo, #p5BrandLogo").attr({src: logoPath, alt: brandName}).show();
                $("#p2BrandText, #p4BrandText, #p5BrandText").hide();
            } else {
                $("#productBrandLogo").hide();
                $("#p3BrandLogo").hide();
                $("#productBrand").show();
                $("#p2BrandLogo, #p4BrandLogo, #p5BrandLogo").hide();
                $("#p2BrandText, #p4BrandText, #p5BrandText").show();
            }
        } else {
            $("#productBrandLogo").hide();
            $("#p3BrandLogo").hide();
            $("#productBrand").show();
            $("#p2BrandLogo, #p4BrandLogo, #p5BrandLogo").hide();
            $("#p2BrandText, #p4BrandText, #p5BrandText").show();
        }
        
        // Fabric
        const fabric = (product.details && product.details.fabric) || product.fabric || product.composition || '';
        if (fabric) {
            $("#productFabric").text(fabric);
            $("#p1FabricRow").show();
        } else {
            $("#p1FabricRow").hide();
        }
        
        // Weight — API often returns empty string; use static lookup as fallback
        const weightLookup = {
            'GD002': 'White 193gsm, Colours 203gsm',
            'GD005': 'White 175gsm, Colours 185gsm',
            'GD018': '280gsm',
            'GD040': '195gsm',
            'GD030': '150gsm'
        };
        const weight = (product.details && product.details.weight) || product.weight || weightLookup[product.code] || '';
        if (weight) {
            $("#productWeight").text(weight);
            $("#p1WeightRow").show();
        } else {
            $("#p1WeightRow").hide();
        }
        
        // Size description — API has sizes[] array but no measurements; use static lookup
        const sizeMeasureLookup = {
            'GD002': 'S 34/36" · M 38/40" · L 42/44" · XL 46/48" · 2XL 50/52" · 3XL 54/56" · 4XL* 58/60" · 5XL* 62/64"',
            'GD005': 'S 34/36" · M 38/40" · L 42/44" · XL 46/48" · 2XL 50/52" · 3XL 54/56" · 4XL* 58/60" · 5XL* 62/64"'
        };
        let sizeDesc = sizeMeasureLookup[product.code] || (product.details && product.details.sizeDescription) || product.sizeDescription || '';
        if (!sizeDesc && product.sizes && product.sizes.length > 0) {
            sizeDesc = product.sizes.join(' · ');
        } else if (!sizeDesc && product.colors && product.colors.length > 0) {
            const firstWithSizes = product.colors.find(c => c.sizes);
            if (firstWithSizes) sizeDesc = firstWithSizes.sizes.join(' · ');
        }
        if (sizeDesc) {
            $("#productSizeDesc").text(sizeDesc);
            $("#p1SizeRow").show();
        } else {
            $("#p1SizeRow").hide();
        }
        
        // Key Info
        const keyInfo = product.description || product.features || product.keyInfo || '';
        $("#productKeyInfo").text(keyInfo);

        // Only show the rating/review block when the API provides genuine review data — never fabricate a fallback.
        const rating = parseFloat(product.rating || product.averageRating || product.reviewRating);
        const reviewCount = parseInt(product.reviewCount || product.reviewsCount || product.reviewTotal, 10);
        const hasRealReviewData = Number.isFinite(rating) && Number.isFinite(reviewCount) && reviewCount > 0;
        const $ratingBlock = $("#productRatingValue").closest('.p1-rating');
        if (hasRealReviewData) {
            $("#productRatingValue").text(rating.toFixed(1));
            $("#productReviewCount").text('(' + reviewCount + ' reviews)');
            $ratingBlock.removeAttr('hidden');
        } else {
            $("#productRatingValue").text('');
            $("#productReviewCount").text('');
            $ratingBlock.attr('hidden', true);
        }
        
        // Volume cards keep the active ladder (normal colour until one is chosen).
        // With no colour selected, the headline From is the 250+ break, not the 1–9 price.
        const basePrice = parseFloat(product.basePrice) || parseFloat(product.price) || 5.90;
        const colourChosen = !!String(window.selectedColour || '').trim();
        const headlinePrice = colourChosen ? basePrice : volumeFromAmount(product, basePrice);
        $("#tier1Price").text("£" + headlinePrice.toFixed(2));
        $("#productPrice").text("£" + headlinePrice.toFixed(2));
        // Quantity step keeps the colour's own 1–9 price once a colour is chosen.
        $("#p3BasePrice").text("£" + basePrice.toFixed(2));
        
        setProductMainImage(product, imageCandidates);
        renderProductGallery(product);
        renderFeatureStack(product);
        loadProductAccreditations(product.code || product.sku || '');
        
        window.selectedColour = null;
        $('#selectedColourName').text('No colour selected');
        var selectedThumb = document.getElementById('p2SelectedThumb');
        if (selectedThumb) {
            selectedThumb.hidden = true;
            selectedThumb.style.backgroundImage = '';
        }

        // Load colours using product data (API uses 'colors' not 'colours')
        loadProductColours(product);
        
        // Setup sizes using product data
        setupProductSizes(product);
        
        // Setup upload box
        if (typeof window.setupUploadBox === 'function') {
            window.setupUploadBox();
        }
    }
    
    // Load colours for product
    function getColourFamily(name) {
        const value = String(name || '').toLowerCase();
        if (value.includes('black') || value.includes('charcoal') || value.includes('graphite')) return 'black';
        if (value.includes('green') || value.includes('olive') || value.includes('lime')) return 'green';
        if (value.includes('blue') || value.includes('navy') || value.includes('royal') || value.includes('surf')) return 'blue';
        if (value.includes('red') || value.includes('burgundy') || value.includes('maroon')) return 'red';
        if (value.includes('brown') || value.includes('chocolate') || value.includes('caramel')) return 'brown';
        if (value.includes('grey') || value.includes('gray') || value.includes('silver')) return 'grey';
        if (value.includes('pink') || value.includes('fuchsia')) return 'pink';
        if (value.includes('white') || value.includes('ivory') || value.includes('cream')) return 'white';
        return 'other';
    }

    var allColourPage = 0;
    var ALL_COLOUR_PAGE_SIZE = 20;
    var ALL_COLOUR_COLUMNS = 10;
    var POPULAR_COLOUR_COLUMNS = 6;
    var colourPagerBusy = false;

    // Discounted swatches take a 1.5fr track; every other slot stays 1fr,
    // including empty slots, so a short row does not stretch and the larger
    // shirt stays centred in its own cell.
    function layoutSwatchRow(row, columns) {
        if (!row) return;
        var items = Array.from(row.children).filter(function (item) {
            return item.classList && item.classList.contains('colour-swatch-item') && !item.hidden;
        });
        var tracks = [];
        for (var c = 0; c < columns; c++) {
            var item = items[c];
            tracks.push(item && item.classList.contains('colour-swatch-item--off') ? 'minmax(0, 1.5fr)' : 'minmax(0, 1fr)');
        }
        row.style.gridTemplateColumns = tracks.join(' ');
    }

    function refreshColourScrollAffordance() {
        if (typeof window.refreshOrderPopupScrollAffordances === 'function') {
            window.refreshOrderPopupScrollAffordances();
        } else if (typeof window.bindOrderPopupScrollAffordance === 'function') {
            window.bindOrderPopupScrollAffordance({
                scroll: 'p2ColourScroll',
                rail: 'p2ColourScrollRail',
                track: 'p2ColourScrollTrack',
                thumb: 'p2ColourScrollThumb',
                up: 'p2ColourScrollUp',
                down: 'p2ColourScrollDown',
                more: 'p2ColourMoreBelow'
            });
        }
    }

    function visibleAllColourItems() {
        return Array.from(document.querySelectorAll('#colourSwatches .colour-swatch-item')).filter(function (item) {
            return !item.hidden;
        });
    }

    function rebuildColourPages() {
        var host = document.getElementById('colourSwatches');
        if (!host) return 0;
        var items = Array.from(host.querySelectorAll('.colour-swatch-item'));
        var visible = items.filter(function (item) { return !item.hidden; });
        var hidden = items.filter(function (item) { return item.hidden; });

        var viewport = host.querySelector('.colour-swatches-wrapper');
        if (!viewport) {
            viewport = document.createElement('div');
            viewport.className = 'colour-swatches-wrapper';
            host.appendChild(viewport);
        }
        viewport.classList.add('p2-all-viewport');

        var track = viewport.querySelector('.p2-all-track');
        if (!track) {
            track = document.createElement('div');
            track.className = 'p2-all-track';
            viewport.insertBefore(track, viewport.firstChild);
        }

        var dump = viewport.querySelector('.p2-all-hidden');
        if (!dump) {
            dump = document.createElement('div');
            dump.className = 'p2-all-hidden';
            dump.hidden = true;
            viewport.appendChild(dump);
        }

        hidden.forEach(function (item) {
            item.classList.remove('p2-off-page');
            dump.appendChild(item);
        });

        Array.from(track.querySelectorAll('.p2-all-page')).forEach(function (page) {
            page.remove();
        });

        for (var i = 0; i < visible.length; i += ALL_COLOUR_PAGE_SIZE) {
            var page = document.createElement('div');
            page.className = 'colour-swatches-grid p2-all-page';
            var slice = visible.slice(i, i + ALL_COLOUR_PAGE_SIZE);
            for (var r = 0; r < slice.length; r += ALL_COLOUR_COLUMNS) {
                var row = document.createElement('div');
                row.className = 'p2-colour-row';
                slice.slice(r, r + ALL_COLOUR_COLUMNS).forEach(function (item) {
                    item.classList.remove('p2-off-page');
                    row.appendChild(item);
                });
                layoutSwatchRow(row, ALL_COLOUR_COLUMNS);
                page.appendChild(row);
            }
            track.appendChild(page);
        }

        Array.from(viewport.querySelectorAll('.colour-swatches-grid:not(.p2-all-page)')).forEach(function (old) {
            old.remove();
        });

        return track.querySelectorAll('.p2-all-page').length;
    }

    function updateAllColourPager(page, options) {
        options = options || {};
        if (options.rebuild) rebuildColourPages();

        var track = document.querySelector('#colourSwatches .p2-all-track');
        var pageNodes = track ? track.querySelectorAll('.p2-all-page') : [];
        var pages = Math.max(1, pageNodes.length);
        var items = visibleAllColourItems();
        if (page === 0 || page) allColourPage = page;
        allColourPage = Math.max(0, Math.min(pages - 1, allColourPage));

        var target = (-allColourPage * 100) + '%';
        var shouldAnimate = options.animate !== false && pageNodes.length > 1;

        function finish() {
            colourPagerBusy = false;
        }

        if (track) {
            if (shouldAnimate && window.jQuery) {
                colourPagerBusy = true;
                window.jQuery(track).stop().animate(
                    { left: target },
                    { duration: 700, easing: 'easeInOutBack', complete: finish }
                );
            } else if (window.jQuery) {
                window.jQuery(track).stop(true, true).css('left', target);
                finish();
            } else {
                track.style.left = target;
                finish();
            }
        }

        var prev = document.getElementById('p2ColourPrev');
        var next = document.getElementById('p2ColourNext');
        var showArrows = items.length > ALL_COLOUR_PAGE_SIZE;
        if (prev) {
            prev.hidden = !showArrows;
            prev.disabled = allColourPage <= 0;
        }
        if (next) {
            next.hidden = !showArrows;
            next.disabled = allColourPage >= pages - 1;
        }
        refreshColourScrollAffordance();
    }

    function bindAllColourPager() {
        if (bindAllColourPager.bound) return;
        var prev = document.getElementById('p2ColourPrev');
        var next = document.getElementById('p2ColourNext');
        if (prev) {
            prev.addEventListener('click', function () {
                if (colourPagerBusy || allColourPage <= 0) return;
                updateAllColourPager(allColourPage - 1);
            });
        }
        if (next) {
            next.addEventListener('click', function () {
                if (colourPagerBusy) return;
                updateAllColourPager(allColourPage + 1);
            });
        }
        bindAllColourPager.bound = true;
    }

    function applyColourFamilyFilter(filter) {
        const family = filter || 'all';
        document.querySelectorAll('.p2-filter-chip').forEach(function (chip) {
            chip.classList.toggle('is-active', chip.dataset.colourFilter === family);
        });
        document.querySelectorAll('.colour-swatch-item').forEach(function (item) {
            item.hidden = family !== 'all' && item.dataset.colourFamily !== family;
        });
        var popular = document.getElementById('p2PopularColours');
        var popularSection = popular && popular.closest('.p2-popular-section');
        if (popularSection) {
            popularSection.hidden = !popular.querySelector('.colour-swatch-item:not([hidden])');
        }
        layoutSwatchRow(popular, POPULAR_COLOUR_COLUMNS);
        updateAllColourPager(0, { rebuild: true, animate: false });
    }

    function setupColourToolbar(colors) {
        const select = document.getElementById('p2ColourSelect');
        if (select) {
            select.innerHTML = '<option value="">Please select colour</option>';
            colors.forEach(function (colour) {
                const option = document.createElement('option');
                option.value = colour.name || '';
                option.textContent = colour.name || 'Colour';
                select.appendChild(option);
            });
        }

        if (!setupColourToolbar.bound) {
            document.addEventListener('click', function (event) {
                const button = event.target.closest('[data-colour-filter]');
                if (!button || !button.closest('#orderPopup')) return;
                applyColourFamilyFilter(button.dataset.colourFilter || 'all');
            });
            if (select) {
                select.addEventListener('change', function () {
                    const selected = select.value;
                    if (!selected) return;
                    const item = Array.from(document.querySelectorAll('#colourSwatches .colour-swatch-item')).find(function (swatch) {
                        return (swatch.dataset.name || swatch.dataset.colour) === selected;
                    });
                    if (item) item.click();
                });
            }
            setupColourToolbar.bound = true;
        }

        applyColourFamilyFilter('all');
    }

    function loadProductColours(product) {
        const colourGrid = $("#colourSwatches");
        colourGrid.empty();
        
        // API uses 'colors' not 'colours'
        const colors = (product.colors || product.colours || []).filter(function(colour) {
            return String(colour && colour.name || '').trim().toLowerCase() !== 'model';
        });
        
        if (colors.length > 0) {
            console.log('Loading', colors.length, 'colors for product');
            const colourDiscounts = colourDiscountPercents(product);
            
            // Update color count
            $("#productColourCount").text(colors.length + " colours");
            
            // Create wrapper for scrollable area
            const wrapper = $('<div class="colour-swatches-wrapper"></div>');
            const grid = $('<div class="colour-swatches-grid"></div>');
            
            let visibleCount = 0;
            const initialShow = colors.length; // Render every available colour immediately
            
            colors.forEach(function(colour, index) {
                // Use the color variant image as background
                const imgUrl = colour.main || colour.image || product.image;
                const colorName = colour.name || 'Unknown';
                const colorHex = colour.hex || getColourHex(colorName);
                const offBadge = colourOffBadgeHtml(colorName, colourDiscounts);
                const offClass = offBadge ? ' colour-swatch-item--off' : '';
                
                // Create swatch for PAGE 2 - grid layout with checkbox + thumbnail + name + view button
                const swatchPage2 = $(`
                    <div class="colour-swatch-item${offClass} ${index >= initialShow ? 'hidden' : ''}" data-colour="${colorName}" data-colour-family="${getColourFamily(colorName)}" data-hex="${colorHex}" data-img="${imgUrl}" data-name="${colorName}" data-index="${index}">
                        <div class="swatch-checkbox"></div>
                        <div class="swatch-thumb" style="background-image: url('${imgUrl}');">${offBadge}</div>
                        <div class="swatch-info">
                            <p class="swatch-name">${colorName}</p>
                        </div>
                        <button class="swatch-view-btn" type="button">View</button>
                    </div>
                `);
                
                grid.append(swatchPage2);
                
                if (index < initialShow) visibleCount++;
            });
            
            wrapper.append(grid);
            colourGrid.append(wrapper);

            const popularHost = document.getElementById('p2PopularColours');
            if (popularHost) {
                popularHost.innerHTML = '';
                const shuffled = colors.slice();
                for (let i = shuffled.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    const swap = shuffled[i];
                    shuffled[i] = shuffled[j];
                    shuffled[j] = swap;
                }
                shuffled.slice(0, 6).forEach(function (colour, index) {
                    const imgUrl = colour.main || colour.image || product.image || '';
                    const colorName = colour.name || 'Unknown';
                    const colorHex = colour.hex || getColourHex(colorName);
                    const offBadge = colourOffBadgeHtml(colorName, colourDiscounts);
                    popularHost.insertAdjacentHTML('beforeend',
                        '<div class="colour-swatch-item' + (offBadge ? ' colour-swatch-item--off' : '') + '" data-colour="' + colorName + '" data-colour-family="' + getColourFamily(colorName) + '" data-hex="' + colorHex + '" data-img="' + imgUrl + '" data-name="' + colorName + '" data-index="p' + index + '">' +
                        '<div class="swatch-thumb" style="background-image: url(\'' + imgUrl + '\');">' + offBadge + '</div>' +
                        '<div class="swatch-info"><p class="swatch-name">' + colorName + '</p></div>' +
                        '</div>'
                    );
                });
            }

            const preview = document.getElementById('p2PreviewImage');
            const first = colors[0];
            if (preview && first) {
                preview.src = first.main || first.image || product.image || preview.src;
                preview.alt = (product.name || 'Product') + ' in ' + (first.name || 'colour');
            }

            setupColourToolbar(colors);
            bindAllColourPager();
            updateAllColourPager(0, { rebuild: true, animate: false });
            refreshColourScrollAffordance();
            
            // View button handler only (selection handled by order.js)
            grid[0].querySelectorAll('.swatch-view-btn').forEach(function(btn) {
                btn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    var item = btn.closest('.colour-swatch-item');
                    openColorZoom(item.dataset.img, item.dataset.name);
                });
            });
            
        } else {
            // Default colours
            const defaultColours = [
                {name: "Black", hex: "#000000"},
                {name: "White", hex: "#FFFFFF"},
                {name: "Navy", hex: "#001F3F"},
                {name: "Red", hex: "#FF4136"}
            ];
            
            defaultColours.forEach(function(colour) {
                // Old swatch
                const swatch = $(`
                    <div class="colour-swatch" 
                         data-colour="${colour.name}" 
                         style="background-color: ${colour.hex}; ${colour.hex === '#FFFFFF' ? 'border: 3px solid #e5e7eb;' : ''}"
                         title="${colour.name}">
                    </div>
                `);
                
                swatch.click(function() {
                    $(".colour-swatch").removeClass("selected");
                    $(this).addClass("selected");
                    window.selectedColour = colour.name;
                });
                
                colourGrid.append(swatch);
                
                // PAGE 2 swatch - grid layout
                const swatchPage2 = $(`
                    <div class="colour-swatch-item" data-colour="${colour.name}" data-hex="${colour.hex}">
                        <div class="swatch-thumb" style="background: ${colour.hex};${colour.hex === '#FFFFFF' ? ' border-color: #d1d5db;' : ''}"></div>
                        <div class="swatch-info">
                            <p class="swatch-name">${colour.name}</p>
                        </div>
                        <button class="swatch-view-btn" type="button">View</button>
                    </div>
                `);
                
                colourGrid.append(swatchPage2);
            });
            setupColourToolbar(defaultColours);
            refreshColourScrollAffordance();
        }
    }
    
    // Setup product sizes
    function setupProductSizes(product) {
        // Old grid (if exists)
        const grid = $("#sizeQuantityGrid");
        grid.empty();
        
        // PAGE 2 grid
        const gridPage2 = $("#sizeQtyGrid");
        gridPage2.empty();
        
        const sizes = product.sizes || ["S", "M", "L", "XL", "2XL", "3XL"];
        // Reset quantities only when the product changes. Same-product reloads
        // (partial then full data on open) must keep any in-session size qty.
        const productKey = String((product && (product.code || product.sku)) || '').trim().toUpperCase();
        const prevKey = String(window._orderQtyProductKey || '').trim().toUpperCase();
        const productChanged = !productKey || productKey !== prevKey;
        window._orderQtyProductKey = productKey;
        if (productChanged) {
            window.quantities = {};
        } else {
            window.quantities = window.quantities || {};
        }
        
        sizes.forEach(function(size) {
            if (productChanged || !window.quantities[size]) {
                window.quantities[size] = window.quantities[size] || 0;
            }
            
            // Old size box (if old grid exists)
            const box = $(`
                <div class="size-box">
                    <div class="size-label">${size}</div>
                    <div class="qty-controls">
                        <button class="qty-btn qty-minus" data-size="${size}">−</button>
                        <span class="qty-value" data-size="${size}">0</span>
                        <button class="qty-btn qty-plus" data-size="${size}">+</button>
                    </div>
                </div>
            `);
            
            grid.append(box);
            
            // PAGE 2 size box
            const boxPage2 = $(`
                <div class="size-qty-box">
                    <div class="size-name">${size}</div>
                    <div class="qty-controls">
                        <button class="qty-btn minus">-</button>
                        <input type="number" class="qty-input" value="0" min="0" max="9999" data-size="${size}">
                        <button class="qty-btn plus">+</button>
                    </div>
                </div>
            `);
            
            gridPage2.append(boxPage2);
        });
    }
    
    // Helper: Get colour hex from name
    function getColourHex(colourName) {
        const colourMap = {
            'black': '#000000',
            'white': '#FFFFFF',
            'navy': '#001F3F',
            'royal': '#0074D9',
            'red': '#FF4136',
            'ash': '#E5E5E5',
            'charcoal': '#555555',
            'grey': '#AAAAAA',
            'blue': '#0074D9',
            'green': '#2ECC40',
            'yellow': '#FFDC00'
        };
        
        const normalized = colourName.toLowerCase().replace(/\s/g, '');
        return colourMap[normalized] || '#CCCCCC';
    }
    
    function escapeEmailHtml(value) {
        return String(value || '').replace(/[&<>"']/g, function (ch) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
        });
    }

    function absoluteEmailUrl(url) {
        var value = String(url || '').trim();
        if (!value || value.indexOf('data:') === 0) return '';
        if (value.indexOf('//') === 0) value = 'https:' + value;
        try {
            var parsed = new URL(value, window.location.origin);
            if (parsed.pathname === '/__api' || parsed.pathname.indexOf('/__api/') === 0) {
                return 'https://api.brandeduk.com' + parsed.pathname.replace(/^\/__api/, '') + parsed.search + parsed.hash;
            }
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
        } catch (error) {}
        return '';
    }

    function productShareUrl(code) {
        var path = (window.BrandedShopRoute && typeof window.BrandedShopRoute.publicProductUrl === 'function')
            ? window.BrandedShopRoute.publicProductUrl(code)
            : '/product/' + encodeURIComponent(code);
        return 'https://www.brandeduk.com' + path;
    }

    function buildProductEmailCard() {
        var code = String($('#productCodeDisplay').text() || '').trim();
        var name = String($('#productTitle').text() || '').trim();
        var price = String($('#tier1Price').text() || '').trim();
        var image = absoluteEmailUrl($('#productMainImage').attr('src'));
        if (!code || !name) return null;

        var url = productShareUrl(code);
        var safeCode = escapeEmailHtml(code);
        var safeName = escapeEmailHtml(name);
        var safePrice = escapeEmailHtml(price);
        var safeUrl = escapeEmailHtml(url);
        var imageCell = image
            ? '<td width="76" valign="middle" style="width:76px;padding:6px 8px;vertical-align:middle;">' +
                '<img src="' + escapeEmailHtml(image) + '" alt="' + safeName + '" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:contain;border:0;border-radius:8px;">' +
              '</td>'
            : '';
        var priceLine = safePrice
            ? '<div style="margin:1px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.2;color:#6689AF;">From <strong style="color:#EE5B03;">' + safePrice + '</strong> <span style="font-size:10px;line-height:1;">each, ex. VAT</span></div>'
            : '';
        var html = '<table contenteditable="false" role="presentation" width="640" cellpadding="0" cellspacing="0" style="border-collapse:separate;width:640px;max-width:100%;background:#FFFFFF;border:2px solid #EE5B03;border-radius:12px;font-family:Arial,Helvetica,sans-serif;">' +
            '<tr>' + imageCell +
            '<td valign="middle" style="padding:6px 8px 6px 0;vertical-align:middle;">' +
            '<div style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.15;font-weight:400;color:#6689AF;">' + safeCode + '</div>' +
            '<div style="margin:1px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.15;font-weight:700;color:#1C2024;">' + safeName + '</div>' +
            priceLine +
            '</td>' +
            '<td width="132" valign="middle" align="right" style="width:132px;padding:6px 10px 6px 0;vertical-align:middle;text-align:right;">' +
            '<a href="' + safeUrl + '" style="display:inline-block;background:#6689AF;color:#FFFFFF;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:13px;line-height:1;padding:8px 12px;border-radius:7px;">View product</a>' +
            '</td></tr></table>' +
            '<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:640px;max-width:100%;border-collapse:collapse;"><tr><td height="18" style="height:18px;line-height:18px;font-size:18px;mso-line-height-rule:exactly;">&nbsp;</td></tr></table>';
        var plain = code + ' — ' + name + (price ? '\nFrom ' + price + ' each, ex. VAT' : '') + '\n' + url;
        return { html: html, plain: plain };
    }

    var productCopyResetTimer = 0;

    function markProductLinkCopied(button, copied) {
        var label = button.querySelector('.p1-copy-link-label');
        if (!label) return;
        window.clearTimeout(productCopyResetTimer);
        if (!copied) {
            label.textContent = 'Copy failed';
            button.classList.remove('is-copied');
        } else {
            label.textContent = 'Copied';
            button.classList.add('is-copied');
        }
        productCopyResetTimer = window.setTimeout(function () {
            label.textContent = 'Copy link';
            button.classList.remove('is-copied');
        }, 1600);
    }

    function copyRichCard(card) {
        var copied = false;
        function onCopy(event) {
            event.preventDefault();
            event.clipboardData.setData('text/html', card.html);
            event.clipboardData.setData('text/plain', card.plain);
            copied = true;
        }
        var holder = document.createElement('div');
        holder.setAttribute('contenteditable', 'true');
        holder.setAttribute('aria-hidden', 'true');
        holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:640px;';
        holder.innerHTML = card.html;
        document.body.appendChild(holder);
        document.addEventListener('copy', onCopy);
        var selection = window.getSelection();
        var range = document.createRange();
        range.selectNodeContents(holder);
        selection.removeAllRanges();
        selection.addRange(range);
        try { document.execCommand('copy'); } catch (error) { copied = false; }
        document.removeEventListener('copy', onCopy);
        selection.removeAllRanges();
        holder.remove();
        return copied;
    }

    async function copyProductEmailCard(button) {
        var card = buildProductEmailCard();
        if (!card) {
            markProductLinkCopied(button, false);
            return;
        }
        var copied = false;
        try {
            if (navigator.clipboard && window.ClipboardItem) {
                await navigator.clipboard.write([
                    new ClipboardItem({
                        'text/html': new Blob([card.html], { type: 'text/html' }),
                        'text/plain': new Blob([card.plain], { type: 'text/plain' })
                    })
                ]);
                copied = true;
            }
        } catch (error) {
            copied = false;
        }
        if (!copied) copied = copyRichCard(card);
        if (!copied) {
            try {
                await navigator.clipboard.writeText(card.plain);
                copied = true;
            } catch (error) {
                copied = false;
            }
        }
        markProductLinkCopied(button, copied);
    }

    $(document).on('click', '#p1CopyProductLink', function (event) {
        event.preventDefault();
        event.stopPropagation();
        copyProductEmailCard(this);
    });

    // Intercept product links
    $(document).on('click', 'a[href*="/product-detail"]', function(e) {
        e.preventDefault();
        const href = $(this).attr('href');
        const params = new URLSearchParams(href.split('?')[1]);
        const productCode = params.get('code');
        
        if (productCode) {
            openOrderPopup(productCode);
        }
    });
    
    // ESC key to close
    $(document).on('keydown', function(e) {
        if (e.key === 'Escape' && $('#orderPopup').is(':visible')) {
            closeOrderPopup();
        }
    });

    // Tablet rotate hint moved to brandedukv15-child/assets/js/tablet-rotate-hint.js
    // (shows on page open for portrait tablets on PC pages).
    
})();
