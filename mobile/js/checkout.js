// Checkout Page JavaScript

// Same API as LIVE by default (see api-config.js). Local backend: window.API_USE_LOCAL = true before scripts.
const API_BASE_URL = (typeof window !== 'undefined' && typeof window.resolveBrandedApiBase === 'function')
    ? window.resolveBrandedApiBase()
    : ((typeof window !== 'undefined' && window.API_BASE_URL)
        ? String(window.API_BASE_URL).replace(/\/+$/, '')
        : 'https://api.brandeduk.com');

const QUOTES_ENDPOINT = `${API_BASE_URL}/api/quotes`;
const CHECKOUT_SESSION_ENDPOINT = `${API_BASE_URL}/api/quotes/stripe/checkout-session`;
const CREATE_ORDER_ENDPOINT = `${API_BASE_URL}/api/checkout/create-order`;
const VAT_RATE = 0.20;
const DIGITIZING_FEE_PER_DESIGN = 25;
// Screen printing: one screen per print group (same logo + position), 1 colour assumed.
const SCREEN_SETUP_FEE_PER_COLOUR = 40;
const BASKET_URL = '/basket';

function isLocalApiBase() {
    try {
        const url = new URL(API_BASE_URL);
        return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    } catch (e) {
        return false;
    }
}

let checkoutSessionPending = false;
let minOrderBlocked = false;

function isQuoteMode() {
    try {
        if (typeof window.coIsQuoteMode === 'function') return !!window.coIsQuoteMode();
        const mode = new URLSearchParams(window.location.search).get('mode') || '';
        return String(mode).toLowerCase() === 'quote';
    } catch (e) {
        return false;
    }
}

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tabName = btn.dataset.tab;

        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

        btn.classList.add('active');
        document.getElementById(`${tabName}-tab`)?.classList.add('active');

        if (navigator.vibrate) navigator.vibrate(5);
    });
});

function openAddressModal() {
    document.getElementById('addressModal')?.classList.add('active');
    document.body.style.overflow = 'hidden';
}
function closeAddressModal() {
    document.getElementById('addressModal')?.classList.remove('active');
    document.body.style.overflow = '';
}
function openShippingModal() {
    document.getElementById('shippingModal')?.classList.add('active');
    document.body.style.overflow = 'hidden';
}
function closeShippingModal() {
    document.getElementById('shippingModal')?.classList.remove('active');
    document.body.style.overflow = '';
}

document.querySelector('.change-address-btn')?.addEventListener('click', openShippingModal);

document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            overlay.classList.remove('active');
            document.body.style.overflow = '';
        }
    });
});

document.getElementById('addressForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    closeAddressModal();
    if (navigator.vibrate) navigator.vibrate([10, 50, 10]);
});

document.querySelector('.request-quote-btn')?.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    document.querySelector('[data-tab="payment"]')?.classList.add('active');
    document.getElementById('payment-tab')?.classList.add('active');
});

document.getElementById('stripe-payment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (checkoutSessionPending) {
        if (typeof window.focusCenteredStripeCheckout === 'function') {
            window.focusCenteredStripeCheckout();
        }
        return;
    }
    const basket = readBasket();
    if (!basket.length) {
        showPaymentError('Your basket is empty. Please add items before paying.');
        return;
    }
    const orderRules = checkMinimumOrder(basket);
    if (!orderRules.ok) {
        showMinOrderBlock(orderRules);
        return;
    }
    // Open before any await so the browser still treats this as the click.
    const payWindow = typeof window.openCenteredStripeCheckout === 'function'
        ? window.openCenteredStripeCheckout()
        : null;
    await startStripeCheckout(payWindow);
});

document.getElementById('payment-retry-btn')?.addEventListener('click', () => {
    if (minOrderBlocked) {
        window.location.href = BASKET_URL;
        return;
    }
    setCheckoutButtonLoading(false);
    showPaymentStart();
});

