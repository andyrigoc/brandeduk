// The same eight bundle filters as the phone catalogue: Industry, Team Size,
// Budget, Clothing, Purpose, Quantity, Season and Branding.

import {bundleDecorations} from './decorations.js?v=20261205-screen100';

const stagePound = new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP', minimumFractionDigits: 0, maximumFractionDigits: 0});

const radialCatalog = [
  {id: 'industry', title: 'Industry', iconFile: 'industry', prompt: 'What industry are you in?', multi: true, values: ['Construction', 'Cleaning', 'Hospitality', 'Corporate / Office', 'Education / Leavers', 'Sport & Fitness', 'Logistics']},
  {id: 'team', title: 'Team Size', iconFile: 'team-size', prompt: 'How many people are you buying for?', values: ['1–2', '3–5', '6–10', '11–20', '21–30', '31–50', '51–100', '100+']},
  {id: 'budget', title: 'Budget', iconFile: 'budget', prompt: 'What is your budget?', values: []},
  {id: 'clothing', title: 'Clothing', iconFile: 'clothing', prompt: 'What type of clothing do you need?', multi: true, values: ['T-Shirts', 'Polos', 'Hoodies', 'Sweats', 'Jackets', 'Workwear']},
  {id: 'purpose', title: 'Purpose', iconFile: 'purpose', prompt: 'What is the main purpose?', values: ['Staff Uniforms', 'New Starter Kits', 'Team / Event', 'Promotional / Branding', 'Workwear / PPE', 'Corporate / Office']},
  {id: 'quantity', title: 'Quantity', iconFile: 'quantity', prompt: 'How many items in total?', values: ['Up to 10', '11–25', '26–50', '51–100', '101–250', '250+']},
  {id: 'season', title: 'Season', iconFile: 'season', prompt: 'When will the uniforms be used?', values: ['Spring', 'Summer', 'Autumn', 'Winter']},
  {id: 'branding', title: 'Branding', iconFile: 'branding', prompt: 'How do you want to brand them?', values: ['DTF Print', 'Embroidery', 'Screen Print', 'No Branding (Plain)']}
];

const INDUSTRY_SECTORS = {
  Construction: 'construction',
  Cleaning: 'cleaning',
  Hospitality: 'hospitality',
  'Corporate / Office': 'corporate',
  'Education / Leavers': 'education',
  'Sport & Fitness': 'sport',
  Logistics: 'logistics'
};
const TEAM_RANGES = {
  '1–2': [1, 2], '3–5': [3, 5], '6–10': [6, 10], '11–20': [11, 20],
  '21–30': [21, 30], '31–50': [31, 50], '51–100': [51, 100], '100+': [101, Infinity]
};
const QTY_RANGES = {
  'Up to 10': [1, 10], '11–25': [11, 25], '26–50': [26, 50],
  '51–100': [51, 100], '101–250': [101, 250], '250+': [251, Infinity]
};

