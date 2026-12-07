/**
 * BrandedLogoOnGarment — shows a customer logo on the colour of the garment
 * it will be printed on.
 *
 * Markup: a box with the logo <img> inside. The box carries
 *   data-garment-hex   — starting colour (from the colour name), optional
 *   data-garment-image — garment photo; its real colour is measured with the
 *                        BrandedColorHex eyedropper and replaces the start colour
 * and the <img> calls BrandedLogoOnGarment.mark(this) on load.
 *
 * Classes set on the box:
 *   has-garment-bg        background = garment colour (via --logo-garment)
 *   is-light-logo         no garment colour and a white/light logo (navy box)
 *   is-low-contrast-light light logo on a light garment (thin dark outline)
 *   is-low-contrast-dark  dark logo on a dark garment (thin light outline)
 */
(function (window) {
    'use strict';

    function parseHex(hex) {
        var value = String(hex || '').trim();
        if (value && value.charAt(0) !== '#') value = '#' + value;
        return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';
    }

    function hexLuma(hex) {
        var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(parseHex(hex));
        if (!m) return null;
        return 0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16);
    }

    function setBackground(box, hex) {
        if (!box) return;
        var value = parseHex(hex);
        box.classList.toggle('has-garment-bg', !!value);
        if (value) {
            box.style.setProperty('--logo-garment', value);
            box.dataset.garmentHex = value;
        } else {
            box.style.removeProperty('--logo-garment');
            delete box.dataset.garmentHex;
        }
    }

    // Share of light and dark pixels among the visible pixels of a logo.
    function tone(img) {
        var size = 48;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        var data = ctx.getImageData(0, 0, size, size).data;
        var visible = 0;
        var light = 0;
        var dark = 0;
        for (var i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 40) continue;
            visible += 1;
            var luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
            if (luma > 215) light += 1;
            else if (luma < 80) dark += 1;
        }
        return {
            light: visible > 0 && light / visible > 0.2 && light > dark,
            dark: visible > 0 && dark / visible > 0.2 && dark > light
        };
    }

    function applyTone(box, source) {
        var t = tone(source);
        var garmentLuma = hexLuma(box.dataset.garmentHex);
        var onGarment = garmentLuma !== null;
        box.classList.toggle('is-light-logo', !onGarment && t.light);
        box.classList.toggle('is-low-contrast-light', onGarment && t.light && garmentLuma > 180);
        box.classList.toggle('is-low-contrast-dark', onGarment && t.dark && garmentLuma < 90);
    }

    function checkTone(img) {
        var box = img && img.parentElement;
        if (!box || !img.naturalWidth) return;
        try {
            applyTone(box, img);
        } catch (error) {
            // Logo from another site without CORS: read a CORS copy instead.
            if (img.dataset.toneCopy) return;
            img.dataset.toneCopy = '1';
            var copy = new Image();
            copy.crossOrigin = 'anonymous';
            copy.onload = function () { try { applyTone(box, copy); } catch (e) { /* leave as is */ } };
            copy.src = img.currentSrc || img.src;
        }
    }

    // Swap the colour-name hex for the colour measured on the garment photo.
    function refineFromPhoto(box, img) {
        var image = box.dataset.garmentImage;
        var colorHex = window.BrandedColorHex;
        if (!image || !colorHex || typeof colorHex.sampleFromImage !== 'function') return;
        if (box.dataset.garmentSampled === image) return;
        box.dataset.garmentSampled = image;
        colorHex.sampleFromImage(image).then(function (hex) {
            var sampled = parseHex(hex);
            if (!sampled || !colorHex.isUsableHex(sampled) || !box.isConnected) return;
            if (box.dataset.garmentImage !== image) return;
            setBackground(box, sampled);
            if (img && img.complete) checkTone(img);
        }).catch(function () {});
    }

    // Instant colour for a garment photo when it was already measured.
    function knownPhotoHex(image) {
        var colorHex = window.BrandedColorHex;
        if (!image || !colorHex || typeof colorHex.getImageHexSync !== 'function') return '';
        var hex = parseHex(colorHex.getImageHexSync(image));
        return hex && colorHex.isUsableHex(hex) ? hex : '';
    }

    function mark(img) {
        var box = img && img.parentElement;
        if (!box) return;
        checkTone(img);
        refineFromPhoto(box, img);
    }

    window.BrandedLogoOnGarment = {
        mark: mark,
        setBackground: setBackground,
        knownPhotoHex: knownPhotoHex,
        parseHex: parseHex
    };
})(window);