async function initStripePayment() {
    if (isQuoteMode()) {
        const quoteForm = document.getElementById('coQuoteForm');
        if (quoteForm) quoteForm.style.display = 'block';
        const loading = document.getElementById('payment-loading');
        const form = document.getElementById('stripe-payment-form');
        const error = document.getElementById('payment-error-state');
        if (loading) loading.style.display = 'none';
        if (form) form.style.display = 'none';
        if (error) error.style.display = 'none';
        const success = document.getElementById('payment-success');
        if (success) success.style.display = 'none';
        return;
    }
    showPaymentStart();
}

function closePayWindow(payWindow) {
    try {
        if (payWindow && !payWindow.closed) payWindow.close();
    } catch (e) {}
}

async function startStripeCheckout(payWindow) {
    if (checkoutSessionPending) {
        closePayWindow(payWindow);
        return;
    }

    const basket = readBasket();
    if (!basket.length) {
        closePayWindow(payWindow);
        showPaymentError('Your basket is empty. Please add items before paying.');
        return;
    }
    const orderRules = checkMinimumOrder(basket);
    if (!orderRules.ok) {
        closePayWindow(payWindow);
        showMinOrderBlock(orderRules);
        return;
    }

    checkoutSessionPending = true;
    setCheckoutButtonLoading(true);
    setPaymentView('loading');

    try {
        const quoteData = buildQuoteData(basket);
        const mirroredOrder = await createMirroredCustomerOrder(quoteData, basket);

        // Keep Pay Now on the existing quote/payment flow. This triggers the
        // quote email first, then creates the Stripe Checkout session.
        let quoteId = '';
        try {
            const quoteJson = await submitQuoteWithLogos(quoteData);
            quoteId = quoteJson.quoteId || quoteJson.data?.quoteId || quoteJson.id || '';
        } catch (e) {
            throw new Error(e?.message || 'Unable to submit quote. Please try again.');
        }

        const checkoutQuoteData = sanitizeQuotePayload(quoteData);
        const response = await fetch(CHECKOUT_SESSION_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                quoteData: checkoutQuoteData,
                orderNumber: mirroredOrder.orderNumber || '',
            }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result.success || !result.data?.checkoutUrl) {
            throw new Error(result.message || result.error || `Unable to start payment (${response.status})`);
        }

        try {
            sessionStorage.setItem('pendingStripeQuoteId', quoteId || result.data.quoteId || '');
            sessionStorage.setItem('pendingStripeCheckoutSessionId', result.data.checkoutSessionId || '');
            sessionStorage.setItem('pendingCustomerOrderNumber', mirroredOrder.orderNumber || '');
        } catch (storageError) {}

        setCheckoutButtonLoading(false);
        setPaymentView('form');
        const usingWindow = typeof window.mountCenteredStripeCheckout === 'function'
            ? window.mountCenteredStripeCheckout(result.data.checkoutUrl, payWindow) === true
            : false;
        if (!usingWindow && typeof window.mountCenteredStripeCheckout !== 'function') {
            closePayWindow(payWindow);
            window.location.href = result.data.checkoutUrl;
        }
        checkoutSessionPending = usingWindow;
        if (usingWindow) {
            const buttonText = document.getElementById('stripe-btn-text');
            if (buttonText) buttonText.textContent = 'Show secure payment';
            window.onCenteredStripeCheckoutClosed = function () {
                checkoutSessionPending = false;
                if (buttonText) buttonText.textContent = 'Continue to Secure Payment';
            };
        } else {
            checkoutSessionPending = false;
        }
    } catch (err) {
        closePayWindow(payWindow);
        checkoutSessionPending = false;
        setCheckoutButtonLoading(false);
        showPaymentError(err.message || 'Unable to start secure checkout. Please try again.');
    }
}