function facetValues(deal, key) {
  const value = deal[key];
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}
function hasType(deal, ...types) {
  const found = new Set(facetValues(deal, 'productType'));
  return types.some(type => found.has(type));
}
function hasFeature(deal, feature) {
  return facetValues(deal, 'feature').includes(feature);
}
function hasSector(deal, sector) {
  return facetValues(deal, 'sector').includes(sector);
}
function kitPeople(deal) {
  return deal.people || Number(deal.qty) || 0;
}
function industryMatches(deal, value) {
  if (!value) return true;
  const sector = INDUSTRY_SECTORS[value];
  return Boolean(sector) && hasSector(deal, sector);
}
function teamMatches(deal, team) {
  if (!team) return true;
  const people = kitPeople(deal);
  const range = TEAM_RANGES[team];
  if (!people || !range) return false;
  return people >= range[0] && people <= range[1];
}
function clothingMatches(deal, value) {
  if (!value) return true;
  if (value === 'T-Shirts') return hasType(deal, 't-shirts');
  if (value === 'Polos') return hasType(deal, 'polos');
  if (value === 'Hoodies') return hasType(deal, 'hoodies');
  if (value === 'Sweats') return hasType(deal, 'sweatshirts');
  if (value === 'Jackets') return hasType(deal, 'jackets', 'fleece');
  if (value === 'Workwear') return hasType(deal, 'workwear', 'safety-vests', 'trousers');
  return false;
}
function purposeMatches(deal, purpose) {
  if (!purpose) return true;
  const people = kitPeople(deal);
  const title = deal.title || '';
  if (purpose === 'Staff Uniforms') return people >= 3 && hasType(deal, 'polos', 't-shirts', 'workwear', 'hoodies', 'sweatshirts', 'jackets', 'safety-vests');
  if (purpose === 'New Starter Kits') return /starter/i.test(title) || (people >= 1 && people <= 2);
  if (purpose === 'Team / Event') return /event/i.test(title) || people >= 11;
  if (purpose === 'Promotional / Branding') return /print/i.test(title) || hasType(deal, 't-shirts');
  if (purpose === 'Workwear / PPE') return hasType(deal, 'workwear', 'safety-vests', 'trousers') || hasFeature(deal, 'high-visibility') || /ppe|hi-vis/i.test(title);
  if (purpose === 'Corporate / Office') return hasType(deal, 'polos') && !hasType(deal, 'safety-vests') && !hasFeature(deal, 'high-visibility');
  return false;
}
function quantityMatches(deal, band) {
  if (!band) return true;
  const qty = Number(deal.qty) || 0;
  const range = QTY_RANGES[band];
  return Boolean(range) && qty >= range[0] && qty <= range[1];
}
function seasonMatches(deal, season) {
  if (!season) return true;
  const title = deal.title || '';
  if (season === 'Summer') return hasType(deal, 't-shirts', 'polos') || /summer/i.test(title);
  if (season === 'Winter') return hasType(deal, 'fleece', 'hoodies', 'sweatshirts', 'jackets') || /beanie/i.test(title);
  if (season === 'Spring') return hasType(deal, 'polos', 'sweatshirts');
  if (season === 'Autumn') return hasType(deal, 'jackets', 'fleece', 'hoodies');
  return false;
}
function isPlainBundle(deal) {
  const title = deal.title || '';
  return /no branding|\bplain\b|unbranded/i.test(title) && !/logo|print|dtf|dtg/i.test(title);
}
function brandingMatches(deal, value) {
  if (!value) return true;
  if (value === 'Printing (DTF / DTG)') value = 'DTF Print';
  if (value === 'No Branding (Plain)') return isPlainBundle(deal);
  if (isPlainBundle(deal)) return false;
  // Same bundle rules as the logo step (decorations.js).
  const method = {'DTF Print': 'dtf', Embroidery: 'embroidery', 'Screen Print': 'screen'}[value];
  return Boolean(method) && bundleDecorations(deal).includes(method);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

export function mountBundleFilters({getDeals, onChange, getStatus = () => 'ready'}) {
  const applied = Object.fromEntries(radialCatalog.map(item => [item.id, item.multi ? [] : '']));
  let budgetStages = [];
  const list = document.getElementById('bundle-list');
  const grid = document.getElementById('bundle-grid');
  const bar = document.createElement('div');
  bar.className = 'pc-bundle-filters';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Filter by');
  const label = document.createElement('span');
  label.className = 'pc-bundle-filters__label';
  label.textContent = 'Filter by';
  bar.append(label);
  const selects = new Map();
  radialCatalog.forEach(item => {
    const field = document.createElement('label');
    field.className = 'pc-bundle-filter';
    const name = document.createElement('span');
    name.textContent = item.title;
    const select = document.createElement('select');
    select.dataset.filterId = item.id;
    select.setAttribute('aria-label', `Filter by ${item.title}`);
    select.addEventListener('change', () => {
      applied[item.id] = item.multi ? (select.value ? [select.value] : []) : select.value;
      paintPicks();
      onChange();
    });
    field.append(name, select);
    bar.append(field);
    selects.set(item.id, select);
  });
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'pc-bundle-filters__clear';
  clear.textContent = 'Clear';
  clear.hidden = true;
  function resetFilters() {
    radialCatalog.forEach(item => { applied[item.id] = item.multi ? [] : ''; });
    panel.querySelectorAll('details[open]').forEach(section => { section.open = false; });
    paintPicks();
    onChange();
  }
  clear.addEventListener('click', resetFilters);
  bar.append(clear);
  if (list && grid) list.insertBefore(bar, grid);

  const page = list && list.closest('.bundle-page');
  const active = (page && page.querySelector(':scope > .pc-active-filters')) || document.createElement('div');
  active.className = 'pc-active-filters';
  active.setAttribute('role', 'group');
  active.setAttribute('aria-label', 'Active filters');
  const panel = (page && page.querySelector(':scope > .pc-filter-panel')) || document.createElement('aside');
  panel.className = 'pc-filter-panel';
  panel.setAttribute('aria-label', 'Bundle filters');
  panel.replaceChildren();
  const heading = document.createElement('div');
  heading.className = 'pc-filter-panel__heading';
  const title = document.createElement('h2');
  title.innerHTML = '<span aria-hidden="true">☷</span> Filters';
  heading.append(title);
  const subtitle = document.createElement('p');
  subtitle.className = 'pc-filter-panel__subtitle';
  subtitle.textContent = 'Refine your bundle selection';
  panel.append(heading, subtitle);
  const icons = {
    Construction: '👷', Cleaning: '🧴', Hospitality: '🛎', 'Corporate / Office': '🏢',
    'Education / Leavers': '🎓', 'Sport & Fitness': '🏋', Logistics: '🚜'
  };
  const optionGroups = new Map();
  radialCatalog.forEach(item => {
    const section = document.createElement('details');
    section.className = 'pc-filter-panel__section';
    section.dataset.filterId = item.id;
    const summary = document.createElement('summary');
    summary.textContent = item.title;
    summary.addEventListener('click', () => {
      if (!section.open) {
        panel.querySelectorAll('details[open]').forEach(other => { other.open = false; });
      }
    });
    const options = document.createElement('div');
    options.className = `pc-filter-panel__options pc-filter-panel__options--${item.id}`;
    options.addEventListener('click', event => {
      const button = event.target.closest('button[data-filter-value]');
      if (!button) return;
      const value = button.dataset.filterValue;
      if (item.multi) {
        applied[item.id] = applied[item.id].includes(value)
          ? applied[item.id].filter(choice => choice !== value)
          : [...applied[item.id], value];
      } else {
        applied[item.id] = applied[item.id] === value ? '' : value;
      }
      // The section stays open so the customer sees the choice selected; it
      // closes from its title, from outside the panel or with Escape.
      paintPicks();
      onChange();
    });
    section.append(summary, options);
    panel.append(section);
    optionGroups.set(item.id, options);
  });
  const actions = document.createElement('div');
  actions.className = 'pc-filter-panel__actions';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.dataset.action = 'reset-filters';
  reset.textContent = 'Reset all';
  reset.addEventListener('click', resetFilters);
  const show = document.createElement('a');
  show.className = 'pc-filter-panel__show';
  show.href = '#bundle-list';
  show.addEventListener('click', event => {
    if (getStatus() !== 'ready') event.preventDefault();
  });
  actions.append(reset, show);
  panel.append(actions);
  document.addEventListener('click', event => {
    if (!panel.contains(event.target)) {
      panel.querySelectorAll('details[open]').forEach(section => { section.open = false; });
    }
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const section = event.target.closest('details[open]');
    if (!section) return;
    section.open = false;
    section.querySelector('summary').focus();
    event.stopPropagation();
  });
  if (page) {
    page.classList.add('has-pc-filter-panel');
    list.before(active);
    page.append(panel);
  }

  function deals() {
    return getDeals().filter(deal => deal && deal.price > 0);
  }

  function rebuildBudget() {
    const prices = deals().map(deal => deal.price / 100).sort((a, b) => a - b);
    const item = radialCatalog.find(entry => entry.id === 'budget');
    if (!prices.length) {
      budgetStages = [];
      item.values = [];
      return;
    }
    const tidy = value => {
      const step = value < 100 ? 5 : value < 500 ? 10 : value < 2000 ? 50 : 100;
      return Math.round(value / step) * step;
    };
    const edges = [Math.max(0, tidy(prices[0]) - (prices[0] < 100 ? 5 : 10))];
    for (let index = 1; index < 6; index += 1) {
      const edge = tidy(prices[Math.floor((prices.length * index) / 6)]);
      if (edge > edges[edges.length - 1]) edges.push(edge);
    }
    const high = tidy(prices[prices.length - 1]) + (prices[prices.length - 1] < 500 ? 10 : 50);
    if (high > edges[edges.length - 1]) edges.push(high);
    budgetStages = edges.slice(0, -1).map((low, index) => ({low, high: edges[index + 1], label: `${stagePound.format(low)}–${stagePound.format(edges[index + 1])}`}));
    item.values = budgetStages.map(stage => stage.label);
  }

  function budgetMatches(deal, band) {
    if (!band) return true;
    const stage = budgetStages.find(entry => entry.label === band);
    if (!stage || !deal.price) return false;
    const last = stage === budgetStages[budgetStages.length - 1];
    const low = stage.low * 100;
    const high = stage.high * 100;
    return last ? deal.price >= low && deal.price <= high : deal.price >= low && deal.price < high;
  }

  function oneMatches(deal, item, filters) {
    const value = filters[item.id] ?? (item.multi ? [] : '');
    if (item.id === 'industry') return !value.length || value.some(choice => industryMatches(deal, choice));
    if (item.id === 'team') return teamMatches(deal, value);
    if (item.id === 'budget') return budgetMatches(deal, value);
    if (item.id === 'clothing') return value.every(choice => clothingMatches(deal, choice));
    if (item.id === 'purpose') return purposeMatches(deal, value);
    if (item.id === 'quantity') return quantityMatches(deal, value);
    if (item.id === 'season') return seasonMatches(deal, value);
    if (item.id === 'branding') return brandingMatches(deal, value);
    return true;
  }

  function matches(deal, filters = applied) {
    return radialCatalog.every(item => oneMatches(deal, item, filters));
  }

  function choiceList(item, filters) {
    const value = filters[item.id];
    return item.multi ? value : (value ? [value] : []);
  }

  function isSet(item, filters) {
    return choiceList(item, filters).length > 0;
  }

  function count(filters) {
    return getDeals().filter(deal => deal && matches(deal, filters)).length;
  }

  function fillSelect(item) {
    const select = selects.get(item.id);
    const current = item.multi ? (applied[item.id][0] || '') : applied[item.id];
    const any = item.id === 'industry' ? 'Any industry'
      : item.id === 'team' ? 'Any team size'
      : item.id === 'budget' ? 'Any budget'
      : item.id === 'clothing' ? 'Any clothing'
      : item.id === 'purpose' ? 'Any purpose'
      : item.id === 'quantity' ? 'Any quantity'
      : item.id === 'season' ? 'Any season'
      : 'Any branding';
    select.replaceChildren();
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = any;
    select.append(blank);
    item.values.forEach(value => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      select.append(option);
    });
    select.value = item.values.includes(current) ? current : '';
    if (select.value !== current) applied[item.id] = item.multi ? [] : '';
  }

  function paintPicks() {
    rebuildBudget();
    radialCatalog.forEach(fillSelect);
    const hasFilters = radialCatalog.some(item => isSet(item, applied));
    clear.hidden = !hasFilters;
    radialCatalog.forEach(item => {
      const options = optionGroups.get(item.id);
      if (options.dataset.values !== JSON.stringify(item.values)) {
        options.replaceChildren();
        options.dataset.values = JSON.stringify(item.values);
        item.values.forEach(value => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.filterValue = value;
          if (icons[value]) {
            const icon = document.createElement('span');
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = icons[value];
            button.append(icon);
          }
          button.append(document.createTextNode(value));
          options.append(button);
        });
      }
      options.querySelectorAll('button').forEach(button => {
        button.setAttribute('aria-pressed', String(choiceList(item, applied).includes(button.dataset.filterValue)));
      });
    });
    active.replaceChildren();
    const label = document.createElement('strong');
    label.textContent = 'Active filters';
    active.append(label);
    if (!hasFilters) {
      const empty = document.createElement('span');
      empty.className = 'pc-active-filters__empty';
      empty.textContent = 'No active filters';
      active.append(empty);
    }
    radialCatalog.forEach(item => {
      choiceList(item, applied).forEach(value => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'pc-active-filters__chip';
        chip.setAttribute('aria-label', `Remove ${value} filter`);
        chip.textContent = `${item.id === 'industry' ? '' : `${item.title}: `}${value} ×`;
        chip.addEventListener('click', () => {
          applied[item.id] = item.multi ? applied[item.id].filter(choice => choice !== value) : '';
          paintPicks();
          onChange();
          optionGroups.get(item.id).previousElementSibling.focus({preventScroll: true});
        });
        active.append(chip);
      });
    });
    if (hasFilters) {
      const clearAll = document.createElement('button');
      clearAll.type = 'button';
      clearAll.className = 'pc-active-filters__clear';
      clearAll.textContent = 'Clear all';
      clearAll.addEventListener('click', () => {
        resetFilters();
        panel.querySelector('summary').focus({preventScroll: true});
      });
      active.append(clearAll);
    }
    const status = getStatus();
    show.setAttribute('aria-disabled', String(status !== 'ready'));
    if (status === 'loading') {
      show.textContent = 'Loading bundles…';
    } else if (status === 'error') {
      show.textContent = 'Bundles unavailable';
    } else {
      const total = count(applied);
      show.textContent = `Show ${total} ${total === 1 ? 'bundle' : 'bundles'} ›`;
    }
  }

  paintPicks();

  return {
    matches(deal) { return matches(deal, applied); },
    refresh() { rebuildBudget(); paintPicks(); }
  };
}
