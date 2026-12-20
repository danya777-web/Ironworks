// Behaviour shared by every page: mobile navigation, menus, confirmations, busy buttons.
const navToggle = document.querySelector('[data-nav-toggle]');
navToggle?.addEventListener('click', () => {
  const nav = document.getElementById(navToggle.getAttribute('aria-controls'));
  const open = nav.classList.toggle('open');
  navToggle.setAttribute('aria-expanded', String(open));
});

for (const btn of document.querySelectorAll('[data-menu]')) {
  const list = btn.nextElementSibling;
  const close = () => { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = list.hidden;
    list.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) list.querySelector('a,button')?.focus();
  });
  document.addEventListener('click', (e) => { if (!list.contains(e.target)) close(); });
  list.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
}

// Forms that need a confirmation (e.g. account deletion).
for (const form of document.querySelectorAll('form[data-confirm]')) {
  form.addEventListener('submit', (e) => { if (!window.confirm(form.dataset.confirm)) e.preventDefault(); });
}

// Show a spinner on submit buttons of classic forms to prevent double submits.
for (const btn of document.querySelectorAll('button[data-busy]')) {
  btn.form?.addEventListener('submit', (e) => { if (!e.defaultPrevented) setTimeout(() => btn.setAttribute('aria-busy', 'true')); });
}
