(function () {
  var root = document.querySelector('[data-archive]');
  if (!root) return;

  var PAGE_SIZE = 20;
  var RERANK = 40;
  var isKo = document.documentElement.lang === 'ko';
  var fmt = new Intl.NumberFormat(isKo ? 'ko-KR' : 'en-US');
  var COPY = isKo
    ? {
        previous: '이전', next: '다음', page: function (n) { return n + '페이지'; },
        results: function (q, n) { return '“' + q + '” 검색 결과 ' + fmt.format(n) + '건'; },
        browse: function (n) { return '전체 논문 ' + fmt.format(n) + '편'; },
        curatedBrowse: function (n) { return '핵심 논문 ' + fmt.format(n) + '편'; },
        cites: function (n) { return '인용 ' + fmt.format(n) + '회'; },
        oa: '무료 원문', loading: '검색 중…', failed: '검색 색인을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'
      }
    : {
        previous: 'Previous', next: 'Next', page: function (n) { return 'Page ' + n; },
        results: function (q, n) { return fmt.format(n) + (n === 1 ? ' result' : ' results') + ' for “' + q + '”'; },
        browse: function (n) { return 'All papers: ' + fmt.format(n); },
        curatedBrowse: function (n) { return 'Key papers: ' + fmt.format(n); },
        cites: function (n) { return 'Cited by ' + fmt.format(n); },
        oa: 'Free full text', loading: 'Searching…', failed: 'The search index could not be loaded. Please try again shortly.'
      };

  // ---- elements
  var form = root.querySelector('[data-arc-form]');
  var input = root.querySelector('[data-arc-q]');
  var sortSel = root.querySelector('[data-arc-sort]');
  var yearSel = root.querySelector('[data-arc-years]');
  var langSel = root.querySelector('[data-arc-lang]');
  var listedLangs = Array.prototype.slice.call(langSel.options).map(function (o) { return o.value; }).filter(function (v) { return v && v !== 'other'; });
  var range = root.querySelector('[data-arc-range]');
  var fromIn = root.querySelector('[data-arc-from]');
  var toIn = root.querySelector('[data-arc-to]');
  var curatedBox = root.querySelector('[data-arc-curated]');
  var curatedView = root.querySelector('[data-arc-curated-view]');
  var resultsView = root.querySelector('[data-arc-results-view]');
  var status = root.querySelector('[data-arc-status]');
  var resultsList = root.querySelector('[data-arc-results]');
  var empty = root.querySelector('[data-arc-empty]');
  var pager = root.querySelector('[data-arc-pagination]');
  var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-arc-tab]'));
  var curatedItems = Array.prototype.slice.call(root.querySelectorAll('[data-arc-list] .arc-item'));
  var staticList = root.querySelector('[data-arc-static]');
  var topics = tabs.map(function (tab) { return tab.getAttribute('data-arc-tab'); });
  var names = {};
  tabs.forEach(function (tab) { names[tab.getAttribute('data-arc-tab')] = tab.querySelector('.arc-tab__name').textContent; });
  var curatedByUrl = {};
  curatedItems.forEach(function (item) { curatedByUrl[item.getAttribute('data-url')] = item; });
  var maxYear = Number(fromIn.max);

  // ---- state (mirrored in the URL)
  var params = new URLSearchParams(window.location.search);
  var state = {
    topic: topics.indexOf(params.get('topic')) >= 0 ? params.get('topic') : topics[0],
    q: params.get('q') || '',
    sort: ['cites', 'date'].indexOf(params.get('sort')) >= 0 ? params.get('sort') : '',
    from: /^\d{4}$/.test(params.get('from') || '') ? Number(params.get('from')) : null,
    to: /^\d{4}$/.test(params.get('to') || '') ? Number(params.get('to')) : null,
    lang: params.get('lang') === 'other' || listedLangs.indexOf(params.get('lang')) >= 0 ? params.get('lang') : '',
    curated: params.get('curated') === '1',
    page: /^\d+$/.test(params.get('page') || '') ? Math.max(1, Number(params.get('page'))) : 1
  };

  function syncControls() {
    input.value = state.q;
    sortSel.value = state.sort;
    var since = state.from && !state.to && yearSel.querySelector('option[value="' + state.from + '"]');
    yearSel.value = !state.from && !state.to ? '' : since ? String(state.from) : 'custom';
    range.hidden = yearSel.value !== 'custom';
    fromIn.value = state.from || '';
    toIn.value = state.to || '';
    langSel.value = state.lang;
    curatedBox.checked = state.curated;
  }

  function archiveMode() {
    return Boolean(state.q.trim() || state.sort || state.from || state.to || state.lang);
  }

  function pageUrl(page) {
    var url = new URL(window.location.href);
    ['topic', 'q', 'sort', 'from', 'to', 'lang', 'curated', 'page'].forEach(function (k) { url.searchParams.delete(k); });
    if (archiveMode()) {
      if (state.q.trim()) url.searchParams.set('q', state.q.trim());
      if (state.sort) url.searchParams.set('sort', state.sort);
      if (state.from) url.searchParams.set('from', String(state.from));
      if (state.to) url.searchParams.set('to', String(state.to));
      if (state.lang) url.searchParams.set('lang', state.lang);
      if (state.curated) url.searchParams.set('curated', '1');
    } else {
      url.searchParams.set('topic', state.topic);
    }
    if (page > 1) url.searchParams.set('page', String(page));
    url.hash = '';
    return url.pathname + url.search;
  }

  // ---- pager (shared markup with the crypto news list)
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

  // ---- curated view (topic tabs)
  function renderTabs() {
    tabs.forEach(function (tab) {
      var active = tab.getAttribute('data-arc-tab') === state.topic;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      // On narrow screens the tab row scrolls sideways: keep the active tab in view
      // without scrolling the page.
      var strip = tab.closest('.arc-tabs');
      if (active && strip && strip.scrollWidth > strip.clientWidth) {
        var left = tab.offsetLeft - strip.offsetLeft;
        if (left < strip.scrollLeft || left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = left - 16;
      }
    });
  }

  // ---- full archive (Pagefind)
  var pagefindPromise = null;
  function loadPagefind() {
    if (!pagefindPromise) {
      pagefindPromise = import('/pagefind-archive/pagefind.js').then(function (pf) {
        return pf.options({ excerptLength: 36 }).then(function () { return pf; });
      });
    }
    return pagefindPromise;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function resultItem(data) {
    var m = data.meta;
    var curated = curatedByUrl[data.url];
    if (curated) {
      var copy = curated.cloneNode(true);
      copy.hidden = false;
      copy.classList.add('is-curated');
      return copy;
    }
    var item = el('article', 'arc-item arc-item--found');
    item.appendChild(el('span', 'arc-item__year', m.year || ''));
    var body = el('div', 'arc-item__body');
    var h = el('h3', 'arc-item__title');
    var a = el('a', null, m.title);
    a.href = data.url; a.target = '_blank'; a.rel = 'noopener';
    h.appendChild(a);
    body.appendChild(h);
    var byline = [m.authors, m.venue].filter(Boolean).join(' · ');
    if (byline) body.appendChild(el('p', 'arc-item__by', byline));
    var excerpt = el('p', 'arc-item__excerpt');
    excerpt.innerHTML = data.excerpt; // Pagefind escapes the text and adds <mark> only
    if (m.abs && data.excerpt && state.q.trim()) body.appendChild(excerpt);
    var links = el('p', 'arc-item__links');
    if (m.cites) links.appendChild(el('span', 'arc-item__cites', COPY.cites(Number(m.cites))));
    if (m.oa) {
      var oa = el('a', 'arc-item__oa', COPY.oa);
      oa.href = m.oa; oa.target = '_blank'; oa.rel = 'noopener';
      links.appendChild(oa);
    }
    if (links.childNodes.length) body.appendChild(links);
    item.appendChild(body);
    return item;
  }

  function yearFilter() {
    if (!state.from && !state.to) return null;
    var from = state.from || 2008;
    var to = state.to || maxYear;
    if (from > to) { var t = from; from = to; to = t; }
    var years = [];
    for (var y = from; y <= to; y += 1) years.push(String(y));
    return years;
  }

  var ticket = 0;
  function renderArchive() {
    var mine = ++ticket;
    var q = state.q.trim();
    status.textContent = COPY.loading;
    resultsView.setAttribute('aria-busy', 'true');
    var tabMode = !archiveMode();
    loadPagefind().then(function (pf) {
      if (tabMode) return pf.search(null, { filters: { tab: state.topic }, sort: { rank: 'desc' } });
      var filters = { set: state.curated ? 'curated' : { any: ['curated', 'all'] } };
      var years = yearFilter();
      if (years) filters.year = { any: years };
      if (state.lang === 'other') filters.lang = { none: listedLangs };
      else if (state.lang) filters.lang = state.lang;
      var opts = { filters: filters };
      if (state.sort) opts.sort = state.sort === 'cites' ? { cites: 'desc' } : { date: 'desc' };
      else if (!q) opts.sort = { cites: 'desc' };
      return pf.search(q || null, opts);
    }).then(function (search) {
      if (mine !== ticket) return null;
      var total = search.results.length;
      var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      if (state.page > totalPages) state.page = totalPages;
      var start = (state.page - 1) * PAGE_SIZE;
      var results = search.results;
      // Relevance order: like Google Scholar, let citations lift the strongest text
      // matches. Only the top RERANK results are reordered; the rest keep Pagefind's order.
      var rerank = q && !state.sort ? Math.min(RERANK, total) : 0;
      var head = rerank ? Promise.all(results.slice(0, rerank).map(function (r) {
        return r.data().then(function (d) { return { r: r, d: d }; });
      })).then(function (pairs) {
        pairs.forEach(function (p) { p.s = p.r.score * (1 + Math.log10(1 + Number(p.d.meta.cites || 0)) / 3); });
        pairs.sort(function (a, b) { return b.s - a.s; });
        return pairs.map(function (p) { return p.d; });
      }) : Promise.resolve([]);
      return head.then(function (top) {
        var pageRows = [];
        for (var i = start; i < Math.min(start + PAGE_SIZE, total); i += 1) {
          pageRows.push(i < top.length ? Promise.resolve(top[i]) : results[i].data());
        }
        return Promise.all(pageRows);
      }).then(function (rows) { return { rows: rows, total: total }; });
    }).then(function (res) {
      if (!res || mine !== ticket) return;
      resultsList.replaceChildren.apply(resultsList, res.rows.map(resultItem));
      status.textContent = tabMode ? names[state.topic] : q ? COPY.results(q, res.total) : (state.curated ? COPY.curatedBrowse(res.total) : COPY.browse(res.total));
      empty.hidden = res.total > 0;
      renderPager(res.total);
      resultsView.removeAttribute('aria-busy');
      window.history.replaceState(null, '', pageUrl(state.page));
    }).catch(function () {
      if (mine !== ticket) return;
      status.textContent = COPY.failed;
      resultsList.replaceChildren();
      pager.hidden = true;
      resultsView.removeAttribute('aria-busy');
    });
  }

  function render() {
    // Topic tabs and search both list from the Pagefind index; the static list of
    // key papers in the HTML is the no-JavaScript fallback.
    curatedView.hidden = archiveMode();
    staticList.hidden = true;
    resultsView.hidden = false;
    renderTabs();
    renderArchive();
  }

  // ---- events
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    state.q = input.value;
    state.page = 1;
    render();
  });

  var typing = null;
  input.addEventListener('input', function () {
    clearTimeout(typing);
    typing = setTimeout(function () { state.q = input.value; state.page = 1; render(); }, 250);
  });
  input.addEventListener('focus', loadPagefind, { once: true });

  sortSel.addEventListener('change', function () { state.sort = sortSel.value; state.page = 1; render(); });
  yearSel.addEventListener('change', function () {
    range.hidden = yearSel.value !== 'custom';
    if (yearSel.value === 'custom') { fromIn.focus(); return; }
    state.from = yearSel.value ? Number(yearSel.value) : null;
    state.to = null;
    state.page = 1;
    render();
  });
  [fromIn, toIn].forEach(function (box) {
    box.addEventListener('change', function () {
      state.from = /^\d{4}$/.test(fromIn.value) ? Number(fromIn.value) : null;
      state.to = /^\d{4}$/.test(toIn.value) ? Number(toIn.value) : null;
      state.page = 1;
      render();
    });
  });
  langSel.addEventListener('change', function () { state.lang = langSel.value; state.page = 1; render(); });
  curatedBox.addEventListener('change', function () { state.curated = curatedBox.checked; state.page = 1; render(); });

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function (event) {
      event.preventDefault();
      state.topic = tab.getAttribute('data-arc-tab');
      state.page = 1;
      render();
    });
  });

  pager.addEventListener('click', function (event) {
    var link = event.target.closest('a[data-page]');
    if (!link) return;
    event.preventDefault();
    state.page = Number(link.dataset.page);
    renderArchive();
    root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  syncControls();
  render();
})();