async function createMirroredCustomerOrder(quoteData, basket) {
    const customer = quoteData.customer || {};
    const selectedAddressId = typeof window.coGetSelectedAddressId === 'function'
        ? window.coGetSelectedAddressId()
        : '';
    const authToken = typeof window.coGetAuthToken === 'function'
        ? window.coGetAuthToken()
        : (localStorage.getItem('authToken') || localStorage.getItem('coAuthToken') || '');

    const deliveryAddress = {
        fullName: customer.fullName || 'Guest',
        phone: customer.phone || '',
        addressLine1: customer.address1 || customer.address || '',
        addressLine2: customer.address2 || '',
        city: customer.city || '',
        postalCode: customer.postcode || customer.postalCode || '',
        country: customer.country || 'GB',
    };

    const body = {
        items: buildOrderItems(basket),
        subtotal: roundMoney(quoteData.summary?.goodsExVat || 0),
        deliveryFee: roundMoney(quoteData.summary?.deliveryFee || 0),
        discount: 0,
        totalAmount: roundMoney(quoteData.summary?.totalIncVat || quoteData.summary?.displayTotal || 0),
        paymentMethod: 'stripe',
    };

    if (authToken) {
        if (selectedAddressId) {
            body.addressId = selectedAddressId;
        } else {
            body.deliveryAddress = deliveryAddress;
        }
    } else {
        body.guestEmail = customer.email || '';
        body.guestPhone = customer.phone || '';
        body.deliveryAddress = deliveryAddress;
    }

    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const response = await fetch(CREATE_ORDER_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success || !result.data?.orderNumber) {
        throw new Error(result.message || result.error || `Unable to create order history (${response.status})`);
    }
    return result.data;
}

function buildOrderItems(basket) {
    return basket.map(item => {
        const qty = number(item.qty || item.quantity || item.totalQty || 1, 1);
        const unitPrice = roundMoney(item.unitPrice || item.price || 0);
        const itemTotal = roundMoney(item.itemTotal || (unitPrice * qty));
        return {
            code: item.code || item.productCode || '',
            name: item.productName || item.name || 'Product',
            color: item.selectedColorName || item.colorName || item.color || '',
            quantity: qty,
            unitPrice,
            total: itemTotal,
            image: item.image || item.imageUrl || '',
            sizes: item.sizes || item.sizeBreakdown || null,
        };
    });
}

function showPaymentStart() {
    if (isQuoteMode()) {
        const qf = document.getElementById('coQuoteForm');
        if (qf) qf.style.display = 'block';
        const loading = document.getElementById('payment-loading');
        const form = document.getElementById('stripe-payment-form');
        const success = document.getElementById('payment-success');
        const error = document.getElementById('payment-error-state');
        if (loading) loading.style.display = 'none';
        if (form) form.style.display = 'none';
        if (success) success.style.display = 'none';
        if (error) error.style.display = 'none';
        return;
    }
    const qf = document.getElementById('coQuoteForm');
    if (qf) qf.style.display = 'none';
    const basket = readBasket();
    const orderRules = basket.length ? checkMinimumOrder(basket) : { ok: true };
    if (!orderRules.ok) {
        showMinOrderBlock(orderRules);
        return;
    }
    setPaymentView('form');
}

function checkMinimumOrder(basket) {
    if (typeof window.brandedCheckOrderRules !== 'function') return { ok: true };
    return window.brandedCheckOrderRules(basket, calculateBasketTotals(basket).goodsExVat);
}

function showMinOrderBlock(orderRules) {
    showPaymentError(orderRules.message || 'Minimum order not reached.');
    minOrderBlocked = true;
    const retry = document.getElementById('payment-retry-btn');
    if (retry) retry.textContent = 'Back to basket';
}

function setPaymentView(view) {
    const loading = document.getElementById('payment-loading');
    const form = document.getElementById('stripe-payment-form');
    const success = document.getElementById('payment-success');
    const error = document.getElementById('payment-error-state');

    if (loading) loading.style.display = view === 'loading' ? 'flex' : 'none';
    if (form) form.style.display = view === 'form' ? 'block' : 'none';
    if (success) success.style.display = view === 'success' ? 'block' : 'none';
    if (error) error.style.display = view === 'error' ? 'block' : 'none';
}

