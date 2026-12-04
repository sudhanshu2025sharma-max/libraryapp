const toggle = document.querySelector('.menu-toggle');
toggle?.addEventListener('click', () => {
  const opened = document.querySelector('#sidebar').classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(opened));
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    document.querySelector('#sidebar')?.classList.remove('open');
    toggle?.setAttribute('aria-expanded', 'false');
  }
});
