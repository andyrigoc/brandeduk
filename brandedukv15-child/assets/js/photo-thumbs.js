/**
 * Small catalogue photos.
 *
 * Supplier photos are 300-800 KB each. Our API serves small copies of them at
 * /thumbs. This file builds those addresses, loads colour dots only when they
 * come on screen, and goes back to the supplier's photo if a small copy fails.
 * Load it after api-config.js.
 */
(function (w, d) {
    'use strict';

    var CARD = 480;
    var DOT = 64;
    // Keep in step with IMAGE_HOSTS in the backend's routes/thumbs.js.
    var HOSTS = [
        'cdn.pimber.ly',
        'images.uneekclothing.com',
        'uneekdata.blob.core.windows.net',
        'www.fullcollection.com',
        'www.absoluteapparel.co.uk'
    ];

    function apiBase() {
        var base = typeof w.resolveBrandedApiBase === 'function'
            ? w.resolveBrandedApiBase()
            : (w.API_BASE_URL || 'https://api.brandeduk.com');
        return String(base).replace(/\/+$/, '');
    }

    /** Address of the small copy; any photo we cannot shrink keeps its own address. */
    function url(photo, width) {
        var match = /^https:\/\/([^\/?#]+)\//i.exec(photo || '');
        if (!match || HOSTS.indexOf(match[1].toLowerCase()) === -1) return photo || '';
        return apiBase() + '/thumbs?w=' + width + '&u=' + encodeURIComponent(photo);
    }

    /** Shows a photo in a card's <img>, remembering the original as the fallback. */
    function show(img, photo) {
        if (!img) return;
        img.setAttribute('data-photo', photo || '');
        img.src = url(photo, CARD);
    }

    // Image errors do not bubble, so listen in the capture phase.
    d.addEventListener('error', function (event) {
        var img = event.target;
        var photo = img && img.tagName === 'IMG' && img.getAttribute('data-photo');
        if (!photo) return;
        img.removeAttribute('data-photo');
        if (img.getAttribute('src') !== photo) img.src = photo;
    }, true);

    // Browsers open about six connections per server, and the product list uses
    // the same server, so dots take no more than three of them.
    var MAX_LOADING = 3;
    var loading = 0;
    var queue = [];

    function next() {
        while (loading < MAX_LOADING && queue.length) {
            var dot = queue.shift();
            if (dot.isConnected) paintDot(dot); // skip cards that were replaced
        }
    }

    function paintDot(dot) {
        var photo = dot.getAttribute('data-main');
        if (!photo) return;
        var paint = function (address) {
            dot.style.backgroundImage = 'url("' + address.replace(/"/g, '%22') + '")';
        };
        var small = url(photo, DOT);
        var probe = new Image();
        var done = function () { loading -= 1; next(); };
        loading += 1;
        probe.onload = function () { paint(small); done(); };
        probe.onerror = function () { if (small !== photo) paint(photo); done(); };
        probe.src = small;
    }

    var observer = typeof w.IntersectionObserver === 'function'
        ? new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                observer.unobserve(entry.target);
                queue.push(entry.target);
            });
            next();
        }, { rootMargin: '300px 0px' })
        : null;

    /** Loads the colour dots inside a card as each one comes on screen. */
    function watchDots(card) {
        Array.prototype.forEach.call(card.querySelectorAll('.color-dot[data-main]'), function (dot) {
            if (observer) observer.observe(dot);
            else queue.push(dot);
        });
        next();
    }

    w.BrandedPhotos = { url: url, show: show, watchDots: watchDots, CARD: CARD };
})(window, document);