function showPaymentError(msg) {
    minOrderBlocked = false;
    const retry = document.getElementById('payment-retry-btn');
    if (retry) retry.textContent = 'Try again';
    const err = document.getElementById('payment-error-msg');
    if (err) err.textContent = msg;
    setPaymentView('error');
}

function setCheckoutButtonLoading(loading) {
    const btn = document.getElementById('stripe-pay-btn');
    const text = document.getElementById('stripe-btn-text');
    const spinner = document.getElementById('stripe-btn-spinner');

    if (btn) btn.disabled = loading;
    if (text) text.style.display = loading ? 'none' : 'inline';
    if (spinner) spinner.style.display = loading ? 'inline' : 'none';
}

function buildQuoteData(basket) {
    const customer = typeof window.coGetCustomer === 'function' ? window.coGetCustomer() : getCustomerData();
    const totals = calculateBasketTotals(basket);

    const quoteData = {
        customer,
        summary: {
            totalQuantity: totals.totalQuantity,
            totalItems: basket.length,
            garmentCost: roundMoney(totals.garmentCost),
            customizationCost: roundMoney(totals.customizationCost),
            digitizingFee: roundMoney(totals.digitizingFee),
            embroideryDesignCount: totals.embroideryDesignCount,
            subtotal: roundMoney(totals.totalExVat),
            vatRate: VAT_RATE,
            vatAmount: roundMoney(totals.vatAmount),
            totalExVat: roundMoney(totals.totalExVat),
            totalIncVat: roundMoney(totals.totalIncVat),
            displayTotal: roundMoney(totals.totalIncVat),
            vatMode: 'inc',
            goodsExVat: roundMoney(totals.goodsExVat),
            goodsVatAmount: roundMoney(totals.goodsVatAmount),
            goodsIncVat: roundMoney(totals.goodsIncVat),
            deliveryFee: roundMoney(totals.deliveryIncVat),
            deliveryIncVat: roundMoney(totals.deliveryIncVat),
            deliveryExVat: roundMoney(totals.deliveryExVat),
            deliveryVatAmount: roundMoney(totals.deliveryVatAmount),
        },
        delivery: {
            name: 'Delivery',
            description: 'Fixed UK delivery (inc. VAT)',
            quantity: 1,
            unitAmountIncVat: roundMoney(totals.deliveryIncVat),
            amountExVat: roundMoney(totals.deliveryExVat),
            vatAmount: roundMoney(totals.deliveryVatAmount),
            currency: 'gbp',
        },
        basket: buildBasketItems(basket),
        customizations: totals.customizations,
        logoFiles: collectLogoFiles(basket),
        selectedGraphic: readJson('selectedGraphic') || readJson('vecteezySelectedGraphic') || undefined,
        notes: [localStorage.getItem('orderNotes') || ''].filter(Boolean),
        timestamp: new Date().toISOString(),
    };

    if (!Object.keys(quoteData.logoFiles).length) delete quoteData.logoFiles;
    return quoteData;
}

async function submitQuoteWithLogos(quoteData) {
    // BrandedAPI is hardcoded to production base URL. When testing locally, always
    // call the local backend directly to avoid sending emails from production.
    if (!isLocalApiBase() && window.BrandedAPI && typeof window.BrandedAPI.submitQuote === 'function') {
        return window.BrandedAPI.submitQuote(quoteData);
    }

    if (quoteData.logoFiles && Object.keys(quoteData.logoFiles).length) {
        const formData = new FormData();
        formData.append('quoteData', JSON.stringify(sanitizeQuotePayload(quoteData)));
        Object.entries(quoteData.logoFiles).forEach(([position, logo]) => {
            const file = dataUrlToFile(logo, `logo-${mapPositionToBackendSlug(position)}`);
            if (!file) return;
            formData.append(`logo_${mapPositionToBackendSlug(position)}`, file, file.name);
        });

        const quoteRes = await fetch(QUOTES_ENDPOINT, {
            method: 'POST',
            body: formData,
        });
        const quoteJson = await quoteRes.json().catch(() => ({}));
        if (!quoteRes.ok || quoteJson.success === false) {
            throw new Error(quoteJson.message || `Unable to submit quote (${quoteRes.status})`);
        }
        return quoteJson;
    }

    const quoteRes = await fetch(QUOTES_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizeQuotePayload(quoteData)),
    });
    const quoteJson = await quoteRes.json().catch(() => ({}));
    if (!quoteRes.ok || quoteJson.success === false) {
        throw new Error(quoteJson.message || `Unable to submit quote (${quoteRes.status})`);
    }
    return quoteJson;
}

