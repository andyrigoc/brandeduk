/**
 * BrandedQuoteStorage
 *
 * quoteBasket in localStorage must stay small. Customer artwork never belongs
 * there as a data: URL. This module:
 *   1. Replaces data:image payloads with bklogo:<id> references
 *   2. Holds the original bytes in IndexedDB until /api/upload-logo returns a URL
 *   3. Reuses one id for the same artwork across garments and positions
 *   4. Migrates legacy baskets without localStorage.clear()
 *
 * Browser storage here is only the quote JSON + tiny logo refs.
 * Permanent artwork lives on our server (api.brandeduk.com/api/upload-logo).
 */
(function (window) {
  'use strict';

  var BASKET_KEY = 'quoteBasket';
  var GALLERY_KEY = 'brandeduk-logos';
  var IDB_NAME = 'brandeduk-artwork';
  var IDB_STORE = 'logos';
  var IDB_VERSION = 1;
  var REF_PREFIX = 'bklogo:';
  var SCHEMA_VERSION = 1;

  var IMAGE_KEYS = {
    logo: 1, url: 1, dataUrl: 1, fileData: 1, previewData: 1, logoData: 1,
    logoImage: 1, content: 1
  };

  var pendingById = {};
  var blobUrlById = {};
  var serverUrlById = {};
  var uploadInflight = {};
  var uploadPromiseById = {};
  // Why the last upload of each logo failed, so callers can tell the customer.
  var uploadFailureById = {};
  var artworkWrites = [];
  var memoryBasket = null;
  var migrateStarted = false;

  function isDataUrl(value) {
    return typeof value === 'string' && value.indexOf('data:image') === 0;
  }

  function isHttpUrl(value) {
    return typeof value === 'string' && /^https?:\/\//i.test(value);
  }

  function isBlobUrl(value) {
    return typeof value === 'string' && value.indexOf('blob:') === 0;
  }

  function isLogoRef(value) {
    return typeof value === 'string' && value.indexOf(REF_PREFIX) === 0;
  }

  function refFor(id) {
    return REF_PREFIX + id;
  }

  function idForBlobUrl(url) {
    var ids = Object.keys(blobUrlById);
    for (var i = 0; i < ids.length; i++) {
      if (blobUrlById[ids[i]] === url) return ids[i];
    }
    return '';
  }

  function idFromRef(value) {
    return isLogoRef(value) ? value.slice(REF_PREFIX.length) : '';
  }

  function fingerprint(dataUrl) {
    var text = String(dataUrl || '');
    var hash = 2166136261;
    var step = Math.max(1, Math.floor(text.length / 2048));
    for (var i = 0; i < text.length; i += step) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= text.length;
    return 'l' + (hash >>> 0).toString(16) + text.length.toString(16);
  }

  function classifyError(error, operation) {
    var name = error && error.name ? String(error.name) : '';
    var message = error && error.message ? String(error.message) : String(error || '');
    var status = error && error.status ? Number(error.status) : 0;
    var category = 'unknown';
    var customerMessage = 'Something went wrong. Please try again.';
    var recoverable = true;

    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota|storage full/i.test(message)) {
      category = 'quota_exceeded';
      customerMessage = 'The browser could not save this quote locally. Your design is still on screen — submit the quote or try again. Nothing was deleted.';
    } else if (/private|securityerror|the operation is insecure|storage is disabled/i.test(message) || name === 'SecurityError') {
      category = 'storage_unavailable';
      customerMessage = 'This browser is blocking saved quotes (often private mode). You can still finish this quote on this page.';
    } else if (status === 413 || /too large|max 5mb/i.test(message)) {
      category = 'file_too_large';
      customerMessage = 'That file is too large to upload. Please try a PNG or JPG version of your logo.';
    } else if (status === 415 || /unsupported media/i.test(message)) {
      category = 'invalid_file';
      customerMessage = 'That file type is not supported. Use PNG, JPG, WebP, GIF or SVG.';
    } else if (status === 401 || status === 403) {
      category = 'auth_session';
      customerMessage = 'The logo could not be uploaded. Refresh the page and try again.';
    } else if (status >= 500) {
      category = 'server_error';
      customerMessage = 'The logo service is unavailable. Your design is still on this page — try again in a moment.';
    } else if (status === 429) {
      category = 'server_error';
      customerMessage = 'Too many uploads just now. Please wait a few seconds and try again.';
    } else if (/failed to fetch|network|timeout|offline/i.test(message) || name === 'TypeError') {
      category = 'network_timeout';
      customerMessage = 'The logo could not be uploaded. Check your connection and try again. Your design is still on this page.';
    } else if (/invalid or unsupported image/i.test(message)) {
      category = 'invalid_file';
      customerMessage = 'That image could not be read. Try a PNG or JPG.';
    }

    return {
      category: category,
      customerMessage: customerMessage,
      recoverable: recoverable,
      operation: operation || '',
      name: name,
      status: status || undefined
    };
  }

  function logDiagnostic(info) {
    try {
      var payload = {
        source: 'BrandedQuoteStorage',
        category: info.category,
        operation: info.operation,
        status: info.status,
        recovered: !!info.recovered,
        keys: info.keys,
        sizes: info.sizes,
        ua: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 160) : ''
      };
      console.warn('[quote-storage]', payload);
    } catch (e) { /* never log artwork */ }
  }

  function storageKeySizes() {
    var sizes = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key) continue;
        var value = localStorage.getItem(key) || '';
        sizes[key] = value.length;
      }
    } catch (e) { /* ignore */ }
    return sizes;
  }

  function walk(node, visit) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(function (item) { walk(item, visit); });
      return;
    }
    Object.keys(node).forEach(function (key) {
      var value = node[key];
      if (IMAGE_KEYS[key] && typeof value === 'string') visit(node, key, value);
      if (key === 'colorImage' || key === 'sourceColorImage' || key === 'originalColorImage' || key === 'garmentImage') {
        if (isDataUrl(value)) visit(node, key, value);
      }
      if (value && typeof value === 'object') walk(value, visit);
    });
  }

  function rememberLogo(id, dataUrl, filename) {
    if (!id || !dataUrl) return;
    pendingById[id] = { id: id, dataUrl: dataUrl, filename: filename || 'logo' };
    if (!blobUrlById[id] && typeof URL !== 'undefined' && URL.createObjectURL) {
      try {
        var parts = dataUrl.split(',');
        var mime = (dataUrl.match(/^data:([^;]+);/) || [])[1] || 'image/png';
        var binary = atob(parts[1] || '');
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        blobUrlById[id] = URL.createObjectURL(new Blob([bytes], { type: mime }));
      } catch (e) {
        blobUrlById[id] = dataUrl;
      }
    }
  }

  function slimBasket(basket) {
    var source = Array.isArray(basket) ? basket : [];
    var copy;
    try {
      copy = JSON.parse(JSON.stringify(source));
    } catch (e) {
      copy = source;
    }
    var extracted = [];
    walk(copy, function (obj, key, value) {
      if (isLogoRef(value)) {
        var existingId = idFromRef(value);
        if (obj && !obj.logoId) obj.logoId = existingId;
        return;
      }
      if (isHttpUrl(value)) return;
      if (isBlobUrl(value)) {
        // Hydrated refs become blob: URLs; callers that rebuild logo objects can
        // drop logoId, so map the URL back to its id instead of erasing the logo.
        var blobId = idForBlobUrl(value) || obj.logoId;
        if (blobId) {
          obj[key] = refFor(blobId);
          if (!obj.logoId) obj.logoId = blobId;
        } else {
          obj[key] = '';
        }
        return;
      }
      if (!isDataUrl(value)) return;
      var id = fingerprint(value);
      rememberLogo(id, value, obj.filename);
      extracted.push({ id: id, dataUrl: value, filename: obj.filename || 'logo' });
      obj[key] = refFor(id);
      if (!obj.logoId) obj.logoId = id;
    });
    return { basket: copy, extracted: extracted };
  }

  function hydrateBasket(basket) {
    if (!Array.isArray(basket)) return [];
    walk(basket, function (obj, key, value) {
      if (!isLogoRef(value)) return;
      var id = idFromRef(value);
      obj.logoId = obj.logoId || id;
      if (serverUrlById[id]) {
        obj[key] = serverUrlById[id];
        return;
      }
      if (blobUrlById[id]) {
        obj[key] = blobUrlById[id];
        return;
      }
      if (pendingById[id] && pendingById[id].dataUrl) {
        obj[key] = pendingById[id].dataUrl;
      }
    });
    return basket;
  }

  function resolveSrc(value, logoId) {
    if (isHttpUrl(value)) return value;
    var id = logoId || idFromRef(value);
    if (id && serverUrlById[id]) return serverUrlById[id];
    if (id && blobUrlById[id]) return blobUrlById[id];
    if (id && pendingById[id]) return pendingById[id].dataUrl;
    return isDataUrl(value) || isBlobUrl(value) ? value : '';
  }

  function openDb() {
    return new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        var req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function trackArtworkWrite(promise) {
    var tracked = Promise.resolve(promise).then(function () { return true; }, function () { return false; });
    artworkWrites.push(tracked);
    tracked.then(function () {
      var index = artworkWrites.indexOf(tracked);
      if (index >= 0) artworkWrites.splice(index, 1);
    });
    return promise;
  }

  function flushArtwork() {
    return Promise.all(artworkWrites.slice()).then(function () { return true; });
  }

  function idbPut(entry) {
    return trackArtworkWrite(openDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put({
            id: entry.id,
            dataUrl: entry.serverUrl ? '' : entry.dataUrl,
            serverUrl: entry.serverUrl || '',
            filename: entry.filename || 'logo',
            updatedAt: Date.now()
          });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) {
          resolve(false);
        }
      });
    }));
  }

  function idbGetAll() {
    return openDb().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = function () { resolve(req.result || []); };
          req.onerror = function () { resolve([]); };
        } catch (e) {
          resolve([]);
        }
      });
    });
  }

  function idbGet(id) {
    return openDb().then(function (db) {
      if (!db || !id) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).get(id);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) {
          resolve(null);
        }
      });
    });
  }

  /**
   * Return the actual artwork bytes for quote submission. Basket entries may
   * contain only a bklogo reference after Base64 data has moved to IndexedDB,
   * or a permanent Spaces URL after the background upload finishes.
   */
  function getQuoteFile(value, logoId) {
    var source = typeof value === 'string' ? value : '';
    var id = logoId || idFromRef(source);

    if (isDataUrl(source)) return Promise.resolve(source);
    if (id && pendingById[id] && isDataUrl(pendingById[id].dataUrl)) {
      return Promise.resolve(pendingById[id].dataUrl);
    }

    return idbGet(id).then(function (row) {
      if (row && isDataUrl(row.dataUrl)) {
        rememberLogo(id, row.dataUrl, row.filename);
        return row.dataUrl;
      }

      var remoteUrl = (id && serverUrlById[id])
        || (row && isHttpUrl(row.serverUrl) ? row.serverUrl : '')
        || (isHttpUrl(source) || isBlobUrl(source) ? source : '');
      if (!remoteUrl || typeof fetch !== 'function') return null;

      return fetch(remoteUrl, { credentials: 'omit' }).then(function (response) {
        if (!response.ok) return isHttpUrl(remoteUrl) ? remoteUrl : null;
        var contentType = String(response.headers && response.headers.get
          ? response.headers.get('content-type') || ''
          : '');
        // Spaces often serves artwork as application/octet-stream. Only reject
        // an HTML or JSON error page; keep the bytes for png, jpg, svg and pdf.
        if (/^(text\/html|application\/json)/i.test(contentType)) {
          return isHttpUrl(remoteUrl) ? remoteUrl : null;
        }
        return response.blob().then(function (blob) {
          if (blob && blob.size > 0) return blob;
          return isHttpUrl(remoteUrl) ? remoteUrl : null;
        });
      }).catch(function () {
        return isHttpUrl(remoteUrl) ? remoteUrl : null;
      });
    });
  }

  function persistExtracted(extracted) {
    extracted.forEach(function (entry) {
      rememberLogo(entry.id, entry.dataUrl, entry.filename);
      idbPut(entry);
      uploadLogo(entry.id);
    });
  }

  function replaceRefsWithUrl(basket, id, url) {
    if (!Array.isArray(basket) || !id || !url) return;
    var ref = refFor(id);
    walk(basket, function (obj, key, value) {
      if (value === ref || obj.logoId === id) obj[key] = url;
    });
  }

  function rememberUploadedUrl(id, url, filename) {
    if (!id || !isHttpUrl(url)) return null;
    serverUrlById[id] = url;
    delete pendingById[id];
    idbPut({ id: id, serverUrl: url, filename: filename });
    applyServerUrl(id, url);
    return url;
  }

  function uploadEndpoint() {
    // Logos are stored on our own server (api.brandeduk.com), next to order artwork.
    var base = '';
    if (typeof window.resolveBrandedApiBase === 'function') base = window.resolveBrandedApiBase();
    else if (window.API_BASE_URL) base = window.API_BASE_URL;
    else {
      var host = window.location.hostname;
      base = (host === 'localhost' || host === '127.0.0.1' || host === '[::1]')
        ? window.location.origin + '/__api'
        : 'https://api.brandeduk.com';
    }
    return String(base).replace(/\/+$/, '') + '/api/upload-logo';
  }

  function uploadLogo(id) {
    if (id && serverUrlById[id]) return Promise.resolve(serverUrlById[id]);
    if (id && uploadPromiseById[id]) return uploadPromiseById[id];
    var entry = pendingById[id];
    if (!entry || !entry.dataUrl) return Promise.resolve(null);

    var request;
    if (window.BrandedLogoLibrary && typeof window.BrandedLogoLibrary.uploadToServer === 'function') {
      request = window.BrandedLogoLibrary.uploadToServer(entry.dataUrl, null, entry.filename)
        .then(function (result) {
          // The library resizes oversized art first, and reports failures instead of throwing.
          if (!result || !isHttpUrl(result.url)) {
            var failed = new Error((result && result.error) || 'Upload failed');
            failed.status = (result && result.status) || 0;
            throw failed;
          }
          return rememberUploadedUrl(id, result.url, entry.filename);
        });
    } else {
      request = fetch(uploadEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logo: entry.dataUrl, filename: entry.filename })
      }).then(function (res) {
        if (!res.ok) {
          var err = new Error('Upload failed (' + res.status + ')');
          err.status = res.status;
          throw err;
        }
        return res.json();
      }).then(function (data) {
        return rememberUploadedUrl(id, data && data.url, entry.filename);
      });
    }

    uploadInflight[id] = true;
    var promise = request.then(function (url) {
      uploadInflight[id] = false;
      delete uploadPromiseById[id];
      delete uploadFailureById[id];
      return url || null;
    }, function (error) {
      uploadInflight[id] = false;
      delete uploadPromiseById[id];
      var failure = classifyError(error, 'upload_logo');
      uploadFailureById[id] = failure;
      logDiagnostic(Object.assign({}, failure, { recovered: false }));
      return null;
    });
    uploadPromiseById[id] = promise;
    return promise;
  }

  function applyServerUrl(id, url) {
    try {
      var basket = rawRead();
      replaceRefsWithUrl(basket, id, url);
      rawWrite(basket);
      memoryBasket = hydrateBasket(JSON.parse(JSON.stringify(basket)));
    } catch (e) { /* keep refs if rewrite fails */ }

    try {
      var gallery = JSON.parse(localStorage.getItem(GALLERY_KEY) || '[]');
      var changed = false;
      if (Array.isArray(gallery)) {
        gallery.forEach(function (item) {
          if (!item) return;
          if (item.logoId === id || item.url === refFor(id) || isDataUrl(item.url)) {
            if (item.url !== url) {
              item.url = url;
              item.logoId = id;
              changed = true;
            }
          }
        });
        if (changed) localStorage.setItem(GALLERY_KEY, JSON.stringify(gallery));
      }
    } catch (e) { /* ignore */ }
  }

  function slimGallery() {
    try {
      var logos = JSON.parse(localStorage.getItem(GALLERY_KEY) || '[]');
      if (!Array.isArray(logos) || logos.length === 0) return;
      var changed = false;
      logos.forEach(function (item) {
        if (!item || !isDataUrl(item.url)) return;
        var id = fingerprint(item.url);
        rememberLogo(id, item.url, item.filename);
        persistExtracted([{ id: id, dataUrl: item.url, filename: item.filename }]);
        item.logoId = id;
        item.url = serverUrlById[id] || refFor(id);
        changed = true;
      });
      if (changed) localStorage.setItem(GALLERY_KEY, JSON.stringify(logos));
    } catch (e) { /* ignore */ }
  }

  function rawRead() {
    try {
      var parsed = JSON.parse(localStorage.getItem(BASKET_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function rawWrite(basket) {
    localStorage.setItem(BASKET_KEY, JSON.stringify(basket));
  }

  function saveBasket(basket) {
    var source = Array.isArray(basket) ? basket : [];
    var slim = slimBasket(source);
    persistExtracted(slim.extracted);
    slimGallery();

    try {
      rawWrite(slim.basket);
      memoryBasket = hydrateBasket(JSON.parse(JSON.stringify(slim.basket)));
      return { ok: true, category: 'saved', extracted: slim.extracted.length };
    } catch (error) {
      var info = classifyError(error, 'save_basket');
      info.keys = Object.keys(storageKeySizes());
      info.sizes = storageKeySizes();
      try {
        slimGallery();
        rawWrite(slim.basket);
        memoryBasket = hydrateBasket(JSON.parse(JSON.stringify(slim.basket)));
        info.recovered = true;
        logDiagnostic(info);
        return { ok: true, category: 'saved_after_retry', extracted: slim.extracted.length };
      } catch (retryError) {
        memoryBasket = source;
        info.recovered = false;
        logDiagnostic(Object.assign(info, classifyError(retryError, 'save_basket_retry')));
        return {
          ok: false,
          category: info.category,
          customerMessage: info.customerMessage,
          error: retryError
        };
      }
    }
  }

  function loadBasket() {
    var stored = rawRead();
    if (memoryBasket && stored.length === 0) return memoryBasket;
    var hydrated = hydrateBasket(JSON.parse(JSON.stringify(stored)));
    memoryBasket = hydrated;
    if (!migrateStarted) {
      migrateStarted = true;
      migrateLegacy();
    }
    return hydrated;
  }

  function migrateLegacy() {
    return idbGetAll().then(function (rows) {
      rows.forEach(function (row) {
        if (!row || !row.id) return;
        if (row.serverUrl && isHttpUrl(row.serverUrl)) {
          serverUrlById[row.id] = row.serverUrl;
        } else if (row.dataUrl && isDataUrl(row.dataUrl)) {
          rememberLogo(row.id, row.dataUrl, row.filename);
          uploadLogo(row.id);
        }
      });
      var current = rawRead();
      var slim = slimBasket(current);
      if (slim.extracted.length > 0) {
        persistExtracted(slim.extracted);
        try { rawWrite(slim.basket); } catch (e) { /* keep refs in memory */ }
      }
      slimGallery();
      return slim.extracted.length;
    }).catch(function () { return 0; });
  }

  function persistLogo(dataUrl, filename) {
    if (isHttpUrl(dataUrl)) {
      return Promise.resolve({ ok: true, url: dataUrl, logoId: '' });
    }
    if (!isDataUrl(dataUrl)) {
      return Promise.resolve({ ok: false, category: 'invalid_file', customerMessage: 'That image could not be read. Try a PNG or JPG.' });
    }
    var id = fingerprint(dataUrl);
    rememberLogo(id, dataUrl, filename);
    persistExtracted([{ id: id, dataUrl: dataUrl, filename: filename }]);
    return uploadLogo(id).then(function (url) {
      var failure = url ? null : (uploadFailureById[id] || classifyError({ message: 'network' }, 'upload_logo'));
      return {
        ok: !!url,
        url: url || blobUrlById[id] || dataUrl,
        logoId: id,
        pending: !url,
        category: url ? 'saved' : failure.category,
        customerMessage: url ? '' : failure.customerMessage
      };
    });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve) {
      if (!blob || typeof FileReader === 'undefined') {
        resolve('');
        return;
      }
      try {
        var reader = new FileReader();
        reader.onload = function () {
          resolve(typeof reader.result === 'string' ? reader.result : '');
        };
        reader.onerror = function () { resolve(''); };
        reader.readAsDataURL(blob);
      } catch (e) {
        resolve('');
      }
    });
  }

  function fileToDataUrl(file) {
    if (isDataUrl(file)) return Promise.resolve(file);
    if (typeof Blob !== 'undefined' && file instanceof Blob) return blobToDataUrl(file);
    return Promise.resolve('');
  }

  function lookupServerUrl(id) {
    if (id && isHttpUrl(serverUrlById[id])) return Promise.resolve(serverUrlById[id]);
    if (!id) return Promise.resolve('');
    return idbGet(id).then(function (row) {
      if (row && isHttpUrl(row.serverUrl)) {
        serverUrlById[id] = row.serverUrl;
        return row.serverUrl;
      }
      return '';
    });
  }

  /**
   * A shared basket is opened on another browser. blob: and bklogo: only
   * resolve on the machine that uploaded the art, so the payload must carry
   * an https URL (or the image bytes if the upload has not finished).
   */
  function portableLogoSource(value, logoId) {
    if (isHttpUrl(value)) return Promise.resolve(value);
    var id = logoId || idFromRef(value) || idForBlobUrl(value);
    return lookupServerUrl(id).then(function (serverUrl) {
      if (serverUrl) return serverUrl;
      return getQuoteFile(value, id).then(function (file) {
        if (isHttpUrl(file)) return file;
        return fileToDataUrl(file).then(function (dataUrl) {
          if (!isDataUrl(dataUrl)) return '';
          var resolvedId = id || fingerprint(dataUrl);
          rememberLogo(resolvedId, dataUrl);
          return uploadLogo(resolvedId).then(function (url) {
            return isHttpUrl(url) ? url : dataUrl;
          });
        });
      });
    });
  }

  function artworkStillLocal(basket) {
    var local = false;
    walk(basket, function (obj, key, value) {
      if (isBlobUrl(value) || isLogoRef(value)) local = true;
    });
    return local;
  }

  function artworkIdsIn(basket) {
    var seen = {};
    var ids = [];
    walk(basket, function (obj, key, value) {
      if (isHttpUrl(value)) return;
      var id = (obj && obj.logoId) || idFromRef(value);
      if (!id || seen[id]) return;
      seen[id] = true;
      ids.push(id);
    });
    return ids;
  }

  /**
   * localStorage only keeps bklogo: refs. The bytes live in IndexedDB, which
   * the customise iframe writes and the basket page must read before painting.
   */
  function warmArtwork(basket) {
    var source = Array.isArray(basket) ? basket : rawRead();
    var ids = artworkIdsIn(source);
    return Promise.all(ids.map(function (id) {
      if (blobUrlById[id] || isHttpUrl(serverUrlById[id]) || (pendingById[id] && isDataUrl(pendingById[id].dataUrl))) {
        return null;
      }
      return idbGet(id).then(function (row) {
        if (!row) return null;
        if (isHttpUrl(row.serverUrl)) serverUrlById[id] = row.serverUrl;
        if (isDataUrl(row.dataUrl)) rememberLogo(id, row.dataUrl, row.filename);
        return null;
      });
    })).then(function () {
      var stored = rawRead();
      memoryBasket = hydrateBasket(JSON.parse(JSON.stringify(stored)));
      return memoryBasket;
    });
  }

  function prepareBasketForShare(basket) {
    var copy;
    try {
      copy = JSON.parse(JSON.stringify(Array.isArray(basket) ? basket : []));
    } catch (e) {
      return Promise.reject(new Error('This basket could not be prepared for sharing.'));
    }
    var jobs = [];
    var pendingByLogo = {};
    walk(copy, function (obj, key, value) {
      if (isHttpUrl(value)) return;
      if (!isDataUrl(value) && !isBlobUrl(value) && !isLogoRef(value)) return;
      var logoId = (obj && obj.logoId) || idFromRef(value) || idForBlobUrl(value);
      var cacheKey = logoId || value;
      if (!pendingByLogo[cacheKey]) pendingByLogo[cacheKey] = portableLogoSource(value, logoId);
      jobs.push(pendingByLogo[cacheKey].then(function (portable) {
        if (!portable) return;
        obj[key] = portable;
        if (logoId && obj && !obj.logoId) obj.logoId = logoId;
      }));
    });
    return Promise.all(jobs).then(function () {
      if (artworkStillLocal(copy)) {
        throw new Error('The logo artwork could not be included in the share link. Keep this basket open and try again.');
      }
      return copy;
    });
  }

  window.BrandedQuoteStorage = {
    version: SCHEMA_VERSION,
    saveBasket: saveBasket,
    loadBasket: loadBasket,
    migrateLegacy: migrateLegacy,
    persistLogo: persistLogo,
    slimBasket: slimBasket,
    hydrateBasket: hydrateBasket,
    resolveSrc: resolveSrc,
    getQuoteFile: getQuoteFile,
    prepareBasketForShare: prepareBasketForShare,
    warmArtwork: warmArtwork,
    flushArtwork: flushArtwork,
    classifyError: classifyError,
    isDataUrl: isDataUrl,
    isLogoRef: isLogoRef,
    fingerprint: fingerprint,
    refFor: refFor
  };
})(typeof window !== 'undefined' ? window : globalThis);
