/* Delivery-card flip: scroll once under the sticky header, THEN three rotateX hinges.
   No concurrent scroll during the roll (that caused the open/close tremble). */
(function () {
  'use strict';
  if (window.__brandedBundlesFlipLoaded) return;
  window.__brandedBundlesFlipLoaded = true;

  var animating = false;
  var step1 = 500;
  var step2 = 500;
  var step3 = 500;
  /* Same length as the old roll: open 325+250+500, close 250+325+500. */
  var mobileOpenMs = Math.round(step1 * 0.65 + step2 * 0.5 + step3);
  var mobileCloseMs = Math.round(step3 / 2 + step2 * 0.65 + step1);
  /* The PC card reaches the shared popup frame before its three hinges unfold. */
  var pcTravelMs = 450;
  var pcArrivalMs = 550;
  var pcExpandMs = 500;
  document.documentElement.style.setProperty('--pc-open-ms', mobileOpenMs + 'ms');
  document.documentElement.style.setProperty('--pc-close-ms', mobileCloseMs + 'ms');
  var reqStep1 = 600;
  var reqStep2 = 800;
  var reqClosingStep1 = 500;
  var reqClosingStep2 = 500;
  var preScrollMs = 280;
  var activeCard = null;
  var pressedCard = null;
  var openScrollTopVal = null;
  var openScrollEl = null;
  var scrollAnimToken = 0;

  function grid() {
    return document.getElementById('catalogue-grid') || document.getElementById('bundle-grid');
  }

  function isMobile() {
    try {
      return window.matchMedia('(max-width: 699px)').matches || /force=mobile/i.test(window.location.search);
    } catch (e) {
      return /force=mobile/i.test(window.location.search || '');
    }
  }

  /* PC bundles page reuses this flip. The phone catalogue is in play at any width. */
  function isFlipContext() {
    if (document.querySelector('.bundle-page #bundle-grid')) return true;
    if (document.getElementById('catalogue-grid') && !document.querySelector('.bundle-page')) return true;
    return isMobile();
  }

  /* Desktop keeps the same roll, but the card lifts over the grid.
     Mobile still scrolls the list under its sticky header. */
  function isDesktopBundlePage() {
    if (!document.querySelector('.bundle-page #bundle-grid')) return false;
    if (/force=mobile/i.test(window.location.search || '')) return false;
    try {
      return window.matchMedia('(min-width: 700px)').matches;
    } catch (e) {
      return true;
    }
  }

  function isMobileCatalogueCard(card) {
    if (!card || card.classList.contains('is-pc-overlay') || isDesktopBundlePage()) return false;
    var catalogue = document.getElementById('catalogue-grid');
    return !!(catalogue && catalogue.contains(card) && !document.querySelector('.bundle-page'));
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function mobileSheetNode(card) {
    return card ? card.querySelector('.card__mobile-sheet') : null;
  }

  function desktopHeaderHeight() {
    var header = document.querySelector('.site-header');
    var promo = document.querySelector('.top-promo-bar');
    var bottom = 0;
    if (header) {
      var headerBox = header.getBoundingClientRect();
      if (headerBox.bottom > 0) bottom = headerBox.bottom;
    }
    if (promo) {
      var promoBox = promo.getBoundingClientRect();
      if (promoBox.top < bottom + 24 && promoBox.bottom > bottom) bottom = promoBox.bottom;
    }
    if (!bottom) {
      var wrap = document.querySelector('.header-with-promo');
      bottom = wrap ? wrap.getBoundingClientRect().height : 0;
    }
    return Math.ceil(bottom);
  }

  function desktopCenter(origin) {
    var headerH = desktopHeaderHeight();
    document.documentElement.style.setProperty('--pc-header-h', headerH + 'px');
    var margin = 16;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var grid = document.getElementById('bundle-grid');
    var gridRect = grid ? grid.getBoundingClientRect() : null;
    var maxW = Math.max(280, vw - margin * 2);
    var width = gridRect && gridRect.width > 0 ? Math.min(gridRect.width, maxW) : Math.min(1080, maxW);
    var left = gridRect && gridRect.width > 0 ? gridRect.left : (vw - width) / 2;
    if (left < margin) left = margin;
    if (left + width > vw - margin) left = Math.max(margin, vw - margin - width);

    /* Open stack: the face, the same face again underneath, then the 70px and 85px bands. */
    var flap = 155;
    var row = (origin && origin.height ? origin.height : 132) + 15;
    var topMin = headerH + 12;
    var availableH = Math.max(0, vh - topMin - margin);
    /* Tall enough for a real product shot in the top band, still inside the window. */
    var visual = Math.min(Math.max(Math.round(row * 3), 620), availableH);
    var cardH = Math.floor((visual - flap) / 2);
    if (cardH < 1 || cardH * 2 + flap > availableH) {
      cardH = Math.max(1, Math.floor((availableH - flap) / 2));
    }
    visual = Math.min(availableH, cardH * 2 + flap);

    var top = topMin;
    if (gridRect && gridRect.top > topMin && gridRect.top + visual <= vh - margin) top = gridRect.top;
    if (top + visual > vh - margin) top = Math.max(margin, vh - margin - visual);
    return { left: left, top: top, width: width, height: cardH };
  }

  /* Use the PC popup's frame throughout the animation, not just once it has opened. */
  function desktopSheetFrame(origin, height, expanded) {
    var frameStyle = window.getComputedStyle(document.documentElement);
    var inset = parseFloat(frameStyle.getPropertyValue('--bundle-pc-inset'));
    var maxHeight = parseFloat(frameStyle.getPropertyValue('--bundle-pc-max-height'));
    if (inset > 0 && maxHeight > 0) {
      var frameHeight = Math.max(1, Math.min(expanded ? maxHeight : (height || maxHeight), window.innerHeight - inset * 2));
      return {
        left: inset,
        top: Math.max(inset, (window.innerHeight - frameHeight) / 2),
        width: Math.max(1, window.innerWidth - inset * 2),
        height: frameHeight
      };
    }
    var headerH = desktopHeaderHeight();
    document.documentElement.style.setProperty('--pc-header-h', headerH + 'px');
    var margin = 16;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var grid = document.getElementById('bundle-grid');
    var gridRect = grid ? grid.getBoundingClientRect() : null;
    var maxW = Math.max(280, vw - margin * 2);
    var width = gridRect && gridRect.width > 0 ? Math.min(gridRect.width, maxW) : Math.min(1080, maxW);
    var left = gridRect && gridRect.width > 0 ? gridRect.left : (vw - width) / 2;
    if (left < margin) left = margin;
    if (left + width > vw - margin) left = Math.max(margin, vw - margin - width);
    left = Math.round(left);
    width = Math.round(width);
    var topMin = headerH + 12;
    var openH = height || (origin && origin.height) || 168;
    var available = Math.max(220, vh - topMin - margin);
    if (openH > available) openH = available;
    var top = Math.max(topMin, Math.round((vh - openH) / 2));
    if (top + openH > vh - margin) top = Math.max(margin, vh - margin - openH);
    return { left: left, top: top, width: width, height: Math.round(openH) };
  }

  function desktopFlipFrame(origin, expanded) {
    var frame = desktopSheetFrame(origin, 680, true);
    if (!expanded) frame.height = Math.max(1, (frame.height - 155) / 2);
    return frame;
  }

  function desktopOpeningFrame(origin, phase) {
    var frame = desktopFlipFrame(origin, false);
    if (phase === 'travel') {
      frame.width = origin.width;
      frame.height = origin.height;
    }
    frame.left = (window.innerWidth - frame.width) / 2;
    frame.top = (window.innerHeight - frame.height) / 2;
    return frame;
  }

  function expandDesktopCard(card) {
    if (activeCard !== card || card._pcPhase !== 'travel') return;
    card._pcPhase = 'expand';
    card.classList.remove('is-pc-arriving');
    card.classList.add('is-pc-expanding');
    void card.offsetHeight;
    placeDesktopCard(card, desktopOpeningFrame(card._pcOrigin, 'expand'), false);
    card._pcTimer = window.setTimeout(function () {
      card._pcTimer = 0;
      openDesktopFlip(card);
    }, pcExpandMs + 30);
  }

  function openDesktopFlip(card) {
    if (activeCard !== card || (card._pcPhase !== 'travel' && card._pcPhase !== 'expand')) return;
    var frame = desktopFlipFrame(card._pcOrigin, true);
    var startTop = prefersReducedMotion() ? frame.top : card.getBoundingClientRect().top;
    card.classList.remove('is-pc-arriving', 'is-pc-expanding');
    card.classList.add('is-pc-unrolling');
    card.style.setProperty('--bf-panel-h', Math.max(1, (frame.height - 155) / 2) + 'px');
    placeDesktopCard(card, { left: frame.left, top: startTop, width: frame.width, height: frame.height }, false);
    void card.offsetHeight;
    card.style.top = frame.top + 'px';
    card._pcPhase = 'flip';
    startFlipSequence(card);
  }

  function placeDesktopCard(card, box, animate) {
    if (animate) card.classList.add('is-pc-slide');
    else card.classList.remove('is-pc-slide');
    card.style.left = box.left + 'px';
    card.style.top = box.top + 'px';
    card.style.width = box.width + 'px';
    card.style.transform = 'none';
    if (box.height) {
      card.style.height = box.height + 'px';
      card.style.setProperty('--bf-card-h', box.height + 'px');
    }
  }

  function clearDesktopMotion(card) {
    if (!card) return;
    if (card._pcTimer) {
      window.clearTimeout(card._pcTimer);
      card._pcTimer = 0;
    }
    card.classList.remove('is-pc-slide', 'is-pc-grow', 'is-pc-shrink', 'is-pc-arriving', 'is-pc-expanding', 'is-pc-unrolling');
    card.style.transition = '';
    card.style.left = '';
    card.style.top = '';
    card.style.width = '';
    card.style.height = '';
    card.style.removeProperty('--bf-card-h');
    card.style.removeProperty('--bf-panel-h');
    card.style.transform = '';
    card._pcOrigin = null;
    card._pcOpenHeight = 0;
    card._pcPhase = '';
  }

  function pinDesktopOverlay(card) {
    document.body.classList.add('pc-bundle-open');
    void card.offsetWidth;
    var rect = card.getBoundingClientRect();
    card._pcOrigin = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    card._pcPhase = 'travel';
    if (!card._pcSlot) {
      var slot = document.createElement('div');
      slot.className = 'card-slot';
      slot.setAttribute('aria-hidden', 'true');
      slot.style.height = rect.height + 'px';
      card.parentNode.insertBefore(slot, card);
      card._pcSlot = slot;
    }
    card.classList.add('is-pc-overlay');
    placeDesktopCard(card, card._pcOrigin, false);
    var backdrop = document.getElementById('pc-bundle-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'pc-bundle-backdrop';
      backdrop.setAttribute('aria-hidden', 'true');
      document.body.appendChild(backdrop);
    }
    backdrop.hidden = false;
    if (prefersReducedMotion()) {
      placeDesktopCard(card, desktopFlipFrame(card._pcOrigin, false), false);
      openDesktopFlip(card);
      return;
    }
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (card._pcPhase !== 'travel') return;
        card.classList.add('is-pc-arriving');
        void card.offsetHeight;
        placeDesktopCard(card, desktopOpeningFrame(card._pcOrigin, 'travel'), false);
        if (card._pcTimer) window.clearTimeout(card._pcTimer);
        card._pcTimer = window.setTimeout(function () {
          card._pcTimer = 0;
          if (activeCard !== card || card._pcPhase !== 'travel') return;
          expandDesktopCard(card);
        }, pcArrivalMs + 30);
      });
    });
  }

  function slideDesktopHome(card, done) {
    card._pcPhase = 'return';
    card.classList.remove('is-pc-grow', 'is-pc-shrink', 'is-pc-unrolling');
    var target = card._pcOrigin;
    if (card._pcSlot) {
      var slotRect = card._pcSlot.getBoundingClientRect();
      target = { left: slotRect.left, top: slotRect.top, width: slotRect.width, height: card._pcOrigin && card._pcOrigin.height ? card._pcOrigin.height : slotRect.height };
    }
    if (!target) {
      releaseDesktopOverlay(card);
      if (done) done();
      return;
    }
    if (!card.classList.contains('is-pc-slide')) {
      card.style.transition = '';
      card.classList.add('is-pc-slide');
      void card.offsetHeight;
    }
    placeDesktopCard(card, target, true);
    card._pcTimer = window.setTimeout(function () {
      card._pcTimer = 0;
      clearDesktopMotion(card);
      releaseDesktopOverlay(card);
      if (done) done();
    }, pcTravelMs + 40);
  }

  /* Fold the same hinges in reverse before returning the PC card to its slot. */
  function closeDesktopFlip(card) {
    if (!card || card._pcPhase === 'closing' || card._pcPhase === 'return') return;
    if (card._pcTimer) {
      window.clearTimeout(card._pcTimer);
      card._pcTimer = 0;
    }
    if (card._pcPhase !== 'travel' && card._pcPhase !== 'expand') {
      closeFlip(card);
      return;
    }
    var box = card.getBoundingClientRect();
    card.classList.remove('is-pc-arriving', 'is-pc-expanding');
    placeDesktopCard(card, box, false);
    animating = true;
    card.setAttribute('aria-expanded', 'false');
    slideDesktopHome(card, function () {
      if (activeCard === card) activeCard = null;
      var g = grid();
      if (g && !g.querySelector('.card.active, .card.flip-step1, .card.is-pc-overlay')) g.classList.remove('is-opening');
      animating = false;
    });
  }

  function releaseDesktopOverlay(card) {
    if (!card) return;
    card.classList.remove('is-pc-overlay', 'is-pc-sheet', 'active');
    card.setAttribute('aria-expanded', 'false');
    if (card._pcSlot && card._pcSlot.parentNode) card._pcSlot.parentNode.removeChild(card._pcSlot);
    card._pcSlot = null;
    if (!document.querySelector('.card.is-pc-overlay')) {
      document.body.classList.remove('pc-bundle-open');
      var backdrop = document.getElementById('pc-bundle-backdrop');
      if (backdrop) backdrop.hidden = true;
    }
  }

  function isWindowScroller(el) {
    return !el || el === document.documentElement || el === document.body || el === document.scrollingElement;
  }

  function getScrollParent(el) {
    var node = el && el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      var style = window.getComputedStyle(node);
      var oy = style.overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 1) {
        return node;
      }
      node = node.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function getScrollTop(scrollEl) {
    if (isWindowScroller(scrollEl)) {
      return window.pageYOffset || document.documentElement.scrollTop || 0;
    }
    return scrollEl.scrollTop;
  }

  function setScrollTop(scrollEl, value) {
    if (isWindowScroller(scrollEl)) {
      window.scrollTo(0, value);
      return;
    }
    scrollEl.scrollTop = value;
  }

  function getHeaderBottom() {
    var selectors = [
      '.header-with-promo',
      '.mobile-header--v2',
      '.mobile-header',
      '.mh-search',
      '.mh-search-control'
    ];
    var bottom = 0;
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (!el) continue;
      bottom = Math.max(bottom, el.getBoundingClientRect().bottom);
    }
    return bottom;
  }

  function getChromeInsets() {
    var nav = document.querySelector('.bottom-nav');
    var topPad = 16;
    var bottomPad = 12;
    var top = Math.ceil(getHeaderBottom()) + topPad;
    var bottom = bottomPad;
    if (nav) {
      bottom = Math.ceil(window.innerHeight - nav.getBoundingClientRect().top) + bottomPad;
    }
    return { top: Math.max(topPad, top), bottom: Math.max(bottomPad, bottom) };
  }

  function maxScrollTop(scrollEl) {
    if (isWindowScroller(scrollEl)) {
      var doc = document.scrollingElement || document.documentElement;
      return Math.max(0, doc.scrollHeight - window.innerHeight);
    }
    return Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
  }

  function visibleFrame(scrollEl) {
    var insets = getChromeInsets();
    if (isWindowScroller(scrollEl)) {
      return { top: insets.top, bottom: window.innerHeight - insets.bottom };
    }
    var box = scrollEl.getBoundingClientRect();
    return {
      top: Math.max(box.top + 8, insets.top),
      bottom: Math.min(box.bottom - 8, window.innerHeight - insets.bottom)
    };
  }

  /* Where the open card should sit: centred between the header and the bottom nav.
     A panel taller than that gap is pinned under the header so it can be read from the top. */
  function computeOpenScrollTop(card, scrollEl, openH) {
    var frame = visibleFrame(scrollEl);
    var available = Math.max(0, frame.bottom - frame.top);
    var desiredTop = openH >= available - 8 ? frame.top : frame.top + (available - openH) / 2;
    var next = getScrollTop(scrollEl) + (card.getBoundingClientRect().top - desiredTop);
    return Math.max(0, Math.min(maxScrollTop(scrollEl), next));
  }

  function measureSheetHeight(card, closedH) {
    var sheet = mobileSheetNode(card);
    if (!sheet) return closedH;
    var previous = sheet.style.cssText;
    sheet.style.display = 'block';
    sheet.style.position = 'absolute';
    sheet.style.visibility = 'hidden';
    sheet.style.pointerEvents = 'none';
    sheet.style.width = '100%';
    var h = Math.round(sheet.scrollHeight);
    sheet.style.cssText = previous;
    return h < closedH ? closedH : h;
  }

  /* Place card top just under the sticky header (never under logo/search). */
  function computeScrollTopVal(card, scrollEl) {
    var insets = getChromeInsets();
    var cardRect = card.getBoundingClientRect();
    if (isWindowScroller(scrollEl)) {
      return Math.max(0, getScrollTop(scrollEl) + cardRect.top - insets.top);
    }
    var scrollerRect = scrollEl.getBoundingClientRect();
    var padTop = Math.max(8, insets.top - scrollerRect.top);
    return Math.max(0, getScrollTop(scrollEl) + cardRect.top - scrollerRect.top - padTop);
  }

  function animateScrollTop(scrollEl, to, duration, onDone) {
    var token = ++scrollAnimToken;
    var from = getScrollTop(scrollEl);
    var target = Math.max(0, to);
    var settled = false;
    var doneFired = false;
    function finish() {
      if (token !== scrollAnimToken || doneFired) return;
      doneFired = true;
      settled = true;
      setScrollTop(scrollEl, target);
      if (typeof onDone === 'function') onDone();
    }
    if (Math.abs(from - target) < 1 || duration <= 0) {
      finish();
      return;
    }
    var start = performance.now();
    function apply(now) {
      if (token !== scrollAnimToken || settled) return;
      var t = Math.min(1, (now - start) / duration);
      var eased = 0.5 - Math.cos(t * Math.PI) / 2;
      setScrollTop(scrollEl, from + (target - from) * eased);
      if (t >= 1) finish();
    }
    function rafTick(now) {
      apply(now);
      if (!settled && token === scrollAnimToken) window.requestAnimationFrame(rafTick);
    }
    window.requestAnimationFrame(rafTick);
    var iv = window.setInterval(function () {
      if (token !== scrollAnimToken) {
        window.clearInterval(iv);
        return;
      }
      apply(performance.now());
      if (settled) window.clearInterval(iv);
    }, 32);
    window.setTimeout(function () {
      window.clearInterval(iv);
      finish();
    }, duration + 40);
  }

  function clearPress(card) {
    if (card) {
      card.classList.remove('is-pressing');
      if (pressedCard === card) pressedCard = null;
      return;
    }
    if (pressedCard) {
      pressedCard.classList.remove('is-pressing');
      pressedCard = null;
    }
    document.querySelectorAll('.catalogue .card.is-pressing').forEach(function (el) {
      el.classList.remove('is-pressing');
    });
  }

  function resetCardClasses(card) {
    clearFlipTimer(card);
    card.classList.remove(
      'req-closing2',
      'req-closing1',
      'req-active2',
      'req-active1',
      'map-active',
      'flip-step3',
      'flip-step2',
      'flip-step1',
      'active',
      'is-mobile-open',
      'is-mobile-anim',
      'is-mobile-closing',
      'is-mobile-reveal',
      'is-pressing',
      'no-transition',
      'hidden-hack'
    );
    card.setAttribute('aria-expanded', 'false');
  }

  function clearFlipTimer(card) {
    if (!card._flipTimer) return;
    window.clearTimeout(card._flipTimer);
    card._flipTimer = 0;
  }

  function startFlipSequence(card) {
    clearFlipTimer(card);
    card.classList.add('flip-step1', 'active');
    card.setAttribute('aria-expanded', 'true');

    function finish() {
      card._flipTimer = 0;
      if (card.classList.contains('is-pc-overlay')) {
        card._pcPhase = 'open';
        card.classList.remove('is-pc-unrolling');
      }
      animating = false;
    }

    if (prefersReducedMotion()) {
      card.classList.add('flip-step2', 'flip-step3');
      finish();
      return;
    }

    card._flipTimer = window.setTimeout(function () {
      card.classList.add('flip-step2');

      card._flipTimer = window.setTimeout(function () {
        card.classList.add('flip-step3');

        card._flipTimer = window.setTimeout(finish, step3);
      }, step2 * 0.5);
    }, step1 * 0.65);
  }

  /* Scroll once under the header before unfolding the three nested hinges. */
  function openCard(card) {
    if (!isFlipContext() || animating || !card || card.classList.contains('active')) return;
    if (card.classList.contains('is-pc-overlay') || card.classList.contains('is-pc-sheet')) return;
    if (activeCard && activeCard !== card) closeCard(activeCard, true);
    clearPress(card);
    animating = true;
    activeCard = card;
    var g = grid();
    if (g) g.classList.add('is-opening');

    if (isDesktopBundlePage()) {
      pinDesktopOverlay(card);
      return;
    }

    openScrollEl = getScrollParent(card);
    card.style.overflowAnchor = 'none';
    if (g) g.style.overflowAnchor = 'none';
    document.documentElement.style.overflowAnchor = 'none';

    /* Recompute after a forced layout so the pin uses the live card position. */
    void card.offsetTop;
    openScrollTopVal = computeScrollTopVal(card, openScrollEl);
    /* No concurrent scroll while the hinges unfold. */
    setScrollTop(openScrollEl, openScrollTopVal);
    void card.offsetTop;
    openScrollTopVal = computeScrollTopVal(card, openScrollEl);
    setScrollTop(openScrollEl, openScrollTopVal);
    startFlipSequence(card);
  }

  function finishMobileOpen(card) {
    if (!card.classList.contains('is-mobile-open') || card.classList.contains('is-mobile-closing')) return;
    var sheet = mobileSheetNode(card);
    var openH = sheet ? Math.round(sheet.scrollHeight) : 0;
    card.classList.add('no-transition');
    card.classList.remove('is-mobile-anim');
    card.style.transition = 'none';
    if (openH > 0) card.style.height = openH + 'px';
    card.style.overflow = 'hidden';
    if (sheet) {
      sheet.style.opacity = '';
      sheet.style.transform = '';
      sheet.style.transition = '';
    }
    void card.offsetHeight;
    card.classList.remove('no-transition');
    animating = false;
  }

  function settleMobileSheet(card) {
    if (card._mobileTimer) {
      window.clearTimeout(card._mobileTimer);
      card._mobileTimer = 0;
    }
    card.classList.add('no-transition');
    card.style.height = '';
    card.style.overflow = '';
    card.style.transition = '';
    var sheet = mobileSheetNode(card);
    if (sheet) {
      sheet.style.opacity = '';
      sheet.style.transform = '';
      sheet.style.transition = '';
    }
    card.classList.remove('is-mobile-reveal', 'is-mobile-closing', 'is-mobile-anim', 'is-mobile-open', 'active');
    void card.offsetHeight;
    resetCardClasses(card);
    card.style.overflowAnchor = '';
    document.documentElement.style.overflowAnchor = '';
    if (activeCard === card) activeCard = null;
    openScrollTopVal = null;
    openScrollEl = null;
    scrollAnimToken += 1;
    var g = grid();
    if (g) g.style.overflowAnchor = '';
    if (g && !g.querySelector('.card.active, .card.flip-step1, .card.is-mobile-open')) g.classList.remove('is-opening');
    animating = false;
  }

  /* Grow the approved mobile panel out of the closed card, in its grid slot. */
  function openMobileSheet(card) {
    if (card._mobileTimer) {
      window.clearTimeout(card._mobileTimer);
      card._mobileTimer = 0;
    }
    var closedH = Math.round(card.getBoundingClientRect().height);
    if (closedH < 40) closedH = 168;
    card._mobileClosedH = closedH;

    openScrollEl = getScrollParent(card);
    card.style.overflowAnchor = 'none';
    var g = grid();
    if (g) g.style.overflowAnchor = 'none';
    document.documentElement.style.overflowAnchor = 'none';
    void card.offsetTop;

    var openH = measureSheetHeight(card, closedH);
    var frame = visibleFrame(openScrollEl);
    var rect = card.getBoundingClientRect();
    var fullyVisible = rect.top >= frame.top - 4 && rect.top + openH <= frame.bottom + 4;
    openScrollTopVal = fullyVisible
      ? getScrollTop(openScrollEl)
      : computeOpenScrollTop(card, openScrollEl, openH);

    function grow() {
      if (activeCard !== card || card.classList.contains('is-mobile-closing')) return;
      card.style.overflow = 'hidden';
      card.style.transition = 'none';
      card.style.height = closedH + 'px';
      card.classList.add('is-mobile-open', 'active', 'is-mobile-anim');
      card.setAttribute('aria-expanded', 'true');
      var sheet = mobileSheetNode(card);
      var grown = sheet ? Math.round(sheet.scrollHeight) : openH;
      if (grown < closedH) grown = closedH;
      void card.offsetHeight;
      card.style.transition = 'height ' + mobileOpenMs + 'ms ease-in-out';
      card.style.height = grown + 'px';
      card._mobileTimer = window.setTimeout(function () {
        card._mobileTimer = 0;
        finishMobileOpen(card);
      }, mobileOpenMs + 40);
    }

    if (prefersReducedMotion()) {
      setScrollTop(openScrollEl, openScrollTopVal);
      card.classList.add('is-mobile-open', 'active');
      card.setAttribute('aria-expanded', 'true');
      animating = false;
      return;
    }

    /* Scroll first. Half a second later, once the card is sitting still, it opens. */
    var distance = Math.abs(getScrollTop(openScrollEl) - openScrollTopVal);
    if (distance < 12) {
      grow();
      return;
    }
    var scrollMs = Math.max(340, Math.min(620, Math.round(distance * 0.4)));
    animateScrollTop(openScrollEl, openScrollTopVal, scrollMs, function () {
      card._mobileTimer = window.setTimeout(function () {
        card._mobileTimer = 0;
        grow();
      }, 500);
    });
  }

  /* Shrink the open panel back into the same grid slot, then show the closed card. */
  function closeMobileSheet(card, instant) {
    if (card._mobileTimer) {
      window.clearTimeout(card._mobileTimer);
      card._mobileTimer = 0;
    }
    scrollAnimToken += 1;
    if (instant || prefersReducedMotion() || !card.classList.contains('is-mobile-open')) {
      settleMobileSheet(card);
      return;
    }
    if (card.classList.contains('is-mobile-closing')) return;

    animating = true;
    var sheet = mobileSheetNode(card);
    var openH = Math.round(card.getBoundingClientRect().height);
    var closedH = card._mobileClosedH || 168;
    if (openH < closedH) openH = closedH;

    card.classList.add('is-mobile-closing');
    card.classList.remove('is-mobile-anim', 'is-mobile-reveal');
    card.style.overflow = 'hidden';
    card.style.transition = 'none';
    if (sheet) sheet.style.transition = 'none';
    card.style.height = openH + 'px';
    void card.offsetHeight;
    card.style.transition = 'height ' + mobileCloseMs + 'ms ease-in-out';
    card.style.height = closedH + 'px';

    card._mobileTimer = window.setTimeout(function () {
      card._mobileTimer = 0;
      settleMobileSheet(card);
    }, mobileCloseMs + 40);
  }

  /* Close roll without mid-animation scroll fights; final snap keeps card under header. */
  function closeFlip(card) {
    clearFlipTimer(card);
    animating = true;
    clearPress(card);
    if (card.classList.contains('is-pc-overlay')) {
      card._pcPhase = 'closing';
      card.classList.remove('flip-step3', 'active');
      card.setAttribute('aria-expanded', 'false');
      card._pcTimer = window.setTimeout(function () {
        card.classList.remove('flip-step2');
        card._pcTimer = window.setTimeout(function () {
          placeDesktopCard(card, desktopFlipFrame(card._pcOrigin, false), false);
          card.style.removeProperty('--bf-panel-h');
          card.classList.remove('flip-step1');
          card._pcTimer = window.setTimeout(function () {
            slideDesktopHome(card, function () {
              if (activeCard === card) activeCard = null;
              var g = grid();
              if (g && !g.querySelector('.card.active, .card.flip-step1')) g.classList.remove('is-opening');
              animating = false;
            });
          }, step1);
        }, step2 * 0.65);
      }, step3 / 2);
      return;
    }
    var scrollEl = openScrollEl || getScrollParent(card);
    var scrollTopVal =
      openScrollTopVal != null ? openScrollTopVal : computeScrollTopVal(card, scrollEl);
    openScrollEl = scrollEl;
    openScrollTopVal = scrollTopVal;
    /* Freeze scroll position for the whole close — do not re-animate each step. */
    setScrollTop(scrollEl, scrollTopVal);
    scrollAnimToken += 1;

    card.classList.remove('flip-step3', 'active');
    card.setAttribute('aria-expanded', 'false');

    card._flipTimer = window.setTimeout(function () {
      card.classList.remove('flip-step2');

      card._flipTimer = window.setTimeout(function () {
        card.classList.remove('flip-step1');

        card._flipTimer = window.setTimeout(function () {
          card._flipTimer = 0;
          function finishClose() {
            card.style.overflowAnchor = '';
            document.documentElement.style.overflowAnchor = '';
            if (activeCard === card) activeCard = null;
            openScrollTopVal = null;
            openScrollEl = null;
            var g = grid();
            if (g) g.style.overflowAnchor = '';
            if (g && !g.querySelector('.card.active, .card.flip-step1')) g.classList.remove('is-opening');
            animating = false;
          }
          if (card.classList.contains('is-pc-overlay')) {
            slideDesktopHome(card, finishClose);
            return;
          }
          /* Closed card is the topmost fully visible row, just under the header. */
          openScrollTopVal = computeScrollTopVal(card, scrollEl);
          setScrollTop(scrollEl, openScrollTopVal);
          finishClose();
        }, step1);
      }, step2 * 0.65);
    }, step3 / 2);
  }

  function closeReq(card) {
    animating = true;
    clearPress(card);
    card.classList.add('req-closing1');

    window.setTimeout(function () {
      card.classList.add('req-closing2');

      window.setTimeout(function () {
        card.classList.add('no-transition', 'hidden-hack');
        void card.offsetTop;
        resetCardClasses(card);
        card.classList.remove('no-transition', 'hidden-hack');
        if (openScrollEl) {
          openScrollTopVal = computeScrollTopVal(card, openScrollEl);
          setScrollTop(openScrollEl, openScrollTopVal);
        }
        if (activeCard === card) activeCard = null;
        openScrollTopVal = null;
        openScrollEl = null;
        releaseDesktopOverlay(card);
        var g = grid();
        if (g && !g.querySelector('.card.active, .card.flip-step1')) g.classList.remove('is-opening');
        animating = false;
      }, reqClosingStep2);
    }, reqClosingStep1);
  }

  function closeCard(card, instant) {
    if (!card) return;
    if (prefersReducedMotion()) instant = true;
    var mobileSheetCard = isMobileCatalogueCard(card) && card.classList.contains('is-mobile-open') && !card.classList.contains('is-pc-overlay');
    var pcCard = card.classList.contains('is-pc-overlay') || card.classList.contains('is-pc-sheet');
    if (pcCard) card.removeAttribute('aria-busy');
    if (!instant && animating && !mobileSheetCard && !pcCard) return;
    if (mobileSheetCard && card.classList.contains('is-mobile-closing') && !instant) return;
    if (
      !card.classList.contains('active') &&
      !card.classList.contains('flip-step1') &&
      !card.classList.contains('req-active1') &&
      !card.classList.contains('is-pc-overlay') &&
      !card.classList.contains('is-mobile-open')
    ) {
      return;
    }

    if (mobileSheetCard) {
      closeMobileSheet(card, !!instant);
      return;
    }

    if (!instant && pcCard) {
      closeDesktopFlip(card);
      return;
    }

    if (instant) {
      scrollAnimToken += 1;
      card.style.height = '';
      card.style.overflow = '';
      card.style.transition = '';
      resetCardClasses(card);
      clearDesktopMotion(card);
      releaseDesktopOverlay(card);
      if (activeCard === card) activeCard = null;
      openScrollTopVal = null;
      openScrollEl = null;
      var gInstant = grid();
      if (gInstant && !gInstant.querySelector('.card.active')) gInstant.classList.remove('is-opening');
      animating = false;
      return;
    }

    if (card.classList.contains('req-active1')) {
      closeReq(card);
      return;
    }
    closeFlip(card);
  }

  function openRequest(card) {
    if (!isFlipContext() || animating || !card) return;
    if (!card.classList.contains('flip-step3') && !card.classList.contains('active')) return;
    if (card.classList.contains('req-active1')) return;

    animating = true;
    clearPress(card);
    card.classList.add('req-active1', 'map-active');

    window.setTimeout(function () {
      card.classList.add('req-active2');
      window.setTimeout(function () {
        animating = false;
      }, reqStep2);
    }, reqStep1);
  }

  function openBuilderFromCard(card, sourceBtn) {
    var btn = sourceBtn && sourceBtn.getAttribute && sourceBtn.getAttribute('data-id')
      ? sourceBtn
      : card.querySelector('.card__request-btn[data-id]');
    var id = btn && btn.getAttribute('data-id');
    if (!id) return;
    if (typeof window.BrandedOpenBundle === 'function') {
      window.BrandedOpenBundle(id, btn);
      return;
    }
    document.dispatchEvent(
      new CustomEvent('branded:build-bundle', { detail: { id: id, source: btn } })
    );
    if (btn) {
      btn.setAttribute('data-action', 'open');
      btn.click();
      btn.removeAttribute('data-action');
    }
  }

  function pressCardFromEvent(event) {
    var target = event.target;
    if (!target || !target.closest || !isFlipContext()) return null;
    if (target.closest('.card__request-btn, .card__header__close-btn')) return null;
    var card = target.closest('.card');
    if (!card || card.classList.contains('active')) return null;
    if (!target.closest('.card__face, .card__part-2 > .m--back')) return null;
    var g = grid();
    if (!g || !g.contains(card)) return null;
    return card;
  }

  function onClick(event) {
    var target = event.target;
    if (!target || !target.closest || !isFlipContext()) return;

    var requestBtn = target.closest('.card__request-btn');
    if (requestBtn) {
      var reqCard = requestBtn.closest('.card');
      if (!reqCard || !grid() || !grid().contains(reqCard)) return;
      event.preventDefault();
      event.stopPropagation();
      if (requestBtn.disabled) return;
      if (animating && !isMobileCatalogueCard(reqCard) && !reqCard.classList.contains('is-pc-overlay') && !reqCard.classList.contains('is-pc-sheet')) return;
      // Build Your Bundle opens the builder. It is not a close tap.
      openBuilderFromCard(reqCard, requestBtn);
      if (!reqCard.classList.contains('is-pc-overlay') && !reqCard.classList.contains('is-pc-sheet')) {
        closeCard(reqCard, true);
      }
      return;
    }

    var card = target.closest('.card');
    if (card && isMobileCatalogueCard(card) && card.classList.contains('is-mobile-open')) {
      event.preventDefault();
      event.stopPropagation();
      closeCard(card);
      return;
    }

    var closeBtn = target.closest('.card__header__close-btn');
    if (closeBtn) {
      event.preventDefault();
      event.stopPropagation();
      closeCard(closeBtn.closest('.card'));
      return;
    }

    if (!card || !grid() || !grid().contains(card)) return;
    if (card.classList.contains('is-pc-overlay') || card.classList.contains('is-pc-sheet')) return;
    event.preventDefault();
    event.stopPropagation();
    if (
      card.classList.contains('active') ||
      card.classList.contains('flip-step1') ||
      card.classList.contains('req-active1') ||
      card.classList.contains('is-pc-overlay') ||
      card.classList.contains('is-pc-sheet')
    ) {
      closeCard(card);
      return;
    }
    openCard(card);
  }

  function onKey(event) {
    var closeBtn = event.target.closest && event.target.closest('.card__header__close-btn');
    if (isDesktopBundlePage() && closeBtn && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      closeCard(closeBtn.closest('.card'));
      return;
    }
    if (event.key === 'Escape' && activeCard && !isDesktopBundlePage()) closeCard(activeCard);
  }

  function onPressStart(event) {
    if (event.type === 'mousedown' && event.button !== 0) return;
    var card = pressCardFromEvent(event);
    if (!card) return;
    clearPress();
    pressedCard = card;
    card.classList.add('is-pressing');
  }

  function onPressEnd() {
    clearPress();
  }

  window.addEventListener('resize', function () {
    if (!activeCard || !activeCard.classList.contains('is-pc-overlay')) return;
    if (activeCard._pcPhase === 'return' || activeCard._pcPhase === 'closing') return;
    if (activeCard._pcPhase === 'travel' || activeCard._pcPhase === 'expand') {
      placeDesktopCard(activeCard, desktopOpeningFrame(activeCard._pcOrigin, activeCard._pcPhase), false);
      return;
    }
    var frame = desktopFlipFrame(activeCard._pcOrigin, true);
    activeCard.style.setProperty('--bf-panel-h', Math.max(1, (frame.height - 155) / 2) + 'px');
    placeDesktopCard(activeCard, frame, false);
  });

  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onPressStart, true);
  document.addEventListener('pointerup', onPressEnd, true);
  document.addEventListener('pointercancel', onPressEnd, true);
  document.addEventListener('touchstart', onPressStart, { capture: true, passive: true });
  document.addEventListener('touchend', onPressEnd, true);
  document.addEventListener('touchcancel', onPressEnd, true);

  window.BundlesFlip = {
    refresh: function () {
      if (activeCard) closeCard(activeCard, true);
      document.querySelectorAll('.card.is-pc-overlay').forEach(releaseDesktopOverlay);
      clearPress();
      activeCard = null;
      animating = false;
      openScrollTopVal = null;
      openScrollEl = null;
      scrollAnimToken += 1;
      var g = grid();
      if (g) g.classList.remove('is-opening');
    },
    close: function (instant) {
      if (activeCard) closeCard(activeCard, instant !== false);
    },
    open: function (card) {
      openCard(card);
    },
    getScrollParent: getScrollParent,
    computeScrollTopVal: computeScrollTopVal,
    getChromeInsets: getChromeInsets
  };
})();
