/* Menú para teléfono al estilo Apple: el botón de dos líneas se vuelve una X y
   despliega los enlaces grandes; se cierra al elegir uno, con Esc o al ampliar la pantalla. */
(() => {
  const btn = document.querySelector('.menu-btn'), nav = document.getElementById('top-nav');
  if (!btn || !nav) return;
  const set = open => {
    document.body.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
  };
  btn.addEventListener('click', () => set(!document.body.classList.contains('menu-open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
  matchMedia('(min-width: 901px)').addEventListener('change', e => { if (e.matches) set(false); });
})();
