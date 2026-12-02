/* Delivery-card flip: scroll once under the sticky header, THEN four-phase rotateX.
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

  /* Phone catalogue at any width, including ?force=mobile on a wide window.
     The PC bundles page keeps the coloured-panel flip. */
  function useMobileSheet() {
    if (isDesktopBundlePage()) return false;
    if (document.getElementById('catalogue-grid') && !document.querySelector('.bundle-page')) return true;
    try {
      return window.matchMedia('(max-width: 699px)').matches;
    } catch (e) {
      return false;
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
    card.classList.remove('is-pc-slide');
    card.style.left = '';
    card.style.top = '';
    card.style.width = '';
    card.style.height = '';
    card.style.removeProperty('--bf-card-h');
    card.style.transform = '';
    card._pcOrigin = null;
    card._pcPhase = '';
  }

  function pinDesktopOverlay(card) {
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
    document.body.classList.add('pc-bundle-open');
    var backdrop = document.getElementById('pc-bundle-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('button');
      backdrop.id = 'pc-bundle-backdrop';
      backdrop.type = 'button';
      backdrop.setAttribute('aria-label', 'Close bundle card');
      backdrop.addEventListener('click', function () {
        if (activeCard) closeCard(activeCard);
      });
      document.body.appendChild(backdrop);
    }
    backdrop.hidden = false;
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (card._pcPhase !== 'travel') return;
        placeDesktopCard(card, desktopCenter(card._pcOrigin), true);
      });
    });
  }

  function slideDesktopHome(card, done) {
    card._pcPhase = 'return';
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
    placeDesktopCard(card, target, true);
    card._pcTimer = window.setTimeout(function () {
      card._pcTimer = 0;
      clearDesktopMotion(card);
      releaseDesktopOverlay(card);
      if (done) done();
    }, 460);
  }

  function releaseDesktopOverlay(card) {
    if (!card) return;
    card.classList.remove('is-pc-overlay');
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

  function startFlipSequence(card) {
    card.classList.add('flip-step1', 'active');
    card.setAttribute('aria-expanded', 'true');

    window.setTimeout(function () {
      card.classList.add('flip-step2');

      window.setTimeout(function () {
        card.classList.add('flip-step3');

        window.setTimeout(function () {
          animating = false;
        }, step3);
      }, step2 * 0.5);
    }, step1 * 0.65);
  }

  /* Scroll ONCE under the header, THEN the four-phase roll (no scroll during flip). */
  function openCard(card) {
    if (!isFlipContext() || animating || !card || card.classList.contains('active')) return;
    if (activeCard && activeCard !== card) closeCard(activeCard, true);
    clearPress(card);
    animating = true;
    activeCard = card;
    var g = grid();
    if (g) g.classList.add('is-opening');

    if (isDesktopBundlePage()) {
      pinDesktopOverlay(card);
      card._pcTimer = window.setTimeout(function () {
        card._pcTimer = 0;
        if (activeCard !== card || card._pcPhase !== 'travel') return;
        card._pcPhase = 'open';
        startFlipSequence(card);
      }, 460);
      return;
    }

    if (useMobileSheet()) {
      openMobileSheet(card);
      return;
    }

    openScrollEl = getScrollParent(card);
    card.style.overflowAnchor = 'none';
    if (g) g.style.overflowAnchor = 'none';
    document.documentElement.style.overflowAnchor = 'none';

    /* Recompute after a forced layout so the pin uses the live card position. */
    void card.offsetTop;
    openScrollTopVal = computeScrollTopVal(card, openScrollEl);
    /* Instant snap under the header, THEN the four-phase roll (no scroll during flip). */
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
    animating = true;
    clearPress(card);
    if (card.classList.contains('is-pc-overlay')) {
      card._pcPhase = 'closing';
      card.classList.remove('flip-step3', 'active');
      card.setAttribute('aria-expanded', 'false');
      window.setTimeout(function () {
        card.classList.remove('flip-step2');
        window.setTimeout(function () {
          card.classList.remove('flip-step1');
          window.setTimeout(function () {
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

    window.setTimeout(function () {
      card.classList.remove('flip-step2');

      window.setTimeout(function () {
        card.classList.remove('flip-step1');

        window.setTimeout(function () {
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
    var mobileSheetCard = isMobileCatalogueCard(card) && card.classList.contains('is-mobile-open') && !card.classList.contains('is-pc-overlay');
    if (!instant && animating && !mobileSheetCard) return;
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

    if (!instant && card.classList.contains('is-pc-overlay') && card._pcPhase === 'travel') {
      if (card._pcTimer) {
        window.clearTimeout(card._pcTimer);
        card._pcTimer = 0;
      }
      animating = true;
      slideDesktopHome(card, function () {
        if (activeCard === card) activeCard = null;
        var gTravel = grid();
        if (gTravel && !gTravel.querySelector('.card.active, .card.flip-step1')) gTravel.classList.remove('is-opening');
        animating = false;
      });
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
      if (animating && !isMobileCatalogueCard(reqCard)) return;
      // Build Your Bundle opens the builder. It is not a close tap.
      openBuilderFromCard(reqCard, requestBtn);
      closeCard(reqCard, true);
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
    event.preventDefault();
    event.stopPropagation();
    if (
      card.classList.contains('active') ||
      card.classList.contains('flip-step1') ||
      card.classList.contains('req-active1')
    ) {
      closeCard(card);
      return;
    }
    openCard(card);
  }

  function onKey(event) {
    if (event.key === 'Escape' && activeCard) closeCard(activeCard);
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
    placeDesktopCard(activeCard, desktopCenter(activeCard._pcOrigin), false);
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
    close: function () {
      if (activeCard) closeCard(activeCard, true);
    },
    open: function (card) {
      openCard(card);
    },
    getScrollParent: getScrollParent,
    computeScrollTopVal: computeScrollTopVal,
    getChromeInsets: getChromeInsets
  };
})();
