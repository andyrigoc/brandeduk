import {loadBundles} from '../../../../bundle-configurator/bundle-api.js?v=20261125-same-catalogue';
import {accentTheme} from '../../../../bundle-configurator/flip-card.js?v=20261202-brand-logos';

export function applyBundleAccents(container, deals = [], enabled = true) {
    container.classList.toggle('has-bundle-accents', enabled);
    if (!enabled) return false;
    const themes = new Map();
    [...deals].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0)).forEach((deal, index) => {
        const theme = accentTheme(deal, index);
        for (const id of [deal.id, deal.slug]) {
            if (id != null) themes.set(String(id), theme);
        }
    });
    let unresolved = false;
    for (const row of container.querySelectorAll('.bundle-line')) {
        const accent = row.dataset.bundleAccent || '';
        const colour = container.ownerDocument.createElement('span').style;
        colour.borderColor = accent;
        if (colour.borderColor) {
            row.style.setProperty('--bundle-accent', accent);
        } else if (themes.has(row.dataset.bundleId)) {
            row.dataset.bundleTheme = themes.get(row.dataset.bundleId);
        } else if (row.dataset.bundleId) {
            unresolved = true;
        }
    }
    return unresolved;
}

const container = globalThis.document?.getElementById('basketItemsList');
if (container) {
    let catalogue;
    let request;
    const showAccents = () => window.matchMedia('(max-width: 699px)').matches || window.canPreviewBundleLogo();
    const refresh = async () => {
        if (!applyBundleAccents(container, catalogue, showAccents()) || request) return;
        request = loadBundles();
        try {
            catalogue = await request;
            applyBundleAccents(container, catalogue, showAccents());
        } catch (error) {
            console.error('Could not load bundle card colours for the basket.', error);
        }
    };
    new MutationObserver(refresh).observe(container, {childList: true});
    window.addEventListener('resize', refresh);
    void refresh();
}
