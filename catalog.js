import {
  api, CATEGORIES, categoryName, el, clear, debounce, fetchImage, formatMoney, placeholderImage, safeImage, safeUrl,
  todayISO, toCount, toast, emptyState
} from './api.js';
import { addToCart, getEvent, saveEvent } from './rental.js';

const HERO_QUERY = 'celebration party lights night';

function availabilityOf(item, hasDate) {
  const units = toCount(item.available) ?? toCount(item.stock);
  if (item.active === false || units === 0) return { level: 'agotado', text: 'Agotado' };
  if (units === null) return { level: 'disponible', text: 'Consulta disponibilidad' };
  const suffix = hasDate ? ' para tu fecha' : '';
  if (units <= 2) return { level: 'pocas', text: `Quedan ${units}${suffix}` };
  return { level: 'disponible', text: `${units} disponibles${suffix}` };
}

function whenVisible(node, callback) {
  if (!('IntersectionObserver' in window)) {
    callback();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    callback();
  }, { rootMargin: '300px 0px' });
  observer.observe(node);
}

function paintImage(img, image) {
  const url = image && safeUrl(image.url);
  if (!url) return;
  img.addEventListener('error', () => { img.src = img.dataset.fallback; }, { once: true });
  img.src = url;
  img.classList.add('is-photo');
}

function initDecor() {
  document.querySelectorAll('img[data-category-image]').forEach((img) => {
    const slug = img.dataset.categoryImage;
    img.dataset.fallback = placeholderImage(slug);
    img.src = img.dataset.fallback;
    whenVisible(img, () => fetchImage({ category: slug }).then((image) => paintImage(img, image)));
  });

  const hero = document.querySelector('[data-hero]');
  if (!hero) return;
  fetchImage({ q: HERO_QUERY }).then((image) => {
    const url = image && safeUrl(image.wide || image.url);
    if (!url) return;
    const probe = new Image();
    probe.addEventListener('load', () => {
      hero.style.setProperty('--hero-img', `url("${new URL(url).href}")`);
      hero.classList.add('has-photo');
    }, { once: true });
    probe.src = url;
  });
}

