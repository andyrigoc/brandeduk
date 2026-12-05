/**
 * Branded UK - Google Ads conversions helper (tag AW-438771987).
 *
 * window.brandedAdsConversion(name, params) sends:
 *   1. gtag('event', name, params)  - recommended event (generate_lead, add_to_cart,
 *      begin_checkout), always.
 *   2. gtag('event', 'conversion', { send_to: 'AW-438771987/<label>', ... }) - only when
 *      a label for that name is filled in CONVERSION_LABELS below.
 *   It refuses 'purchase': a Purchase can only be sent by window.brandedAdsPurchase().
 *
 * Wired automatically:
 *   - generate_lead : analytics event only for successful POST to /api/contact or /api/quotes (contact popup,
 *                     basket / checkout quote request, design tool quote), except the
 *                     quote that is created as the first step of a card payment.
 *   - quote_request: confirmed successful quote submissions only (Google Ads).
 *   - add_to_cart   : the basket (localStorage quoteBasket) gains lines.
 *   - begin_checkout: checkout pages call it on load.
 *   - phone_click   : any click on a tel: link (header, sticky bar, footer, etc.).
 *   - Calls from website: when WEBSITE_CALL_LABEL is filled, the Google tag swaps
 *     020 8974 2722 for a Google forwarding number for visitors from ads.
 *
 * window.brandedAdsPurchase(verified) is called only by payment-success.html with
 * the response of /api/orders/verify-payment. It sends the Purchase conversion
 * once per transaction, and only when the server answered conversionEligible
 * (Stripe confirmed the payment, GBP, total >= 50). The value sent is the amount
 * Stripe actually charged (inc VAT, inc delivery).
 *
 * Since 2026-12-04 the Google tag (AW-438771987) is loaded only by Google Tag Manager
 * (GTM-5Q69DLL9); pages no longer load gtag.js themselves. gtag() calls here go to the
 * dataLayer and are sent by the Google tag inside GTM. Only Purchase is still sent from
 * here (GTM has no paid-order conversion).
 *
 * Enhanced conversions: email / phone from the submitted form are passed with
 * gtag('set', 'user_data', ...) only when the visitor accepted Advertising cookies
 * (ad_user_data granted). Google hashes them before sending.
 */
