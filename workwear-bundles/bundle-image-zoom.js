/*
 * Workwear bundles (PC): zoom button on the product photos of an open bundle.
 *
 * Adds a small button to each .card__bundle-shot and opens the photo large in
 * a <dialog>. The button is only shown in the open PC bundle (see
 * bundles-soft-ui.css). Cards are rendered by app.js, so new figures are
 * picked up with a MutationObserver.
 */
(function () {
    'use strict';

    var ZOOM_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
        '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
        '<path d="M16 16l4.5 4.5M11 8v6M8 11h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
        '</svg>';

    var dialog = null;

    function ensureDialog() {
        if (dialog) return dialog;
        dialog = document.createElement('dialog');
        dialog.className = 'bsu-zoom';
        dialog.setAttribute('aria-label', 'Enlarged product image');
        dialog.innerHTML =
            '<button type="button" class="bsu-zoom__close" aria-label="Close enlarged image">&times;</button>' +
            '<img class="bsu-zoom__img" alt="">';
        dialog.querySelector('.bsu-zoom__close').addEventListener('click', function () {
            dialog.close();
        });
        // Click on the dark backdrop closes it.
        dialog.addEventListener('click', function (event) {
            if (event.target === dialog) dialog.close();
        });
        document.body.appendChild(dialog);
        return dialog;
    }

    function openZoom(img, label) {
        var d = ensureDialog();
        var big = d.querySelector('.bsu-zoom__img');
        big.src = img.currentSrc || img.src;
        big.alt = label || '';
        if (typeof d.showModal === 'function') d.showModal();
        else d.setAttribute('open', '');
    }

    function addButton(figure) {
        if (figure.querySelector(':scope > .bsu-zoom-btn')) return;
        var img = figure.querySelector(':scope > img');
        if (!img) return;
        var name = figure.querySelector('figcaption strong');
        var label = name ? name.textContent.trim() : 'product';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bsu-zoom-btn';
        btn.setAttribute('aria-label', 'Zoom image of ' + label);
        btn.innerHTML = ZOOM_ICON;
        btn.addEventListener('click', function (event) {
            // Keep the click from reaching the card's own open/close handlers.
            event.preventDefault();
            event.stopPropagation();
            openZoom(img, label);
        });
        figure.appendChild(btn);
    }

    function scan(root) {
        (root || document).querySelectorAll('.card__bundle-shot').forEach(addButton);
    }

    function start() {
        scan(document);
        new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                if (mutations[i].addedNodes.length) {
                    scan(document);
                    return;
                }
            }
        }).observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