function initCatalog() {
  const grid = document.getElementById('catalogGrid');
  if (!grid) return;

  const chipsBox = document.getElementById('categoryChips');
  const searchInput = document.getElementById('searchInput');
  const dateInput = document.getElementById('eventDate');
  const statusBox = document.getElementById('catalogStatus');
  const clearBtn = document.getElementById('clearFilters');
  const heroForm = document.getElementById('heroDateForm');
  const heroDate = document.getElementById('heroDate');

  const state = { category: '', q: '', date: '' };
  let requestId = 0;

  const initialCategory = new URLSearchParams(window.location.search).get('categoria');
  if (CATEGORIES.some((c) => c.slug === initialCategory)) state.category = initialCategory;

  const today = todayISO();
  dateInput.min = today;
  heroDate.min = today;
  const savedDate = getEvent().date;
  if (savedDate && savedDate >= today) {
    state.date = savedDate;
    dateInput.value = savedDate;
    heroDate.value = savedDate;
  }

  function renderChips() {
    clear(chipsBox);
    [{ slug: '', name: 'Todas' }, ...CATEGORIES].forEach((c) => {
      chipsBox.append(
        el('button', {
          type: 'button', class: 'chip', text: c.name, 'aria-pressed': String(state.category === c.slug),
          onclick: () => { state.category = c.slug; renderChips(); load(); }
        })
      );
    });
  }

  function setDate(value) {
    if (value && value < today) {
      toast('Elige una fecha de hoy en adelante.', 'error');
      value = '';
    }
    state.date = value;
    dateInput.value = value;
    heroDate.value = value;
    saveEvent({ date: value });
  }

  function buildCard(item) {
    const avail = availabilityOf(item, Boolean(state.date));
    const soldOut = avail.level === 'agotado';
    const slug = item.category;
    const img = el('img', { alt: String(item.name ?? 'Ítem'), width: 400, height: 300, loading: 'lazy' });
    img.dataset.fallback = placeholderImage(slug);
    img.src = img.dataset.fallback;

    if (safeUrl(item.image_url)) {
      img.addEventListener('error', () => { img.src = img.dataset.fallback; }, { once: true });
      img.src = safeImage(item.image_url, slug);
      img.classList.add('is-photo');
    } else {
      whenVisible(img, () => fetchImage({ q: String(item.name ?? ''), category: slug }).then((image) => paintImage(img, image)));
    }

    const addBtn = el('button', {
      type: 'button', class: 'btn btn-gold w-100', disabled: soldOut,
      text: soldOut ? 'No disponible' : 'Agregar al alquiler',
      onclick: () => {
        const result = addToCart(item);
        toast(result.ok ? `${item.name} se agregó a tu alquiler.` : result.message, result.ok ? 'success' : 'error');
      }
    });
    return el('article', { class: 'item-card' },
      el('div', { class: 'item-media' }, img),
      el('div', { class: 'item-body' },
        el('h4', { class: 'item-name', text: String(item.name ?? 'Ítem sin nombre') }),
        item.description ? el('p', { class: 'item-desc', text: String(item.description) }) : null,
        el('div', { class: 'item-foot' },
          el('p', { class: 'item-price' }, formatMoney(item.price), el('span', { class: 'item-unit', text: ' por unidad' })),
          el('p', { class: `item-avail avail-${avail.level}`, text: avail.text }),
          addBtn
        )
      )
    );
  }

  function buildRow(slug, items, asGrid) {
    const track = el('div', { class: 'row-track', tabindex: '-1' }, items.map(buildCard));
    const scroll = (direction) => track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: 'smooth' });
    const arrows = asGrid ? [] : [
      el('button', { type: 'button', class: 'row-arrow row-arrow-prev', 'aria-label': `Ver anteriores de ${categoryName(slug)}`, text: '‹', onclick: () => scroll(-1) }),
      el('button', { type: 'button', class: 'row-arrow row-arrow-next', 'aria-label': `Ver más de ${categoryName(slug)}`, text: '›', onclick: () => scroll(1) })
    ];
    return el('section', { class: `cat-row${asGrid ? ' is-grid' : ''}`, 'aria-label': categoryName(slug) },
      el('h3', { class: 'cat-row-title' }, categoryName(slug), el('span', { class: 'cat-row-count', text: ` ${items.length}` })),
      el('div', { class: 'cat-row-wrap' }, arrows[0] || null, track, arrows[1] || null)
    );
  }

  function render(items) {
    clear(grid);
    const valid = items.filter((i) => i && typeof i === 'object' && i.id !== undefined && i.id !== null);
    if (!valid.length) {
      statusBox.textContent = 'Sin resultados.';
      grid.append(emptyState('No encontramos ítems con esos filtros', 'Prueba con otra categoría, otra palabra o una fecha distinta.',
        el('button', { type: 'button', class: 'btn btn-outline-navy', text: 'Quitar filtros', onclick: resetFilters })
      ));
      return;
    }
    statusBox.textContent = `${valid.length} ${valid.length === 1 ? 'ítem encontrado' : 'ítems encontrados'}.`;

    const groups = new Map();
    valid.forEach((item) => {
      const list = groups.get(item.category) || [];
      list.push(item);
      groups.set(item.category, list);
    });
    const order = [...CATEGORIES.map((c) => c.slug), ...[...groups.keys()].filter((k) => !CATEGORIES.some((c) => c.slug === k))];
    const asGrid = Boolean(state.category);
    order.filter((slug) => groups.has(slug)).forEach((slug) => grid.append(buildRow(slug, groups.get(slug), asGrid)));
  }

  function renderError(err) {
    clear(grid);
    statusBox.textContent = 'No se pudo cargar el catálogo.';
    grid.append(
      el('div', { class: 'empty-state', role: 'alert' },
        el('h3', { text: 'No pudimos cargar el catálogo' }),
        el('p', { text: err.message }),
        el('button', { type: 'button', class: 'btn btn-gold', text: 'Reintentar', onclick: load })
      )
    );
  }

  async function load() {
    const id = ++requestId;
    statusBox.textContent = 'Cargando catálogo…';
    grid.setAttribute('aria-busy', 'true');
    clear(grid);
    grid.append(el('div', { class: 'cat-row is-grid', 'aria-hidden': 'true' },
      el('div', { class: 'cat-row-wrap' }, el('div', { class: 'row-track' },
        Array.from({ length: 6 }, () => el('div', { class: 'skeleton' }))
      ))
    ));
    try {
      const items = await api.listItems({ category: state.category, q: state.q, date: state.date });
      if (id === requestId) render(items);
    } catch (err) {
      if (id === requestId) renderError(err);
    } finally {
      if (id === requestId) grid.setAttribute('aria-busy', 'false');
    }
  }

  function resetFilters() {
    state.category = '';
    state.q = '';
    searchInput.value = '';
    setDate('');
    renderChips();
    load();
  }

  searchInput.addEventListener('input', debounce(() => {
    state.q = searchInput.value.trim().slice(0, 80);
    load();
  }, 350));
  dateInput.addEventListener('change', () => { setDate(dateInput.value); load(); });
  clearBtn.addEventListener('click', resetFilters);

  heroForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!heroDate.value) {
      heroDate.focus();
      return;
    }
    setDate(heroDate.value);
    load();
    document.getElementById('catalogo').scrollIntoView();
    searchInput.focus({ preventScroll: true });
  });

  document.querySelectorAll('[data-category]').forEach((link) => {
    link.addEventListener('click', () => {
      const slug = link.dataset.category;
      if (!CATEGORIES.some((c) => c.slug === slug)) return;
      state.category = slug;
      renderChips();
      load();
    });
  });

  renderChips();
  load();
}

initDecor();
initCatalog();
