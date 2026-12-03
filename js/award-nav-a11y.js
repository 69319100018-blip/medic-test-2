/* Keep the active dashboard section announced consistently to assistive technology. */
(() => {
  'use strict';
  document.addEventListener('click', (event) => {
    const link = event.target.closest('.nav-link[data-target]');
    if (!link) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(link.dataset.target);
      if (!target || target.classList.contains('hidden')) return;
      document.querySelectorAll('.nav-link[data-target]').forEach((item) => {
        if (item === link) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
    });
  });
})();