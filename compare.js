function setupComparison({cards, show, run, dalign, dsync}) {
  const de = document.documentElement.lang === 'de';
  const byId = id => document.getElementById(id);
  const tray = byId('selection'), compare = byId('compare'), grid = byId('g');
  const chosen = new Map(), buttons = new Map();
  let comparing = false, previousY = 0;

  function update() {
    const n = chosen.size;
    tray.hidden = !n;
    document.body.classList.toggle('choosing', !!n);
    grid.style.setProperty('--columns', n);
    byId('selected').textContent = n + (de ? ' von 3 ausgewählt' : ' of 3 selected');
    compare.disabled = n < 2;
    compare.textContent = comparing ? (de ? 'Zur Galerie' : 'Back to gallery') : (de ? 'Vergleichen' : 'Compare');
    buttons.forEach((button, card) => {
      button.disabled = n === 3 && !chosen.has(card);
      button.setAttribute('aria-pressed', chosen.has(card));
    });
  }

  function toggle() {
    comparing = !comparing;
    // The model shortlist always shows one selected run per model.
    document.body.classList.toggle('comparing', comparing);
    if (comparing) {
      previousY = window.scrollY;
      cards.forEach(card => {
        card.hidden = !chosen.has(card);
        if (!card.hidden) {
          card._btn.forEach(button => button.disabled = false);
          show(card, chosen.get(card));
        }
      });
    } else {
      run();
    }
    update();
    dsync();
    dalign();
    if (comparing) {
      grid.scrollLeft = 0;
      window.scrollTo(0, 0);
    } else window.scrollTo(0, previousY);
  }

  cards.forEach(card => {
    if (card._runs.length === 1) {
      const label = document.createElement('span');
      label.className = 'singleHarness';
      label.textContent = card._runs[0].dataset.h === 'pi' ? 'pi' : 'OpenCode';
      card.append(label);
    }
    const button = document.createElement('button');
    button.className = 'pick';
    button.textContent = de ? 'Vergleichen' : 'Compare';
    button.setAttribute('aria-label', button.textContent + ' · ' + card.querySelector('h3').textContent);
    button.onclick = () => {
      if (chosen.has(card)) chosen.delete(card);
      else chosen.set(card, card._cur);
      if (comparing && chosen.size < 2) toggle();
      else if (comparing) { card.hidden = true; compare.focus(); }
      update();
    };
    card.append(button);
    buttons.set(card, button);
  });
  grid.addEventListener('click', event => {
    const card = event.target.closest('.card');
    if (event.target.closest('.tabs button') && chosen.has(card)) chosen.set(card,card._cur);
  });
  compare.onclick = toggle;
  byId('clearSelection').onclick = () => {
    if (comparing) toggle();
    chosen.clear();
    update();
  };
  update();
}
