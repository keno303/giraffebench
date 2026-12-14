// Keep the ranking selected across languages and benchmark editions.
const editionLink = document.querySelector('a.edition');
if (editionLink) {
  const page = editionLink.getAttribute('href');
  function syncSection() {
    const german = document.documentElement.lang === 'de';
    const ranking = /^#(ranking|rangliste)$/.test(location.hash);
    editionLink.href = page + (ranking ? (german ? '#rangliste' : '#ranking') : '');
    if (!document.querySelector('.durank')) return;
    document.querySelectorAll('.sections a').forEach(a => {
      if (a.pathname !== location.pathname) return;
      if (!!a.hash === ranking) a.setAttribute('aria-current', ranking ? 'location' : 'page');
      else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('.lang a').forEach(a => {
      a.hash = ranking ? (a.hreflang === 'de' ? 'rangliste' : 'ranking') : '';
    });
  }
  syncSection();
  addEventListener('hashchange', syncSection);
}
document.querySelectorAll('.lang a').forEach(a => a.addEventListener('click', () => {
  try { localStorage.setItem('lang', a.hreflang); } catch {}
}));
