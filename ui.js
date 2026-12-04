import { toast } from './api.js';

let lastFailure = 0;
function reportFailure(reason) {
  console.error('[keke]', reason);
  const now = Date.now();
  if (now - lastFailure < 5000) return;
  lastFailure = now;
  toast('Algo salió mal. Recarga la página e inténtalo de nuevo.', 'error');
}
window.addEventListener('unhandledrejection', (event) => reportFailure(event.reason));

const SCROLL_LIMIT = 24;

function syncHeader() {
  const scrolled = window.scrollY > SCROLL_LIMIT;
  document.querySelectorAll('[data-header]').forEach((header) => header.classList.toggle('is-scrolled', scrolled));
}

window.addEventListener('scroll', syncHeader, { passive: true });
syncHeader();

const menu = document.getElementById('mainNav');
if (menu) {
  menu.addEventListener('click', (event) => {
    const target = event.target.closest('a:not(.dropdown-toggle), button[data-bs-toggle="offcanvas"]');
    if (target && menu.classList.contains('show')) window.bootstrap?.Collapse.getOrCreateInstance(menu).hide();
  });
}

const reveals = document.querySelectorAll('.section-title, .section-lead, .banner .container, .lookup');
const motionAllowed = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

if (motionAllowed && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -40px 0px' });
  reveals.forEach((node) => {
    if (node.getBoundingClientRect().top < window.innerHeight) return;
    node.classList.add('reveal');
    observer.observe(node);
  });
}
