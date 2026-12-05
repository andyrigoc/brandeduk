/**
 * Form guard (browser side). Carries proof to the server; the server decides.
 *
 *  1. Gets a signed, timed ticket from /api/form-guard/ticket when the page loads.
 *  2. Adds a hidden trap field (honeypot) to every form. People never see it;
 *     bots that fill every field fill it too.
 *  3. Every POST to /api/contact or /api/quotes carries the ticket and the trap
 *     value in X-Form-Guard / X-Form-Guard-Hp headers. Nothing is blocked here.
 */
(function (window, document) {
  'use strict';
  if (window.__brandedFormGuard) return;
  window.__brandedFormGuard = true;

  var HP_NAME = 'bk_confirm_hp';
  var GUARDED = /\/api\/(contact|quotes)\/?(\?|$)/;
  var ticket = '';
  var ticketPromise = null;

  function apiBase() {
    if (typeof window.resolveBrandedApiBase === 'function') return String(window.resolveBrandedApiBase()).replace(/\/+$/, '');
    if (window.API_BASE_URL) return String(window.API_BASE_URL).replace(/\/+$/, '');
    var host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return window.location.origin + '/__api';
    return 'https://api.brandeduk.com';
  }

  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;

  function loadTicket() {
    if (!nativeFetch) return Promise.resolve('');
    ticketPromise = nativeFetch(apiBase() + '/api/form-guard/ticket', { cache: 'no-store', credentials: 'omit' })
      .then(function (res) { return res.ok ? res.json() : {}; })
      .then(function (data) { ticket = (data && data.ticket) || ''; return ticket; })
      .catch(function () { return ''; });
    return ticketPromise;
  }

  function currentTicket() {
    if (ticket) return Promise.resolve(ticket);
    if (!ticketPromise) loadTicket();
    // Never hold a real customer up for long: send without a ticket after 2 s.
    return Promise.race([ticketPromise, new Promise(function (resolve) { setTimeout(function () { resolve(''); }, 2000); })]);
  }

  /* ── honeypot ───────────────────────────────────────────── */

  function addTrap(form) {
    if (!form || form.querySelector('input[name="' + HP_NAME + '"]')) return;
    var wrap = document.createElement('div');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.cssText = 'position:absolute!important;left:-10000px!important;top:auto!important;width:1px!important;height:1px!important;overflow:hidden!important;';
    var input = document.createElement('input');
    input.type = 'text';
    input.name = HP_NAME;
    input.tabIndex = -1;
    input.autocomplete = 'off';
    input.setAttribute('data-fg-hp', '');
    wrap.appendChild(input);
    form.appendChild(wrap);
  }

  function trapValue() {
    var traps = document.querySelectorAll('input[data-fg-hp]');
    for (var i = 0; i < traps.length; i += 1) {
      if (traps[i].value) return String(traps[i].value).slice(0, 200);
    }
    return '';
  }

  function trapAllForms(root) {
    var forms = (root || document).querySelectorAll ? (root || document).querySelectorAll('form') : [];
    for (var i = 0; i < forms.length; i += 1) addTrap(forms[i]);
    if (root && root.tagName === 'FORM') addTrap(root);
  }

  /* ── fetch: attach ticket + trap to contact / quote posts ── */

  function requestUrl(input) {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    return String(input || '');
  }

  if (nativeFetch) {
    window.fetch = function (input, init) {
      var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var url = requestUrl(input);
      if (method !== 'POST' || !GUARDED.test(url.split('#')[0])) return nativeFetch(input, init);
      return currentTicket().then(function (value) {
        var options = Object.assign({}, init || {});
        var headers = new Headers(options.headers || (input && input.headers) || {});
        if (value) headers.set('X-Form-Guard', value);
        var trap = trapValue();
        if (trap) headers.set('X-Form-Guard-Hp', trap);
        options.headers = headers;
        // A fresh ticket for the next submission from this page.
        ticket = '';
        loadTicket();
        return nativeFetch(input, options);
      });
    };
  }

  /* ── start ──────────────────────────────────────────────── */

  function start() {
    if (!ticketPromise) loadTicket(); // after api-config.js has set the API address
    trapAllForms(document);
    if (window.MutationObserver) {
      new MutationObserver(function (changes) {
        for (var i = 0; i < changes.length; i += 1) {
          var added = changes[i].addedNodes;
          for (var j = 0; j < added.length; j += 1) {
            if (added[j].nodeType === 1) trapAllForms(added[j]);
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window, document);
