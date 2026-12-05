/**
 * BrandedBundleQuote — turns a basket bundle line into quote/order data.
 *
 * A bundle (lineType 'bundle') has one fixed price for the whole deal, logo
 * included. Quote requests and checkout must send it exactly as the basket
 * shows it: the bundle price once, the logo at £0, and the chosen garments
 * (colours, sizes) listed so the team knows what to make.
 *
 *   BrandedBundleQuote.isBundle(item)          → boolean
 *   BrandedBundleQuote.toQuoteLine(item, opts) → { basketItem, customizations, amount, pieceCount }
 *     opts.mediaRef(value) → string   cleans logo/image refs for the payload
 */
(function (window) {
  'use strict';

  function isBundle(item) {
    return !!(item && item.lineType === 'bundle');
  }

  // Same rule as the basket display: bundlePrice (or price) counted once.
  function bundleAmount(item) {
    var raw = item.bundlePrice != null ? item.bundlePrice : item.price;
    var amount = Number(raw);
    return raw == null || raw === '' || !isFinite(amount) ? 0 : amount;
  }

  function contents(item) {
    var lines = Array.isArray(item.chosenLines) ? item.chosenLines : [];
    return lines.filter(Boolean).map(function (line) {
      return {
        label: String(line.label || line.name || 'Item'),
        quantity: Number(line.quantity) || 0,
        detail: String(line.detail || '')
      };
    });
  }

  function pieceCount(item, list) {
    var count = Number(item.itemCount);
    if (isFinite(count) && count > 0) return count;
    return list.reduce(function (sum, line) { return sum + line.quantity; }, 0);
  }

  function toQuoteLine(item, opts) {
    var mediaRef = (opts && opts.mediaRef) || function (value) { return value || ''; };
    var list = contents(item);
    var amount = bundleAmount(item);
    var quantity = Math.max(1, Number(item.qty) || 1);
    var number = item.bundleNumber != null && item.bundleNumber !== '' ? 'Bundle #' + item.bundleNumber : 'Bundle';
    var summary = list.map(function (line) {
      return line.quantity + ' × ' + line.label + (line.detail ? ' (' + line.detail + ')' : '');
    }).join('; ');
    // Screen print (premium print): one colour, £40 setup already in bundlePrice.
    var screenFee = Number(item.screenSetupFee) || 0;
    if (screenFee > 0) summary = 'Screen print, 1 colour (£' + screenFee.toFixed(2) + ' setup included); ' + summary;

    var basketItem = {
      lineType: 'bundle',
      name: item.name || 'Bundle',
      code: number,
      color: summary,
      size: '',
      quantity: quantity,
      unitPrice: Math.round((amount / quantity) * 100) / 100,
      itemTotal: amount,
      image: mediaRef(item.image || (Array.isArray(item.thumbs) && item.thumbs[0]) || ''),
      bundleId: item.bundleId != null ? item.bundleId : '',
      bundleSlug: item.bundleSlug || '',
      bundleNumber: item.bundleNumber != null ? item.bundleNumber : '',
      bundleContents: list,
      texts: []
    };

    var customizations = (Array.isArray(item.logos) ? item.logos : []).filter(Boolean).map(function (logo) {
      return {
        productCode: number,
        productName: basketItem.name,
        position: logo.positionLabel || logo.position || 'Bundle logo',
        method: String(logo.method || '').toLowerCase() === 'embroidery' ? 'Embroidery' : 'Print',
        hasLogo: !!(logo.logo || logo.ref || logo.logoId),
        logo: mediaRef(logo.logo || logo.ref || ''),
        included: true,
        unitPrice: 0,
        lineTotal: 0,
        decorationMethod: logo.method || '',
        setupFee: Number(logo.setupFee) || 0,
        quantity: quantity
      };
    });

    return { basketItem: basketItem, customizations: customizations, amount: amount, pieceCount: pieceCount(item, list) };
  }

  window.BrandedBundleQuote = { isBundle: isBundle, toQuoteLine: toQuoteLine };
})(window);