function calculateBasketTotals(basket) {
    let garmentCost = 0;
    let customizationCost = 0;
    let totalQuantity = 0;
    const customizations = [];
    const uniqueEmbLogos = new Set();
    const uniqueScreenSetups = new Set();
    const quantitiesByCode = getQuantitiesByProductCode(basket);

    basket.forEach(item => {
        // Bundles: fixed price counted once, logo included (£0).
        const bundleLine = bundleQuoteLine(item);
        if (bundleLine) {
            garmentCost += bundleLine.amount;
            totalQuantity += bundleLine.pieceCount;
            bundleLine.customizations.forEach(customization => customizations.push(customization));
            return;
        }
        const qty = number(item.qty || item.quantity || item.totalQty || 1, 1);
        const textDesigns = Array.isArray(item.texts) ? item.texts : [];
        const textUnitTotal = textDesigns.reduce((sum, textDesign) => (
            sum + number(textDesign.unitPrice || 1.5, 1.5)
        ), 0);
        const unitPrice = Math.max(0, number(item.unitPrice || item.price || 0, 0) - textUnitTotal);
        const itemTotal = unitPrice * qty;
        const productCode = item.code || item.productCode || '';
        const pricingQuantity = quantitiesByCode.get(String(productCode).toUpperCase()) || qty;
        garmentCost += itemTotal;
        totalQuantity += qty;

        extractItemCustomizations(item).forEach(customization => {
            const unit = getCheckoutCustomizationUnitPrice(customization, pricingQuantity);
            const lineTotal = unit * qty;
            customizationCost += lineTotal;
            const designKey = getLogoKey(customization);

            if (
                String(customization.method || '').toLowerCase() === 'embroidery'
                && (customization.logo || customization.logoData || customization.hasLogo)
            ) {
                uniqueEmbLogos.add(designKey);
            }
            if (String(customization.method || '').toLowerCase() === 'screen') {
                const artworkKey = customization.logoId ? `id:${customization.logoId}` : designKey;
                uniqueScreenSetups.add(artworkKey + '|' + String(customization.position || '').toLowerCase());
            }

            customizations.push({
                productName: cleanCheckoutText(item.productName || item.name || 'Product'),
                productCode,
                position: customization.positionLabel || customization.position || '',
                method: normalizeMethod(customization.method),
                hasLogo: Boolean(customization.logo || customization.logoData),
                logo: safeLogoRef(customization.logo || customization.logoData),
                designKey,
                unitPrice: unit,
                lineTotal,
                quantity: qty,
            });
        });

        textDesigns.forEach(textDesign => {
            const text = String(textDesign?.text || '').trim();
            if (!text) return;
            const method = String(textDesign?.method || '').toLowerCase();
            const designKey = getEmbroideryTextKey(textDesign);
            const unit = number(textDesign.unitPrice || 1.5, 1.5);
            const lineTotal = unit * qty;
            customizationCost += lineTotal;

            if (method === 'embroidery') {
                uniqueEmbLogos.add(designKey);
            }

            customizations.push({
                productName: cleanCheckoutText(item.productName || item.name || 'Product'),
                productCode,
                position: textDesign.positionLabel || textDesign.position || textDesign.area || '',
                method: method === 'embroidery' ? 'Embroidery' : 'Text',
                type: 'text',
                text,
                designKey,
                hasLogo: false,
                unitPrice: unit,
                lineTotal,
                quantity: qty,
            });
        });
    });

    const embroideryDesignCount = uniqueEmbLogos.size;
    const screenSetupCount = uniqueScreenSetups.size;
    // All one-off setup fees (embroidery digitising + screen print setup).
    const digitizingFee = embroideryDesignCount * DIGITIZING_FEE_PER_DESIGN
        + screenSetupCount * SCREEN_SETUP_FEE_PER_COLOUR;
    const order = window.brandedOrderTotals(garmentCost + customizationCost + digitizingFee, totalQuantity);

    return {
        garmentCost,
        customizationCost,
        digitizingFee,
        embroideryDesignCount,
        screenSetupCount,
        totalQuantity,
        goodsExVat: order.goodsExVat,
        goodsVatAmount: order.goodsVatAmount,
        goodsIncVat: order.goodsIncVat,
        deliveryIncVat: order.deliveryIncVat,
        deliveryExVat: order.deliveryExVat,
        deliveryVatAmount: order.deliveryVatAmount,
        totalExVat: order.totalExVat,
        vatAmount: order.vatAmount,
        totalIncVat: order.totalIncVat,
        customizations,
    };
}

