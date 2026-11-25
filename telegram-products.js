(function () {
  'use strict';

  var MAX_PRODUCTS = 12;
  var MAX_PAYLOAD_BYTES = 65536;
  var IMAGE_HOSTS = new Set([
    'cdn.pimber.ly',
    'www.absoluteapparel.co.uk',
    'absoluteapparel.co.uk',
    'www.fullcollection.com',
    'images.uneekclothing.com'
  ]);
  var telegramApp = window.Telegram && window.Telegram.WebApp;
  var app = telegramApp && telegramApp.initData ? telegramApp : null;
  var list = document.getElementById('product-list');
  var count = document.getElementById('product-count');
  var note = document.getElementById('page-note');
  var apiBase = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? '/__api/api/products'
    : 'https://api.brandeduk.com/api/products';

  function applyTelegramTheme() {
    if (!app || !app.themeParams) return;
    var root = document.documentElement;
    var theme = app.themeParams;
    if (theme.bg_color) root.style.setProperty('--tg-theme-bg-color', theme.bg_color);
    if (theme.text_color) root.style.setProperty('--tg-theme-text-color', theme.text_color);
    if (theme.hint_color) root.style.setProperty('--tg-theme-hint-color', theme.hint_color);
    if (theme.secondary_bg_color) {
      root.style.setProperty('--tg-theme-secondary-bg-color', theme.secondary_bg_color);
    }
  }

  function decodeBase64Url(token) {
    if (!/^[A-Za-z0-9_-]+$/.test(token) || token.length > MAX_PAYLOAD_BYTES * 2) {
      throw new Error('Invalid product list');
    }
    var base64 = token.replace(/-/g, '+').replace(/_/g, '/');
    base64 += '='.repeat((4 - base64.length % 4) % 4);
    var binary = atob(base64);
    if (binary.length > MAX_PAYLOAD_BYTES) throw new Error('Product list is too large');
    return Uint8Array.from(binary, function (character) {
      return character.charCodeAt(0);
    });
  }

  async function inflateSnapshot(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    var reader = stream.getReader();
    var chunks = [];
    var length = 0;
    while (true) {
      var part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > MAX_PAYLOAD_BYTES) {
        await reader.cancel();
        throw new Error('Product list is too large');
      }
      chunks.push(part.value);
    }
    var output = new Uint8Array(length);
    var offset = 0;
    chunks.forEach(function (chunk) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    });
    return output;
  }

  async function readSnapshot() {
    var params = new URLSearchParams(location.search);
    var token = params.get('p');
    if (!token) throw new Error('Missing product list');
    var bytes = decodeBase64Url(token);
    if (params.get('z') === '1') {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('This Telegram version cannot open the product list. Please update Telegram.');
      }
      bytes = await inflateSnapshot(bytes);
    }
    var products = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(products) || products.length === 0 || products.length > MAX_PRODUCTS) {
      throw new Error('Invalid product list');
    }
    products.forEach(function (product) {
      if (!product || !/^[A-Za-z0-9_-]{1,40}$/.test(product.code) ||
          typeof product.name !== 'string' || product.name.length > 180 ||
          !Array.isArray(product.details) || product.details.length > 16 ||
          product.details.some(function (detail) {
            return typeof detail !== 'string' || detail.length > 1024;
          })) {
        throw new Error('Invalid product details');
      }
    });
    return products;
  }

  function safeImageUrl(value) {
    if (typeof value !== 'string') return null;
    try {
      var url = new URL(value);
      if (url.protocol !== 'https:' || !IMAGE_HOSTS.has(url.hostname) ||
          url.username || url.password) return null;
      return url.href;
    } catch (error) {
      return null;
    }
  }

  function imageFromProduct(product, code) {
    if (!product || product.code !== code) return null;
    if (Array.isArray(product.colors)) {
      for (var i = 0; i < product.colors.length; i += 1) {
        var color = product.colors[i];
        if (!color || typeof color.name !== 'string' || color.name.toLowerCase() === 'model') {
          continue;
        }
        var image = safeImageUrl(color.thumb) || safeImageUrl(color.main);
        if (image) return image;
      }
    }
    return safeImageUrl(product.image);
  }

  function createCard(product) {
    var item = document.createElement('li');
    item.className = 'product-card';

    var imageWrap = document.createElement('div');
    imageWrap.className = 'product-image-wrap';
    var image = document.createElement('img');
    image.className = 'product-image is-hidden';
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', function () {
      image.classList.add('is-hidden');
      imageWrap.classList.remove('has-image');
    });
    image.addEventListener('load', function () {
      imageWrap.classList.add('has-image');
    });
    imageWrap.appendChild(image);

    var copy = document.createElement('div');
    copy.className = 'product-copy';
    var code = document.createElement('span');
    code.className = 'product-code';
    code.textContent = product.code;
    var name = document.createElement('h2');
    name.className = 'product-name';
    name.textContent = product.name;
    var details = document.createElement('div');
    details.className = 'product-details';
    product.details.forEach(function (text) {
      var line = document.createElement('span');
      line.className = 'product-detail';
      line.textContent = text;
      details.appendChild(line);
    });
    copy.append(code, name, details);

    var view = document.createElement('a');
    view.className = 'view-link';
    view.href = 'https://www.brandeduk.com/mobile/customize-mobile?code=' +
      encodeURIComponent(product.code);
    view.setAttribute('aria-label', 'View ' + product.code + ' on Branded UK');
    view.innerHTML = 'View <span aria-hidden="true">↗</span>';
    view.addEventListener('click', function (event) {
      if (app && typeof app.openLink === 'function') {
        event.preventDefault();
        app.openLink(view.href);
      }
    });

    item.append(imageWrap, copy, view);
    return { element: item, image: image };
  }

  async function loadProductImage(code, image) {
    var response = await fetch(apiBase + '/' + encodeURIComponent(code), {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw new Error('Product image request failed');
    var data = await response.json();
    var url = imageFromProduct(data, code);
    if (url) {
      image.src = url;
      image.classList.remove('is-hidden');
      image.parentElement.classList.add('has-image');
    }
  }

  async function loadImages(cards) {
    var next = 0;
    var failures = 0;
    async function worker() {
      while (next < cards.length) {
        var card = cards[next];
        next += 1;
        try {
          await loadProductImage(card.product.code, card.image);
        } catch (error) {
          failures += 1;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, cards.length) }, worker));
    if (failures) {
      note.textContent = 'Some product photos could not be loaded. The saved details and prices are still shown.';
    }
  }

  async function init() {
    if (app) {
      app.ready();
      app.expand();
      applyTelegramTheme();
      if (app.BackButton) {
        app.BackButton.show();
        app.BackButton.onClick(function () {
          app.close();
        });
      }
      if (typeof app.onEvent === 'function') app.onEvent('themeChanged', applyTelegramTheme);
    }

    try {
      var products = await readSnapshot();
      count.textContent = products.length + (products.length === 1 ? ' item' : ' items');
      note.textContent = 'Selected for this conversation · saved handoff prices';
      var cards = products.map(function (product) {
        var card = createCard(product);
        list.appendChild(card.element);
        return { product: product, image: card.image };
      });
      await loadImages(cards);
    } catch (error) {
      list.replaceChildren();
      count.textContent = '';
      note.textContent = '';
      var message = document.createElement('li');
      message.className = 'error-state';
      message.textContent = error instanceof Error
        ? error.message + ' Reopen the product list from the Telegram handoff.'
        : 'Could not open this product list. Reopen it from the Telegram handoff.';
      list.appendChild(message);
    }
  }

  void init();
}());
