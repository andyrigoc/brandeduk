/* Only injected by the local dev server from a chat-originated product link. */
(function () {
    'use strict';
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
    var doc = window.document;

    function addReturnLink() {
        if (!doc.body || doc.querySelector('.buk-chat-return-preview')) return;

        var link = doc.createElement('a');
        link.className = 'buk-chat-return-preview';
        link.href = 'http://127.0.0.1:18765/';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', 'Torna alla chat AI');
        link.innerHTML = '<span aria-hidden="true">←</span><span>Torna alla chat</span>';

        var style = doc.createElement('style');
        style.textContent = [
            '.buk-chat-return-preview{position:fixed;right:max(14px,env(safe-area-inset-right,0px));',
            'bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147481900;display:flex;',
            'align-items:center;gap:8px;min-height:48px;padding:0 18px;border:1px solid #e85f00;',
            'border-radius:999px;background:#ff7800;color:#fff;font:700 15px/1.2 Arial,sans-serif;',
            'text-decoration:none;box-shadow:0 4px 14px rgba(20,27,36,.24);transition:bottom .15s ease;',
            '}.buk-chat-return-preview:hover{background:#e96500}',
            '.buk-chat-return-preview:focus-visible{outline:3px solid #152d3a;outline-offset:3px}'
        ].join('');
        doc.head.appendChild(style);
        doc.body.appendChild(link);

        function positionAboveConsent() {
            if (!doc.documentElement) return;
            var banner = doc.querySelector('.buk-cc-banner');
            if (!banner || getComputedStyle(banner).display === 'none' || banner.hidden) {
                link.style.bottom = '';
                return;
            }
            var gap = Math.max(12, window.innerHeight - banner.getBoundingClientRect().top + 10);
            link.style.bottom = 'calc(' + gap + 'px + env(safe-area-inset-bottom,0px))';
        }

        positionAboveConsent();
        window.addEventListener('resize', positionAboveConsent);
        new MutationObserver(positionAboveConsent).observe(doc.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'style', 'hidden']
        });
    }

    if (doc.readyState === 'loading') {
        doc.addEventListener('DOMContentLoaded', addReturnLink, { once: true });
    } else {
        addReturnLink();
    }
})();