function bundleQuoteLine(item) {
    return window.BrandedBundleQuote && window.BrandedBundleQuote.isBundle(item)
        ? window.BrandedBundleQuote.toQuoteLine(item, { mediaRef: safeMediaRef })
        : null;
}

function buildBasketItems(basket) {
    return basket.map(item => {
        const bundleLine = bundleQuoteLine(item);
        if (bundleLine) return bundleLine.basketItem;
        const qty = number(item.qty || item.quantity || item.totalQty || 1, 1);
        const textUnitTotal = (Array.isArray(item.texts) ? item.texts : []).reduce((sum, textDesign) => (
            sum + number(textDesign.unitPrice || 1.5, 1.5)
        ), 0);
        const unitPrice = Math.max(0, number(item.unitPrice || item.price || 0, 0) - textUnitTotal);
        return {
            name: cleanCheckoutText(item.name || item.productName || 'Product'),
            code: item.code || item.productCode || '',
            color: item.color || item.colour || '',
            size: item.size || '',
            quantities: item.quantities || item.sizes || undefined,
            quantity: qty,
            unitPrice,
            itemTotal: unitPrice * qty,
            image: safeMediaRef(item.image || item.colorImage || ''),
            logos: sanitizeCustomizations(Array.isArray(item.logos) ? item.logos : []),
        };
    });
}

