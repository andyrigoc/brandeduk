// Decoration methods a bundle may use (bundle rules):
//   - DTF print: every bundle.
//   - Embroidery: bundles with at least 16 beanies or at least 16 caps.
//     Fewer beanies use a special beanie that can be printed.
//   - Screen print: bundles with at least 100 screen-print compatible items (one colour)
//     (one logo, printed on all of them).
// Used by the logo step (app.js) and the Branding filter (filters.js).

export const DECORATION_METHODS = ['dtf', 'embroidery', 'screen'];
// To open a method for one bundle by hand, add its slug here, e.g.
//   'six-college-hoodies': ['dtf', 'embroidery'],
// A bundle may also carry the list itself as deal.decorations.
const BUNDLE_DECORATIONS = {};
const SCREEN_MIN_ITEMS = 100;
const EMBROIDERY_MIN_ITEMS = 16;
// Screen print compatibility per product type and name: the same table as
// the shop popup (test-order-popup/order.js, P4_CATEGORY_METHODS and
// P4_NAME_METHOD_OVERRIDES). Only 'yes' counts; 'poa' needs a fabric check.
const SCREEN_BY_TYPE = {
  tshirts: 'yes', 'vests-t-shirt': 'yes', polos: 'yes', sweatshirts: 'yes', hoodies: 'yes',
  shirts: 'poa', fleece: 'no', softshells: 'poa', jackets: 'poa', 'gilets-body-warmers': 'no',
  'safety-vests': 'poa', trousers: 'poa', shorts: 'yes', sweatpants: 'yes', aprons: 'yes',
  bags: 'yes', caps: 'poa', hats: 'no', beanies: 'no',
};
const TYPE_KEYS = {
  't-shirts': 'tshirts', 't-shirt': 'tshirts', tshirt: 'tshirts', 'gilets-and-body-warmers': 'gilets-body-warmers',
  'hi-vis': 'safety-vests', 'hi-viz': 'safety-vests', 'high-vis': 'safety-vests',
};
const SCREEN_BY_NAME = [
  [/rugby|long ?sleeve|tank ?top|\bjoggers?\b|tote|canvas|cotton (?:apron|bag|workwear)/i, 'yes'],
  [/performance|technical|polyester|breathable|active|training|sport|football/i, 'poa'],
  [/\bhi[\s\-_]?vi[sz]|\bhigh[\s\-_]?vi[sz]|\bhivis\b|\bhiviz\b/i, 'poa'],
  [/oxford|formal|dress shirt|blouse/i, 'poa'],
  [/softshell|windbreaker|wind ?shirt|bomber/i, 'poa'],
  [/waterproof|rain ?(?:jacket|coat|suit)|parka/i, 'poa'],
  [/overall|coverall|boiler ?suit|dungaree|work(?:wear)? trousers?/i, 'poa'],
  [/backpack|rucksack|gym ?bag|holdall|sports? bag|kit ?bag/i, 'poa'],
  [/\bknit|jumper|cardigan/i, 'no'],
  [/\bwool\b/i, 'no'],
  [/padded|puffer|quilted|insulated|down\b|body ?warmer/i, 'no'],
  [/micro ?fleece|sherpa|beanie|towel|bath ?robe|dressing gown/i, 'no'],
];
function productTypeKey(type) {
  const key = String(type || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return TYPE_KEYS[key] || key;
}
function screenStatus(component) {
  let status = SCREEN_BY_TYPE[productTypeKey(component.type)] || 'yes';
  SCREEN_BY_NAME.forEach(([pattern, rule]) => { if (pattern.test(component.name || '')) status = rule; });
  return status;
}
function beanieCount(components) {
  return components.reduce((sum, component) =>
    sum + (productTypeKey(component.type) === 'beanies' || /beanie/i.test(component.name || '') ? Number(component.quantity) || 0 : 0), 0);
}
function capCount(components) {
  return components.reduce((sum, component) =>
    sum + (productTypeKey(component.type) === 'caps' || /caps?|snapback|trucker/i.test(component.name || '') ? Number(component.quantity) || 0 : 0), 0);
}
function screenItemCount(components) {
  return components.reduce((sum, component) => sum + (screenStatus(component) === 'yes' ? Number(component.quantity) || 0 : 0), 0);
}

export function bundleDecorations(deal) {
  const fromDeal = deal && Array.isArray(deal.decorations) ? deal.decorations : null;
  let list = fromDeal || BUNDLE_DECORATIONS[deal && deal.slug];
  if (!list) {
    const components = (deal && deal.components) || [];
    list = ['dtf'];
    if (beanieCount(components) >= EMBROIDERY_MIN_ITEMS || capCount(components) >= EMBROIDERY_MIN_ITEMS) list.push('embroidery');
    if (screenItemCount(components) >= SCREEN_MIN_ITEMS) list.push('screen');
  }
  list = list.map(method => String(method).toLowerCase()).filter(method => DECORATION_METHODS.includes(method));
  return list.length ? list : ['dtf'];
}
