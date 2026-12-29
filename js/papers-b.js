// Paper catalogue and conference pages. All titles and source links exist in the HTML.
(() => {
  'use strict';
  const main = document.querySelector('main.mn-papers');
  if (!main) return;
  const ko = document.documentElement.lang === 'ko';
  const nav = document.getElementById('siteNav');
  const lang = nav.querySelector('.nav__lang');
  const base = (ko ? '/ko' : '') + '/papers';
  const counterpart = lang.pathname;
  const notice = main.querySelector('[role="status"]');
  let timer;
  main.classList.add('interactive');
  main.addEventListener('click', async (ev) => {
    const button = ev.target.closest('button[data-citation]');
    if (!button) return;
    const citation = button.dataset.citation;
    let ok = false;
    try { await navigator.clipboard.writeText(citation); ok = true; } catch (e) {
      const field = document.createElement('textarea');
      field.value = citation;
      field.readOnly = true;
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      main.appendChild(field);
      field.select();
      try { ok = document.execCommand('copy'); } catch (_) {}
      field.remove();
      button.focus({preventScroll:true});
    }
    clearTimeout(timer);
    notice.textContent = ok ? (ko ? '인용 정보를 복사했습니다.' : 'Citation copied.') : citation;
    notice.hidden = false;
    timer = setTimeout(() => { notice.hidden = true; }, ok ? 2300 : 12000);
  });

  const filterFromURL = () => {
    const value = new URLSearchParams(location.search).get('type');
    return ['journal', 'conference'].includes(value) ? value : 'all';
  };
  const params = type => type === 'all' ? '' : '?type=' + type;
  const back = main.querySelector('[data-go="back"]');
  if (back) {
    const suffix = params(filterFromURL());
    lang.href = counterpart + suffix;
    back.href = base + (suffix || '?paper=oh');
    return;
  }

  const media = window.matchMedia('(max-width:850px)');
  const list = main.querySelector('[data-papers-index]');
  const controls = [...main.querySelectorAll('[data-filter]')];
  const choices = list.querySelector('.choices');
  const cards = [...choices.querySelectorAll('[data-paper-type]')].map(article => ({
    article, button: article.querySelector('.pick'), panel: article.querySelector('.readbox'),
    // Use the displayed issue month or conference date, which can differ from publication.
    date: article.querySelector('.pick time[datetime]')?.dateTime || article.dataset.published || ''
  })).sort((a, b) => b.date.localeCompare(a.date));
  if (cards.some((card, i) => choices.children[i] !== card.article)) {
    choices.append(...cards.map(card => card.article));
  }
  const detail = list.querySelector('[data-go="detail"]');
  const detailPath = detail.pathname;
  let type, selected, collapsed;
  function render() {
    controls.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.filter === type));
    });
    cards.forEach(card => {
      const open = selected === card && !collapsed;
      card.article.hidden = type !== 'all' && card.article.dataset.paperType !== type;
      card.button.setAttribute('aria-expanded', String(open));
      card.article.classList.toggle('chosen', open);
      card.panel.hidden = !open;
      const parent = media.matches ? card.article : list;
      if (card.panel.parentNode !== parent) parent.appendChild(card.panel);
    });
    const first = cards.find(c => !c.article.hidden);
    const suffix = params(type);
    lang.href = counterpart + suffix + (selected === first ? '' : (suffix ? '&' : '?') + 'paper=' + selected.button.dataset.id);
    detail.href = detailPath + params(type);
  }
  function scrollIntoPlace(card) {
    const offset = nav.getBoundingClientRect().height + 12;
    const target = media.matches ? card.article : list;
    const y = target.getBoundingClientRect().top;
    if (y < offset || media.matches) window.scrollTo({top:Math.max(0, window.scrollY + y - offset),behavior:'instant'});
  }
  function readLocation() {
    type = filterFromURL();
    const anchor = cards.find(c => '#' + c.article.id === location.hash);
    const key = new URLSearchParams(location.search).get('paper');
    const match = anchor || cards.find(c => c.button.dataset.id === key && (type === 'all' || type === c.article.dataset.paperType));
    if (match && type !== 'all' && match.article.dataset.paperType !== type) type = 'all';
    selected = match || cards.find(c => type === 'all' || c.article.dataset.paperType === type);
    collapsed = false;
    render();
    if (anchor) requestAnimationFrame(() => scrollIntoPlace(anchor));
  }
  function remember(withAnchor) {
    const url = new URL(location.href);
    if (type === 'all') url.searchParams.delete('type'); else url.searchParams.set('type',type);
    url.searchParams.delete('paper');
    url.hash = withAnchor ? selected.article.id : '';
    history.replaceState(history.state,'',url);
  }
  controls.forEach(button => button.addEventListener('click', () => {
    type = button.dataset.filter;
    selected = cards.find(c => type === 'all' || c.article.dataset.paperType === type);
    collapsed = false;
    render();
    remember(false);
    window.scrollTo({top:0,behavior:'instant'});
  }));
  cards.forEach(card => card.button.addEventListener('click', () => {
    collapsed = media.matches && card === selected && !collapsed;
    selected = card;
    render();
    remember(true);
    if (!collapsed) scrollIntoPlace(card);
  }));
  media.addEventListener('change', () => { collapsed = false; render(); });
  window.addEventListener('hashchange', readLocation);
  window.addEventListener('popstate', readLocation);
  readLocation();
})();
