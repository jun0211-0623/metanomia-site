(function () {
  var root = document.querySelector('[data-archive]');
  if (!root) return;

  var PAGE_SIZE = Number(root.getAttribute('data-page-size')) || 20;
  var isKo = document.documentElement.lang === 'ko';
  var COPY = isKo
    ? { previous: '이전', next: '다음', page: function (n) { return n + '페이지'; }, results: function (q, n) { return '“' + q + '” 검색 결과 ' + n + '건'; } }
    : { previous: 'Previous', next: 'Next', page: function (n) { return 'Page ' + n; }, results: function (q, n) { return n + (n === 1 ? ' result' : ' results') + ' for “' + q + '”'; } };

  var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-arc-tab]'));
  var items = Array.prototype.slice.call(root.querySelectorAll('.arc-item'));
  var heading = root.querySelector('[data-arc-heading]');
  var input = root.querySelector('[data-arc-search]');
  var empty = root.querySelector('[data-arc-empty]');
  var pager = root.querySelector('[data-arc-pagination]');
  var topics = tabs.map(function (tab) { return tab.getAttribute('data-arc-tab'); });
  var names = {};
  tabs.forEach(function (tab) { names[tab.getAttribute('data-arc-tab')] = tab.querySelector('.arc-tab__name').textContent; });
  items.forEach(function (item) { item._text = normalize(item.textContent); });

  var params = new URLSearchParams(window.location.search);
  var state = {
    topic: topics.indexOf(params.get('topic')) >= 0 ? params.get('topic') : topics[0],
    page: /^\d+$/.test(params.get('page') || '') ? Number(params.get('page')) : 1,
    q: params.get('q') || ''
  };
  input.value = state.q;

  function normalize(text) {
    return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
  }

  function pageUrl(page) {
    var url = new URL(window.location.href);
    if (state.q) { url.searchParams.set('q', state.q); url.searchParams.delete('topic'); }
    else { url.searchParams.delete('q'); url.searchParams.set('topic', state.topic); }
    if (page > 1) url.searchParams.set('page', String(page)); else url.searchParams.delete('page');
    url.hash = '';
    return url.pathname + url.search;
  }

  function pageTokens(current, total) {
    if (total <= 7) return Array.from({ length: total }, function (_, i) { return i + 1; });
    var pages = [1, total];
    for (var p = current - 1; p <= current + 1; p += 1) if (p > 1 && p < total) pages.push(p);
    pages.sort(function (a, b) { return a - b; });
    var out = [];
    pages.forEach(function (p, i) { if (i && p - pages[i - 1] > 1) out.push('…'); out.push(p); });
    return out;
  }

  function pageLink(label, page, cls, current, disabled) {
    var el = document.createElement(disabled ? 'span' : 'a');
    el.className = 'crypto-news-list-pagination__link ' + cls + (disabled ? ' is-disabled' : '');
    el.textContent = label;
    if (disabled) { el.setAttribute('aria-disabled', 'true'); return el; }
    el.href = pageUrl(page);
    el.dataset.page = String(page);
    if (current) el.setAttribute('aria-current', 'page');
    else el.setAttribute('aria-label', COPY.page(page));
    return el;
  }

  function renderPager(total) {
    var totalPages = Math.ceil(total / PAGE_SIZE);
    pager.replaceChildren();
    if (totalPages <= 1) { pager.hidden = true; return; }
    var pages = document.createElement('div');
    pages.className = 'crypto-news-list-pagination__pages';
    pageTokens(state.page, totalPages).forEach(function (t) {
      if (t === '…') {
        var gap = document.createElement('span');
        gap.className = 'crypto-news-list-pagination__ellipsis';
        gap.setAttribute('aria-hidden', 'true');
        gap.textContent = '…';
        pages.appendChild(gap);
      } else {
        pages.appendChild(pageLink(String(t), t, 'crypto-news-list-pagination__link--number', t === state.page, false));
      }
    });
    pager.append(
      pageLink('← ' + COPY.previous, state.page - 1, 'crypto-news-list-pagination__link--previous', false, state.page === 1),
      pages,
      pageLink(COPY.next + ' →', state.page + 1, 'crypto-news-list-pagination__link--next', false, state.page === totalPages)
    );
    pager.hidden = false;
  }

  function render() {
    var q = normalize(state.q.trim());
    var terms = q ? q.split(' ') : [];
    var matches = items.filter(function (item) {
      if (!terms.length) return item.getAttribute('data-topic') === state.topic;
      return terms.every(function (term) { return item._text.indexOf(term) >= 0; });
    });
    var totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    var start = (state.page - 1) * PAGE_SIZE;
    var shown = matches.slice(start, start + PAGE_SIZE);

    items.forEach(function (item) { item.hidden = shown.indexOf(item) < 0; });
    root.classList.toggle('is-searching', terms.length > 0);
    tabs.forEach(function (tab) {
      var active = !terms.length && tab.getAttribute('data-arc-tab') === state.topic;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    heading.textContent = terms.length ? COPY.results(state.q.trim(), matches.length) : names[state.topic];
    empty.hidden = matches.length > 0;
    renderPager(matches.length);
    window.history.replaceState(null, '', pageUrl(state.page));
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function (event) {
      event.preventDefault();
      state.topic = tab.getAttribute('data-arc-tab');
      state.page = 1;
      state.q = '';
      input.value = '';
      render();
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });

  input.addEventListener('input', function () {
    state.q = input.value;
    state.page = 1;
    render();
  });

  pager.addEventListener('click', function (event) {
    var link = event.target.closest('a[data-page]');
    if (!link) return;
    event.preventDefault();
    state.page = Number(link.dataset.page);
    render();
    root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  render();
})();
