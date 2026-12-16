/* The home page and search index also read the publication cards. */
(function () {
  'use strict';
  const root = document.querySelector('#reports.collection');
  if (!root) return;
  const ko = document.documentElement.lang === 'ko';
  const grid = root.querySelector('.cat-grid');
  const input = root.querySelector('#findcat');
  const sort = root.querySelector('#arrange');
  const buttons = Array.from(root.querySelectorAll('[data-code]'));
  const allLabel = root.querySelector('#result-category').textContent;
  const normalize = text => String(text || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const text = (card, selector) => card.querySelector(selector)?.textContent.trim() || '';
  const codeMap = {
    'OUTLOOK': ['전망', 'Outlook'], 'FINDINGS': ['규명', 'Findings'],
    'PERSPECTIVES': ['관점', 'Perspectives'], 'POLICY & STRATEGY': ['정책·전략', 'Policy & Strategy'],
    'GUIDE': ['가이드', 'Guide']
  };
  const cards = Array.from(grid.querySelectorAll('.cat-card'), (card, index) => {
    const name = text(card, '.cat-card__tag');
    return {
      card, index,
      url: card.getAttribute('href'),
      title: normalize(text(card, '.cat-card__title')),
      code: card.dataset.type || codeMap[name]?.[ko ? 0 : 1] || name,
      date: card.dataset.published || card.dataset.date || '',
      search: normalize([card.textContent, card.dataset.excerpt, card.dataset.keywords, card.dataset.published].join(' '))
    };
  });
  let selected = '';
  function refresh() {
    const terms = normalize(input.value).split(' ').filter(Boolean);
    const dir = sort.value === 'old' ? 1 : -1;
    let matches = 0;
    for (const row of cards) {
      row.rank = terms.every(q => row.title.includes(q)) ? 0 : 1;
      const show = (!selected || selected === row.code) && terms.every(q => row.search.includes(q));
      row.card.hidden = !show;
      if (show) matches++;
    }
    const ordered = cards.slice().sort((a, b) =>
      a.rank - b.rank || dir * a.date.localeCompare(b.date) || a.index - b.index);
    ordered.forEach((row, i) => {
      if (grid.children[i] !== row.card) grid.insertBefore(row.card, grid.children[i]);
    });
    root.querySelector('#match-count').textContent = matches + (ko ? '편' : '');
    root.querySelector('#result-category').textContent = selected ? selected + (ko ? ' 보고서' : '') : allLabel;
    root.querySelector('#empty').hidden = matches > 0;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.code === selected)));
  }
  input.addEventListener('input', refresh);
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    (grid.querySelector('.cat-card:not([hidden])') || root.querySelector('#empty')).scrollIntoView({block: 'start'});
  });
  sort.addEventListener('change', refresh);
  buttons.forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.code;
    refresh();
  }));
  root.querySelector('#resetcat').addEventListener('click', () => {
    selected = '';
    input.value = '';
    sort.value = 'new';
    refresh();
    input.focus();
  });
  refresh();

  // Match the global search's title / author / subtitle / description / topic fields.
  fetch('/search-index.json', {cache: 'no-cache'}).then(response => {
    if (!response.ok) throw new Error('Search index unavailable');
    return response.json();
  }).then(data => {
    const index = new Map(data.filter(r => r.lang === (ko ? 'ko' : 'en')).map(r => [r.url, r]));
    for (const row of cards) {
      const item = index.get(row.url);
      if (item) row.search += ' ' + normalize([item.title, item.meta, item.sub, item.intro, item.keywords, item.type].join(' '));
    }
    if (input.value) refresh();
  }).catch(() => { /* Search by rendered card text and excerpt remains available. */ });
})();
