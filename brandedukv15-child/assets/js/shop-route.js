/**
 * Shop routing: mobile → /mobile/shop-mobile, desktop → /shop-pc.
 * Cutoff: width < 700 = mobile (phones); width >= 700 = PC (tablets + desktop).
 *
 * Product codes use one public address, /product/CODE. Middleware serves the
 * mobile product (customize-mobile) to phones and the PC product (shop-pc) otherwise.
 * A phone that still lands on the desktop shop with ?product=CODE is sent to the
 * mobile product page, not the All Products catalogue.
 */
(function (w) {
    'use strict';

    var BP = 700;

    function isMobileViewport() {
        try {
            if (w.matchMedia) {
                return w.matchMedia('(max-width: ' + (BP - 1) + 'px)').matches;
            }
        } catch (e) { /* ignore */ }
        return (w.innerWidth || 0) < BP;
    }

    function isPhoneUa() {
        var nav = w.navigator || {};
        var ua = String(nav.userAgent || '').toLowerCase();
        var uaDataMobile = false;
        try { uaDataMobile = !!(nav.userAgentData && nav.userAgentData.mobile); }
        catch (e) { uaDataMobile = false; }
        var isIPad = ua.indexOf('ipad') !== -1 || (ua.indexOf('macintosh') !== -1 && (nav.maxTouchPoints || 0) > 1);
        var isIPhone = ua.indexOf('iphone') !== -1 || ua.indexOf('ipod') !== -1;
        var isAndroid = ua.indexOf('android') !== -1;
        var isAndroidTablet = isAndroid && ua.indexOf('mobile') === -1;
        var isTabletUA = isIPad || isAndroidTablet || ua.indexOf('tablet') !== -1 || ua.indexOf('silk') !== -1;
        return !isTabletUA && (uaDataMobile || isIPhone || (isAndroid && ua.indexOf('mobile') !== -1));
    }

    function wantsMobileProduct() {
        return isPhoneUa() || isMobileViewport();
    }

    function cleanProductCode(value) {
        var code = String(value || '').trim();
        if (!code) return '';
        try { code = decodeURIComponent(code.replace(/\+/g, ' ')); }
        catch (e) { /* keep the raw value */ }
        return String(code || '').trim();
    }

    function productCodeFromLocation(loc) {
        var current = loc || w.location;
        var path = String(current && current.pathname || '');
        var match = path.match(/\/product\/([^/]+)\/?$/i);
        if (match) return cleanProductCode(match[1]);
        try {
            var params = new URLSearchParams(current && current.search || '');
            return cleanProductCode(params.get('product') || params.get('code'));
        } catch (e) {
            return '';
        }
    }

    function withHash(url) {
        var hash = (w.location && w.location.hash) || '';
        if (!hash || url.indexOf('#') !== -1) return url;
        return url + hash;
    }

    function publicProductUrl(code) {
        var clean = cleanProductCode(code);
        return clean ? '/product/' + encodeURIComponent(clean) : '/shop-pc';
    }

    function mobileProductUrl(code) {
        var clean = cleanProductCode(code);
        return clean ? '/mobile/customize-mobile?code=' + encodeURIComponent(clean) : '/mobile/shop-mobile';
    }

    function desktopProductUrl(code) {
        var clean = cleanProductCode(code);
        return clean ? '/shop-pc?product=' + encodeURIComponent(clean) : '/shop-pc';
    }

    function productUrl(code) {
        return wantsMobileProduct() ? mobileProductUrl(code) : publicProductUrl(code);
    }

    function normalizeQuery(query) {
        if (!query) return '';
        return query.charAt(0) === '?' ? query : '?' + query;
    }

    function shopPath(query) {
        var q = normalizeQuery(query);
        return isMobileViewport() ? '/mobile/shop-mobile' + q : '/shop-pc' + q;
    }

    function redirectStrayProduct() {
        if (!wantsMobileProduct()) return false;
        var path = String(w.location && w.location.pathname || '').toLowerCase();
        if (path.indexOf('customize-mobile') !== -1) return false;
        var code = productCodeFromLocation();
        if (!code) return false;
        w.location.replace(withHash(mobileProductUrl(code)));
        return true;
    }

    w.BrandedShopRoute = {
        breakpoint: BP,
        isMobile: isMobileViewport,
        isPhone: isPhoneUa,
        wantsMobileProduct: wantsMobileProduct,
        productCodeFromLocation: productCodeFromLocation,
        publicProductUrl: publicProductUrl,
        mobileProductUrl: mobileProductUrl,
        desktopProductUrl: desktopProductUrl,
        productUrl: productUrl,
        shopPath: shopPath,
        goShop: function (query) {
            w.location.replace(shopPath(query));
        },
        redirectStrayProduct: redirectStrayProduct,
        redirectDesktopShopIfMobile: function () {
            var code = productCodeFromLocation();
            if (code) {
                if (!wantsMobileProduct()) return false;
                w.location.replace(withHash(mobileProductUrl(code)));
                return true;
            }
            if (!isMobileViewport()) return false;
            var params;
            try { params = new URLSearchParams(w.location.search || ''); }
            catch (e) { params = new URLSearchParams(); }
            params.delete('product');
            params.delete('code');
            if (!params.toString()) params.set('category', 'all');
            w.location.replace('/mobile/shop-mobile?' + params.toString());
            return true;
        },
        redirectMobileShopIfDesktop: function () {
            if (isMobileViewport()) return false;
            var code = productCodeFromLocation();
            if (code && isPhoneUa()) {
                w.location.replace(withHash(mobileProductUrl(code)));
                return true;
            }
            w.location.replace('/shop-pc' + (w.location.search || ''));
            return true;
        }
    };
})(window);