(function () {
  'use strict';

  var AW_ID = 'AW-438771987';

  // Paste the conversion labels from Google Ads here (Goals > Conversions >
  // the conversion action > Tag setup > "Use Google tag" > the part after
  // "AW-438771987/" in send_to). Leave '' to send only the recommended event.
  var CONVERSION_LABELS = {
    generate_lead: '',
    // Emptied 2026-12-04: quote, contact and call conversions now come only from the
    // GTM container (GTM-5Q69DLL9) managed by the ads agency. Was '_I-uCLDB0rsdEJPCnNEB'.
    quote_request: '',
    add_to_cart: '',
    begin_checkout: '',
    // Website conversion counting clicks on tel: links (Google Ads: "Phone number
    // clicks", Secondary, Count: One).
    phone_click: '',
    // Purchase action. If it is ever emptied, payment-success sends
    // gtag('event','purchase') only, not gtag('event','conversion',{send_to:...}).
    purchase: '_N5MCK3B0rsdEJPCnNEB'
  };

  // "Calls to a phone number on your website" conversion (Goals > Conversions >
  // New > Phone calls). Paste the part after "AW-438771987/" from its snippet.
  // While it is '', visitors always see the real number (no Google forwarding number).
  // Emptied 2026-12-04: the GTM container has its own call conversion that swaps the
  // number; two swaps would fight. Was 'yLQ6COjz17sdEJPCnNEB'.
  var WEBSITE_CALL_LABEL = '';
  var PHONE_DISPLAY = '020 8974 2722';
  var PHONE_TEXT_RE = /(?:\+44\s?(?:\(0\)\s?)?|0)20\s?8974\s?2722|0208\s?974\s?2722/g;
  var PHONE_DIGITS = '2089742722';

  var CURRENCY = 'GBP';
  var PURCHASE_MIN_GBP = 50;
  var PENDING_USER_KEY = 'bukAdsUserData';
  var SENT_TX_KEY = 'bukAdsSentTransactions';

  function debug() {
    if (window.BUK_ADS_DEBUG || /[?&]ads_debug=1\b/.test(window.location.search)) {
      try { console.info.apply(console, ['[BrandedAds]'].concat([].slice.call(arguments))); } catch (e) {}
    }
  }

  function topHelper() {
    if (window.self === window.top) return null;
    try {
      var fn = window.top.__bukAdsFire;
      return typeof fn === 'function' ? fn : null;
    } catch (e) {
      return null;
    }
  }

  function adUserDataGranted() {
    try {
      var c = window.BrandedCookieConsent && window.BrandedCookieConsent.get
        ? window.BrandedCookieConsent.get()
        : JSON.parse(window.localStorage.getItem('brandedukCookieConsent') || 'null');
      return !!(c && c.advertising && (!c.timestamp || Date.now() - c.timestamp < 365 * 864e5));
    } catch (e) {
      return false;
    }
  }

  function normalisePhone(raw) {
    var digits = String(raw || '').replace(/[^\d+]/g, '');
    if (!digits) return '';
    if (digits.indexOf('+') === 0) return /^\+\d{8,15}$/.test(digits) ? digits : '';
    if (digits.indexOf('00') === 0) return normalisePhone('+' + digits.slice(2));
    if (digits.indexOf('44') === 0 && digits.length >= 12) return '+' + digits;
    if (digits.indexOf('0') === 0 && digits.length === 11) return '+44' + digits.slice(1);
    return '';
  }

  function cleanUserData(data) {
    if (!data) return null;
    var out = {};
    var email = String(data.email || '').trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.email = email;
    var phone = normalisePhone(data.phone_number || data.phone);
    if (phone) out.phone_number = phone;
    return out.email || out.phone_number ? out : null;
  }

  function applyUserData(data) {
    var clean = cleanUserData(data);
    if (!clean || !adUserDataGranted() || typeof window.gtag !== 'function') return;
    window.gtag('set', 'user_data', clean);
    debug('user_data set', Object.keys(clean));
  }

  function fire(name, params) {
    params = params || {};
    if (name === 'purchase') return;
    var top = topHelper();
    if (top) {
      top(name, params);
      return;
    }
    if (typeof window.gtag !== 'function') return;

    var eventParams = {};
    Object.keys(params).forEach(function (key) {
      if (key !== 'user_data') eventParams[key] = params[key];
    });
    if (params.user_data) applyUserData(params.user_data);

    window.gtag('event', name, eventParams);
    debug('event', name, eventParams);

    var label = CONVERSION_LABELS[name];
    if (label) {
      var conversion = { send_to: AW_ID + '/' + label };
      if (typeof eventParams.value === 'number' && isFinite(eventParams.value)) {
        conversion.value = eventParams.value;
        conversion.currency = eventParams.currency || CURRENCY;
      }
      if (eventParams.transaction_id) conversion.transaction_id = String(eventParams.transaction_id);
      window.gtag('event', 'conversion', conversion);
      debug('conversion', name, conversion);
    }
  }

  function readJson(storage, key) {
    try { return JSON.parse(storage.getItem(key) || 'null'); } catch (e) { return null; }
  }

  function basketItems(raw) {
    try {
      var list = JSON.parse(raw || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function toNumber(v) {
    var n = parseFloat(v);
    return isFinite(n) ? n : NaN;
  }

  function mapItem(item) {
    var out = {
      item_id: String(item.code || item.productCode || item.sku || item.id || ''),
      item_name: String(item.productName || item.name || item.title || ''),
      quantity: Math.max(1, Math.round(toNumber(item.quantity || item.qty || item.totalQuantity) || 1))
    };
    var price = toNumber(item.unitPrice || item.price);
    if (isFinite(price) && price > 0) out.price = Math.round(price * 100) / 100;
    return out;
  }

  function basketValue(list, useSiteTotals) {
    if (useSiteTotals && typeof window.calculateBasketTotals === 'function') {
      try {
        var totals = window.calculateBasketTotals(list);
        var inc = toNumber(totals && (totals.totalIncVat || totals.displayTotal || totals.total));
        if (isFinite(inc) && inc > 0) return Math.round(inc * 100) / 100;
      } catch (e) {}
    }
    var sum = list.reduce(function (acc, item) {
      var line = toNumber(item.itemTotal);
      if (!isFinite(line)) line = (toNumber(item.unitPrice || item.price) || 0) * (toNumber(item.quantity) || 0);
      return acc + (isFinite(line) ? line : 0);
    }, 0);
    return sum > 0 ? Math.round(sum * 100) / 100 : NaN;
  }

  window.__bukAdsFire = fire;

  window.brandedAdsConversion = function (name, params) {
    params = params || {};
    try {
      if (name === 'begin_checkout') {
        var list = basketItems(window.localStorage.getItem('quoteBasket'));
        if (!list.length) return;
        if (!params.items) params.items = list.map(mapItem);
        if (params.value == null) {
          var value = basketValue(list, true);
          if (isFinite(value)) { params.value = value; params.currency = CURRENCY; }
        }
      } else if (name === 'purchase') {
        debug('refused: purchase only via brandedAdsPurchase()');
        return;
      }
    } catch (e) {}
    fire(name, params);
  };

  function alreadySent(txId) {
    var sent = readJson(window.localStorage, SENT_TX_KEY) || [];
    var sessionFlag = false;
    try { sessionFlag = window.sessionStorage.getItem(SENT_TX_KEY + ':' + txId) === '1'; } catch (e) {}
    return sessionFlag || sent.indexOf(txId) !== -1;
  }

  function markSent(txId) {
    var sent = readJson(window.localStorage, SENT_TX_KEY) || [];
    sent.push(txId);
    try { window.localStorage.setItem(SENT_TX_KEY, JSON.stringify(sent.slice(-20))); } catch (e) {}
    try { window.sessionStorage.setItem(SENT_TX_KEY + ':' + txId, '1'); } catch (e) {}
  }

  // verified = JSON from /api/orders/verify-payment. Returns true when sent.
  window.brandedAdsPurchase = function (verified) {
    try {
      if (window.self !== window.top) return false;
      if (!verified || verified.verified !== true || verified.paid !== true || verified.conversionEligible !== true) {
        debug('purchase not sent: not eligible', verified);
        return false;
      }
      var value = toNumber(verified.total);
      var txId = String(verified.transactionId || verified.orderNumber || '').trim();
      if (!isFinite(value) || value < PURCHASE_MIN_GBP || String(verified.currency).toUpperCase() !== CURRENCY || !txId) {
        debug('purchase not sent: invalid server data', verified);
        return false;
      }
      if (alreadySent(txId)) {
        debug('purchase already sent for', txId);
        return false;
      }
      if (typeof window.gtag !== 'function') return false;
      markSent(txId);

      var user = readJson(window.sessionStorage, PENDING_USER_KEY);
      if (user) applyUserData(user);
      try { window.sessionStorage.removeItem(PENDING_USER_KEY); } catch (e) {}

      var params = { transaction_id: txId, value: value, currency: CURRENCY };
      window.gtag('event', 'purchase', params);
      debug('event', 'purchase', params);
      if (CONVERSION_LABELS.purchase) {
        var conversion = { send_to: AW_ID + '/' + CONVERSION_LABELS.purchase, value: value, currency: CURRENCY, transaction_id: txId };
        window.gtag('event', 'conversion', conversion);
        debug('conversion', 'purchase', conversion);
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  // ---- generate_lead: successful contact / quote submissions ----------------

  var CONTACT_RE = /\/api\/contact\/?(?:[?#]|$)/;
  var QUOTE_RE = /\/api\/quotes\/?(?:[?#]|$)/;

  function findContact(obj, depth) {
    var found = {};
    (function walk(node, d) {
      if (!node || typeof node !== 'object' || d > 4) return;
      Object.keys(node).forEach(function (key) {
        var val = node[key];
        if (typeof val === 'string') {
          if (!found.email && /^(email|customerEmail|emailAddress)$/i.test(key)) found.email = val;
          else if (!found.phone && /^(phone|telephone|phoneNumber|mobile|customerPhone)$/i.test(key)) found.phone = val;
        } else if (val && typeof val === 'object' && !(typeof Blob !== 'undefined' && val instanceof Blob)) {
          walk(val, d + 1);
        }
      });
    })(obj, depth || 0);
    return found;
  }

  function parseBody(body) {
    if (!body) return null;
    if (typeof body === 'string') {
      try { return JSON.parse(body); } catch (e) { return null; }
    }
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      var out = {};
      body.forEach(function (value, key) {
        if (typeof value !== 'string') return;
        if (/^[\[{]/.test(value)) {
          try { out[key] = JSON.parse(value); return; } catch (e) {}
        }
        out[key] = value;
      });
      return out;
    }
    return null;
  }

  function isCheckoutPage() {
    return /checkout/i.test(window.location.pathname);
  }

  function checkoutIsQuoteMode() {
    try {
      if (typeof window.coIsQuoteMode === 'function') return !!window.coIsQuoteMode();
      var mode = new URLSearchParams(window.location.search).get('mode');
      if (mode) return mode.toLowerCase() === 'quote';
      return window.sessionStorage.getItem('checkoutMode') === 'quote';
    } catch (e) { return false; }
  }

  function onSubmitted(kind, data, json, cardFlow) {
    if (data && data.quoteData && typeof data.quoteData === 'object') data = data.quoteData;
    var contact = findContact(data);
    if (kind === 'quote' && cardFlow) {
      // Card payment flow: not a lead. Keep the customer's email/phone (only with
      // ad_user_data consent) for enhanced conversions on the verified Purchase.
      try {
        var clean = cleanUserData(contact);
        if (clean && adUserDataGranted()) window.sessionStorage.setItem(PENDING_USER_KEY, JSON.stringify(clean));
      } catch (e) {}
      return;
    }
    // Only a confirmed genuine quote is a Google Ads quote conversion.
    var id = json && (json.quoteId || (json.data && json.data.quoteId) || json.id || (json.quote && (json.quote.quoteId || json.quote.id)));
    var confirmed = !!(json && json.success !== false && (json.success === true || id));
    if (kind === 'quote' && !confirmed) return;
    var params = { lead_source: kind === 'contact' ? 'contact_form' : 'quote_request', currency: CURRENCY, user_data: contact };
    if (kind === 'quote' && id) params.transaction_id = String(id);
    window.brandedAdsConversion('generate_lead', params);
    if (kind === 'quote') window.brandedAdsConversion('quote_request', params);
  }

  if (typeof window.fetch === 'function' && !window.fetch.__bukAdsWrapped) {
    var originalFetch = window.fetch;
    var wrappedFetch = function (input, init) {
      var promise = originalFetch.apply(window, arguments);
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || String(input || '');
        var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        var kind = method === 'POST' ? (CONTACT_RE.test(url) ? 'contact' : (QUOTE_RE.test(url) ? 'quote' : '')) : '';
        if (kind) {
          var data = parseBody(init && init.body);
          var cardFlow = kind === 'quote' && isCheckoutPage() && !checkoutIsQuoteMode();
          promise.then(function (response) {
            if (!response || !response.ok) return;
            // Some endpoints answer 200 with { success: false }; those are not leads.
            response.clone().json().then(function (json) {
              if (json && json.success === false) return;
              onSubmitted(kind, data, json, cardFlow);
            }, function () {
              onSubmitted(kind, data, null, cardFlow);
            });
          }, function () {});
        }
      } catch (e) {}
      return promise;
    };
    wrappedFetch.__bukAdsWrapped = true;
    window.fetch = wrappedFetch;
  }

  // ---- add_to_cart: basket gains lines --------------------------------------

  try {
    var storageProto = window.Storage && window.Storage.prototype;
    if (storageProto && !storageProto.setItem.__bukAdsWrapped) {
      var originalSetItem = storageProto.setItem;
      var wrappedSetItem = function (key, value) {
        var before = null;
        var watch = this === window.localStorage && key === 'quoteBasket';
        if (watch) {
          try { before = basketItems(this.getItem('quoteBasket')); } catch (e) { watch = false; }
        }
        var result = originalSetItem.apply(this, arguments);
        if (watch) {
          try {
            var after = basketItems(value);
            if (after.length > before.length) {
              var added = after.slice(before.length);
              var addedValue = basketValue(added);
              var params = { items: added.map(mapItem) };
              if (isFinite(addedValue)) { params.value = addedValue; params.currency = CURRENCY; }
              window.setTimeout(function () { window.brandedAdsConversion('add_to_cart', params); }, 0);
            }
          } catch (e) {}
        }
        return result;
      };
      wrappedSetItem.__bukAdsWrapped = true;
      storageProto.setItem = wrappedSetItem;
    }
  } catch (e) {}

  // ---- phone_click: clicks on tel: links --------------------------------------

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', function (event) {
      var link = event.target && event.target.closest ? event.target.closest('a[href^="tel:"]') : null;
      if (!link) return;
      window.brandedAdsConversion('phone_click', {
        link_url: link.getAttribute('href'),
        link_text: String(link.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)
      });
    }, true);
  }

  // ---- Calls from website: Google forwarding number swap ----------------------
  // Visitors from an ad (with ad_storage consent) get a Google forwarding number,
  // so the call is tied to the click, keyword and page. The callback swaps every
  // format of our number, in text and in tel: links, including content added later.

  function isOurTel(href) {
    var digits = String(href || '').replace(/\D/g, '');
    return digits.slice(-PHONE_DIGITS.length) === PHONE_DIGITS && digits.length <= 13;
  }

  function swapNumber(root, display, telDigits) {
    if (!root) return;
    if (root.nodeType === 3) {
      PHONE_TEXT_RE.lastIndex = 0;
      if (PHONE_TEXT_RE.test(root.nodeValue)) root.nodeValue = root.nodeValue.replace(PHONE_TEXT_RE, display);
      return;
    }
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA|INPUT)$/.test(root.nodeName)) return;
    var links = root.matches && root.matches('a[href^="tel:"]') ? [root] : [];
    links = links.concat([].slice.call(root.querySelectorAll ? root.querySelectorAll('a[href^="tel:"]') : []));
    links.forEach(function (a) {
      if (isOurTel(a.getAttribute('href'))) a.setAttribute('href', 'tel:' + telDigits);
      if (a.hasAttribute('aria-label')) a.setAttribute('aria-label', a.getAttribute('aria-label').replace(PHONE_TEXT_RE, display));
    });
    var walker = document.createTreeWalker(root, 4, null, false);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      if (n.parentNode && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.nodeName)) return;
      swapNumber(n, display, telDigits);
    });
  }

  // The site shows and dials UK numbers in national format only (owner's rule: no +44).
  function toNational(number) {
    return String(number || '').trim().replace(/^\+44\s?(?:\(0\)\s?)?/, '0');
  }

  function onForwardingNumber(formattedNumber, mobileNumber) {
    var display = toNational(formattedNumber);
    var telDigits = toNational(mobileNumber || formattedNumber).replace(/\D/g, '');
    if (!display || !telDigits || telDigits.replace(/\D/g, '').slice(-PHONE_DIGITS.length) === PHONE_DIGITS) return;
    debug('forwarding number', display);
    var apply = function () {
      swapNumber(document.body, display, telDigits);
      if (typeof MutationObserver === 'function') {
        new MutationObserver(function (records) {
          records.forEach(function (r) {
            if (r.type === 'characterData') swapNumber(r.target, display, telDigits);
            else [].forEach.call(r.addedNodes, function (n) { swapNumber(n, display, telDigits); });
          });
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
      }
    };
    if (document.body) apply();
    else document.addEventListener('DOMContentLoaded', apply);
  }

  // Google needs the number exactly as the page shows it ("020 8974 2722" on most
  // pages, "0208 974 2722" in the shared header), so read it from the page.
  function displayedNumber() {
    var texts = [].map.call(document.querySelectorAll('a[href^="tel:"]'), function (a) { return a.textContent || ''; });
    if (document.body) texts.push(document.body.innerText || document.body.textContent || '');
    for (var i = 0; i < texts.length; i++) {
      PHONE_TEXT_RE.lastIndex = 0;
      var m = PHONE_TEXT_RE.exec(texts[i]);
      if (m) return m[0].replace(/\s+/g, ' ').trim();
    }
    return PHONE_DISPLAY;
  }

  var websiteCallsConfigured = false;
  function configureWebsiteCalls() {
    if (websiteCallsConfigured) return;
    websiteCallsConfigured = true;
    var shown = displayedNumber();
    window.gtag('config', AW_ID + '/' + WEBSITE_CALL_LABEL, {
      phone_conversion_number: shown,
      phone_conversion_callback: onForwardingNumber
    });
    debug('website call conversion configured', shown);
  }

  if (WEBSITE_CALL_LABEL && window.self === window.top && typeof window.gtag === 'function') {
    if (document.readyState === 'complete') configureWebsiteCalls();
    else {
      document.addEventListener('DOMContentLoaded', configureWebsiteCalls);
      window.addEventListener('load', configureWebsiteCalls);
    }
  }

  // Calls made before this file loaded (inline stub in <head>).
  var queued = window.brandedAdsQueue || [];
  window.brandedAdsQueue = [];
  queued.forEach(function (args) {
    try { window.brandedAdsConversion.apply(window, args); } catch (e) {}
  });
})();
