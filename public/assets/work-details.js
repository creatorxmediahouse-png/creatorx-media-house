(() => {
  const mobileMode = window.matchMedia('(max-width: 860px), (pointer: coarse)');
  const selector = '#top #work .cxwork-card';

  function cards() {
    return Array.from(document.querySelectorAll(selector));
  }

  function setCardOpen(card, open) {
    const button = card.querySelector('.cxwork-toggle');
    const panel = card.querySelector('.cxwork-copy');
    if (!button || !panel) return;

    card.classList.toggle('cx-details-open', open);
    button.setAttribute('aria-expanded', String(open));
    panel.setAttribute('aria-hidden', String(!open));

    const label = button.querySelector('.cxwork-toggle-label');
    if (label) label.textContent = open ? 'Close Case File' : 'Open Case File';
  }

  function openCard(card) {
    cards().forEach((item) => setCardOpen(item, item === card));
  }

  function bindCards() {
    cards().forEach((card) => {
      if (card.dataset.cxDetailsBound === 'true') return;
      const button = card.querySelector('.cxwork-toggle');
      const panel = card.querySelector('.cxwork-copy');
      if (!button || !panel) return;

      card.dataset.cxDetailsBound = 'true';
      setCardOpen(card, false);

      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const isOpen = card.classList.contains('cx-details-open');
        if (isOpen) setCardOpen(card, false);
        else openCard(card);
      });

      // Let the image area itself open/close the case file. Keep the film control independent.
      card.addEventListener('click', (event) => {
        if (!mobileMode.matches) return;
        if (event.target.closest('.cxsnd, .cxwork-toggle, a, video, button')) return;
        if (card.classList.contains('cx-details-open')) setCardOpen(card, false);
        else openCard(card);
      });
    });
  }

  function syncMode() {
    bindCards();
    if (!mobileMode.matches) {
      cards().forEach((card) => {
        const panel = card.querySelector('.cxwork-copy');
        if (panel) panel.setAttribute('aria-hidden', 'false');
        setCardOpen(card, false);
      });
    } else {
      cards().forEach((card) => setCardOpen(card, false));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncMode, { once: true });
  } else {
    syncMode();
  }

  if (mobileMode.addEventListener) mobileMode.addEventListener('change', syncMode);
  else if (mobileMode.addListener) mobileMode.addListener(syncMode);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !mobileMode.matches) return;
    cards().forEach((card) => setCardOpen(card, false));
  });
})();