function cleanCheckoutText(value) {
    return String(value || '')
        .replace(/[\uFFFD\u25A1]+/g, ' ')
        .replace(/\[\s*\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractItemCustomizations(item) {
    if (window.BrandedBasketLogos) {
        return BrandedBasketLogos.collectFromItem(item);
    }
    if (Array.isArray(item.logos) && item.logos.length) return item.logos;
    if (Array.isArray(item.customizations)) return item.customizations;
    if (Array.isArray(item.positions)) {
        return item.positions.filter(p => p && p.logo);
    }
    return [];
}

function collectLogoFiles(basket) {
    const logoFiles = {};

    basket.forEach(item => {
        extractItemCustomizations(item).forEach(customization => {
            const logo = customization.logoData || customization.logo || customization.fileData || customization.previewData;
            if (!isBase64Media(logo)) return;
            const position = customization.position || customization.positionId || customization.positionLabel || 'logo';
            logoFiles[position] = logo;
        });
    });

    return logoFiles;
}

function normalizeMethod(method) {
    const value = String(method || '').toLowerCase();
    if (value === 'embroidery') return 'Embroidery';
    if (value === 'print') return 'Print';
    if (value === 'screen') return 'Screen Print';
    if (value === 'text') return 'Text';
    return method || '';
}

function getQuantitiesByProductCode(basket) {
    const quantities = new Map();
    basket.forEach(item => {
        const code = String(item.code || item.productCode || '').toUpperCase();
        if (!code) return;
        const qty = number(item.qty || item.quantity || item.totalQty || 1, 1);
        quantities.set(code, (quantities.get(code) || 0) + qty);
    });
    return quantities;
}

function normalizePositionSlug(value) {
    return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const LARGE_CHECKOUT_EXCLUSIONS = {
    'large-front-center': true,
    'large-centre-front': true,
    'large-center-front': true
};

function isLargePrintPosition(customization) {
    return [
        customization.position,
        customization.positionLabel,
        customization.posKey,
        customization.area,
        customization.name,
        customization.slug,
    ].some(value => {
        const key = normalizePositionSlug(value);
        return key && !LARGE_CHECKOUT_EXCLUSIONS[key] && /(^|-)large(-|$)/.test(key);
    });
}

function getCheckoutCustomizationUnitPrice(customization, quantity) {
    const method = String(customization?.method || '').toLowerCase();
    if (method === 'embroidery-voa') return 0;
    if (isLargePrintPosition(customization)) {
        if (method !== 'embroidery') return 7.70;
        const largeEmbroidery = [[1, 11.25], [9, 8.75], [25, 6.75], [100, 5.75], [250, 4.50]];
        let largePrice = largeEmbroidery[0][1];
        largeEmbroidery.forEach(([minimum, tierPrice]) => {
            if (quantity >= minimum) largePrice = tierPrice;
        });
        return largePrice;
    }

    const tiers = method === 'embroidery'
        ? [[1, 8], [9, 6], [25, 4.75], [100, 3.75], [250, 2.5], [500, 2.25], [750, 2], [1000, 1.75]]
        : [[1, 7.5], [9, 5.25], [25, 4], [100, 3], [250, 2.5], [500, 2.25], [750, 2], [1000, 1.75]];
    let price = tiers[0][1];
    tiers.forEach(([minimum, tierPrice]) => {
        if (quantity >= minimum) price = tierPrice;
    });
    return price;
}

function sanitizeCustomizations(customizations) {
    return customizations.map(customization => ({
        productCode: customization.productCode || '',
        position: customization.positionLabel || customization.position || '',
        positionLabel: customization.positionLabel || customization.position || '',
        method: normalizeMethod(customization.method),
        type: customization.type || 'logo',
        text: customization.text || '',
        designKey: customization.designKey || '',
        hasLogo: Boolean(customization.logo || customization.logoData),
        logo: safeLogoRef(customization.logo || customization.logoData),
        unitPrice: number(customization.unitPrice || customization.price, 0),
        lineTotal: number(customization.lineTotal || customization.total, 0),
    }));
}

function sanitizeQuotePayload(value, key = '') {
    if (Array.isArray(value)) {
        return value.map(item => sanitizeQuotePayload(item, key)).filter(item => item !== undefined);
    }

    if (value && typeof value === 'object') {
        const cleaned = {};
        Object.entries(value).forEach(([childKey, childValue]) => {
            if (isLargeMediaKey(childKey)) return;
            const sanitized = sanitizeQuotePayload(childValue, childKey);
            if (sanitized !== undefined) cleaned[childKey] = sanitized;
        });
        return cleaned;
    }

    if (typeof value === 'string') {
        if (isBase64Media(value)) return undefined;
        if (value.length > 2000 && isMediaLikeKey(key)) return undefined;
    }

    return value;
}

if (typeof window !== 'undefined') {
    window.sanitizeQuotePayload = sanitizeQuotePayload;
}

function isLargeMediaKey(key) {
    return /^(logoFiles|logoData|imageData|base64|blob|file|fileData|previewData|originalFile)$/i.test(key);
}

function isMediaLikeKey(key) {
    return /(logo|image|graphic|preview|file)/i.test(key);
}

function isBase64Media(value) {
    return /^data:(image|application)\//i.test(value) || /^data:.*;base64,/i.test(value);
}

function safeMediaRef(value) {
    if (!value || typeof value !== 'string' || isBase64Media(value)) return '';
    return value.length > 2000 ? '' : value;
}

function safeLogoRef(value) {
    if (!value || typeof value !== 'string' || isBase64Media(value)) return null;
    return value.length > 2000 ? null : value;
}

function getLogoKey(customization) {
    const source = String(
        customization.originalLogo || customization.logo || customization.logoData ||
        customization.dataUrl || customization.fileData || customization.url ||
        customization.image || ''
    ).trim();
    if (source) {
        return `source:${source.length}:${source.slice(0, 96)}:${source.slice(-96)}`;
    }

    const identity = String(
        customization.designId || customization.logoId || customization.fileName ||
        customization.filename || customization.originalName || customization.name || ''
    ).trim().toLowerCase();
    return identity ? `identity:${identity}` : 'embroidery-design';
}

function getEmbroideryTextKey(textDesign) {
    const text = String(textDesign?.text || '').trim().toLowerCase();
    const font = String(textDesign?.font || textDesign?.fontFamily || 'default').trim().toLowerCase();
    const weight = String(textDesign?.fontWeight || '400').trim().toLowerCase();
    const style = String(textDesign?.fontStyle || 'normal').trim().toLowerCase();
    return `text:${text}:${font}:${weight}:${style}`;
}

function mapPositionToBackendSlug(position) {
    const positionMap = {
        'left-breast': 'left-breast',
        'right-breast': 'right-breast',
        'small-centre-front': 'small-centre-front',
        'large-front-center': 'large-front-center',
        'large-centre-front': 'large-centre-front',
        'left-arm': 'left-sleeve',
        'right-arm': 'right-sleeve',
        'large-back': 'back-center',
        'back-center': 'back-center',
        'left-sleeve': 'left-sleeve',
        'right-sleeve': 'right-sleeve',
    };
    return positionMap[position] || String(position || 'logo').replace(/\s+/g, '-').toLowerCase();
}

function extensionForMimeType(mimeType) {
    if (mimeType === 'image/jpeg') return 'jpg';
    if (mimeType === 'image/png') return 'png';
    if (mimeType === 'image/webp') return 'webp';
    if (mimeType === 'image/gif') return 'gif';
    return 'bin';
}

function dataUrlToFile(dataUrl, baseName) {
    if (!isBase64Media(dataUrl)) return null;
    const parts = String(dataUrl).split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/^data:([^;]+);base64$/i);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], `${baseName}.${extensionForMimeType(mimeType)}`, { type: mimeType });
}

function readBasket() {
    const basket = readJson('quoteBasket') || [];
    if (window.BrandedBasketLogos && Array.isArray(basket)) {
        BrandedBasketLogos.normalizeBasket(basket);
    }
    return basket;
}

function readJson(key) {
    try {
        return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (e) {
        return null;
    }
}

function number(value, fallback) {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function roundMoney(value) {
    return Math.round((number(value, 0) + Number.EPSILON) * 100) / 100;
}

function getCustomerData() {
    return {
        fullName: [
            document.querySelector('[placeholder="First name"]')?.value,
            document.querySelector('[placeholder="Last name"]')?.value,
        ].filter(Boolean).join(' ') || 'Guest',
        email: document.querySelector('[placeholder="Email"]')?.value || '',
        phone: document.querySelector('[placeholder="Phone"]')?.value || '',
        address: document.querySelector('[placeholder="Address line 1"]')?.value || '',
    };
}

function startPromoTimer() {
    const timerEl = document.getElementById('promoTimer');
    if (!timerEl) return;

    let hours = 145, minutes = 26, seconds = 52;

    setInterval(() => {
        seconds--;
        if (seconds < 0) { seconds = 59; minutes--; }
        if (minutes < 0) { minutes = 59; hours--; }
        if (hours < 0) { hours = minutes = seconds = 0; }
        timerEl.textContent = `${hours}H : ${minutes}M : ${String(seconds).padStart(2, '0')}S`;
    }, 1000);
}

document.addEventListener('DOMContentLoaded', () => {
    startPromoTimer();
    console.log('[CHECKOUT] Basket items:', readBasket().length);
    try {
        if (window.self === window.top && typeof window.brandedAdsConversion === 'function') {
            window.brandedAdsConversion('begin_checkout');
        }
    } catch (e) {}
});
