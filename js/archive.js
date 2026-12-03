(function () {
  var root = document.querySelector('[data-archive]');
  if (!root) return;

  var PAGE_SIZE = 20;
  var RERANK = 40;
  var MAX_EXPANSIONS = 4;
  var WHITEPAPERS = 'whitepapers';
  var isKo = document.documentElement.lang === 'ko';
  var number = new Intl.NumberFormat(isKo ? 'ko-KR' : 'en-US');
  var copy = isKo ? {
    previous: '이전', next: '다음', page: function (n) { return n + '페이지'; },
    results: function (q, n) { return '“' + q + '” 검색 결과 ' + number.format(n) + '건'; },
    browse: function (n) { return '문헌 검색 결과 ' + number.format(n) + '건'; },
    indexed: function (n) { return '색인 논문 ' + number.format(n) + '편'; },
    core: function (n) { return '핵심 문헌 ' + number.format(n) + '편'; },
    expansions: function (terms) { return terms + ' 포함'; },
    unclassified: '주제 미분류',
    cites: function (n) { return '인용 ' + number.format(n) + '회'; },
    relevance: '관련도순', defaultCites: '인용 많은 순 (기본)', whitepapers: '백서 모아보기',
    keywords: '주제어', oa: '공개 원문', loading: '검색 중…',
    failed: '검색 색인을 불러오지 못했습니다.', retry: '다시 시도'
  } : {
    previous: 'Previous', next: 'Next', page: function (n) { return 'Page ' + n; },
    results: function (q, n) { return number.format(n) + (n === 1 ? ' result' : ' results') + ' for “' + q + '”'; },
    browse: function (n) { return 'Search results: ' + number.format(n); },
    indexed: function (n) { return number.format(n) + (n === 1 ? ' indexed paper' : ' indexed papers'); },
    core: function (n) { return 'Key works · ' + number.format(n); },
    expansions: function (terms) { return 'Includes ' + terms; },
    unclassified: 'No topic assigned',
    cites: function (n) { return 'Cited by ' + number.format(n); },
    relevance: 'Relevance', defaultCites: 'Most cited (default)', whitepapers: 'Browse whitepapers',
    keywords: 'Topics', oa: 'Open-access full text', loading: 'Searching…',
    failed: 'The search index could not be loaded.', retry: 'Try again'
  };

  function get(name) { return root.querySelector('[data-arc-' + name + ']'); }

  var form = get('form');
  var input = get('q');
  var sort = get('sort');
  var years = get('years');
  var language = get('lang');
  var listedLanguages = Array.from(language.options, function (option) { return option.value; })
    .filter(function (value) { return value && value !== 'other'; });
  var range = get('range');
  var from = get('from');
  var to = get('to');
  var firstYear = Number(from.min);
  var lastYear = Number(to.max);
  var curatedOnly = get('curated');
  var filterCount = get('filter-count');
  var curatedView = get('curated-view');
  var curatedHeading = get('heading');
  var defaultHeading = curatedHeading.textContent;
  var curatedList = get('list');
  var curatedItems = Array.from(curatedList.querySelectorAll('.arc-item'));
  var curatedByUrl = new Map(curatedItems.map(function (item) { return [item.dataset.url, item]; }));
  var related = get('related');
  var relatedList = get('related-list');
  var tabLinks = Array.from(root.querySelectorAll('[data-arc-tab]'));
  var tabStrip = root.querySelector('.arc-tabs__row');
  var tabByTopic = new Map(tabLinks.map(function (tab) { return [tab.dataset.arcTab, tab]; }));
  var firstTopic = tabLinks[0].dataset.arcTab;
  var typeLink = get('type-link');
  var foundationsLink = get('foundations-link');
  var returnLink = get('return');
  var searchView = get('results-view');
  var search = { list: get('results'), status: get('status'), empty: get('empty'), pager: get('pagination') };
  var discovery = get('indexed');
  var indexSort = get('indexed-sort');
  var indexCount = get('indexed-count');
  var indexed = { list: get('indexed-list'), status: get('indexed-status'), pager: get('indexed-pager') };

  function year(value) {
    return /^\d{4}$/.test(value || '') && Number(value) >= firstYear && Number(value) <= lastYear
      ? Number(value) : null;
  }

  function browseState(topic) {
    return { topic: topic, search: false, q: '', sort: '', from: null, to: null, lang: '', curated: false,
      page: 1, indexOpen: false, indexSort: 'cites' };
  }

  function readState() {
    var params = new URLSearchParams(window.location.search);
    var topic = params.get('topic');
    var current = browseState(tabByTopic.has(topic) || topic === WHITEPAPERS ? topic : firstTopic);
    current.q = params.get('q') || '';
    current.sort = ['cites', 'date'].includes(params.get('sort')) ? params.get('sort') : '';
    current.from = year(params.get('from'));
    current.to = year(params.get('to'));
    var lang = params.get('lang');
    current.lang = lang === 'other' || listedLanguages.includes(lang) ? lang : '';
    current.curated = params.get('curated') === '1';
    current.search = Boolean(params.get('view') === 'search' || current.q.trim() || current.sort ||
      current.from || current.to || current.lang || current.curated);
    var page = Number(params.get('page'));
    current.page = Number.isSafeInteger(page) && page > 0 ? page : 1;
    current.indexOpen = !current.search && (params.get('indexed') === '1' || current.page > 1);
    current.indexSort = params.get('index-sort') === 'date' ? 'date' : 'cites';
    if (current.topic === WHITEPAPERS && !current.search) current.indexOpen = false;
    return current;
  }

  var state = readState();
  var typing;
  var request = 0;

  function pageUrl(page) {
    var url = new URL(window.location.href);
    ['topic', 'view', 'q', 'sort', 'from', 'to', 'lang', 'curated', 'indexed', 'index-sort', 'page']
      .forEach(function (key) { url.searchParams.delete(key); });
    url.searchParams.set('topic', state.topic);
    if (state.search) {
      url.searchParams.set('view', 'search');
      if (state.q.trim()) url.searchParams.set('q', state.q.trim());
      if (state.sort) url.searchParams.set('sort', state.sort);
      if (state.from) url.searchParams.set('from', String(state.from));
      if (state.to) url.searchParams.set('to', String(state.to));
      if (state.lang) url.searchParams.set('lang', state.lang);
      if (state.curated) url.searchParams.set('curated', '1');
    } else if (state.indexOpen) {
      url.searchParams.set('indexed', '1');
      if (state.indexSort !== 'cites') url.searchParams.set('index-sort', state.indexSort);
    }
    if (page > 1 && (state.search || state.indexOpen)) url.searchParams.set('page', String(page));
    return url.pathname + url.search;
  }

  function saveHistory(method) {
    var url = pageUrl(state.page);
    if (url !== window.location.pathname + window.location.search) window.history[method](null, '', url);
  }

  function syncControls() {
    input.value = state.q;
    sort.value = state.sort;
    syncSortLabel();
    var since = state.from && !state.to && years.querySelector('option[value="' + state.from + '"]');
    years.value = !state.from && !state.to ? '' : since ? String(state.from) : 'custom';
    range.hidden = years.value !== 'custom';
    from.value = state.from || '';
    to.value = state.to || '';
    language.value = state.lang;
    curatedOnly.checked = state.curated;
    updateFilterCount();
  }

  function syncSortLabel() {
    var hasQuery = Boolean(state.q.trim());
    sort.options[0].textContent = hasQuery ? copy.relevance : copy.defaultCites;
    sort.options[1].hidden = !hasQuery && sort.value !== 'cites';
  }

  function updateFilterCount() {
    var count = Number(Boolean(sort.value)) + Number(Boolean(years.value && years.value !== 'custom' ||
      years.value === 'custom' && (year(from.value) || year(to.value)))) + Number(Boolean(language.value));
    filterCount.hidden = !count;
    filterCount.textContent = String(count);
  }

  function make(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  }

  function pageTokens(current, total) {
    if (total <= 7) return Array.from({ length: total }, function (_, i) { return i + 1; });
    var pages = [1, total];
    for (var p = current - 1; p <= current + 1; p += 1) if (p > 1 && p < total) pages.push(p);
    pages.sort(function (a, b) { return a - b; });
    return pages.flatMap(function (p, i) { return i && p - pages[i - 1] > 1 ? ['…', p] : [p]; });
  }

  function pageLink(label, page, kind, current, disabled) {
    var node = make(disabled ? 'span' : 'a', 'crypto-news-list-pagination__link ' +
      'crypto-news-list-pagination__link--' + kind + (disabled ? ' is-disabled' : ''), label);
    if (disabled) { node.setAttribute('aria-disabled', 'true'); return node; }
    node.href = pageUrl(page);
    node.dataset.page = String(page);
    if (current) node.setAttribute('aria-current', 'page');
    else node.setAttribute('aria-label', copy.page(page));
    return node;
  }

  function renderPager(pager, total) {
    var totalPages = Math.ceil(total / PAGE_SIZE);
    pager.replaceChildren();
    pager.hidden = totalPages <= 1;
    if (pager.hidden) return;
    var pages = make('div', 'crypto-news-list-pagination__pages');
    pageTokens(state.page, totalPages).forEach(function (page) {
      if (page === '…') {
        var gap = make('span', 'crypto-news-list-pagination__ellipsis', '…');
        gap.setAttribute('aria-hidden', 'true');
        pages.appendChild(gap);
      } else {
        pages.appendChild(pageLink(String(page), page, 'number', page === state.page, false));
      }
    });
    pager.append(
      pageLink('← ' + copy.previous, state.page - 1, 'previous', false, state.page === 1),
      pages,
      pageLink(copy.next + ' →', state.page + 1, 'next', false, state.page === totalPages)
    );
  }

  function renderTabLinks() {
    tabLinks.concat(typeLink).forEach(function (tab) {
      var active = !state.search && (tab.dataset.arcTab || WHITEPAPERS) === state.topic;
      tab.classList.toggle('is-active', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
      if (tab.getAttribute('role') === 'tab') tab.setAttribute('aria-selected', String(active));
      if (!active || tab === typeLink || tabStrip.scrollWidth <= tabStrip.clientWidth) return;
      var tabRect = tab.getBoundingClientRect();
      var stripRect = tabStrip.getBoundingClientRect();
      if (tabRect.left < stripRect.left + 12) tabStrip.scrollLeft += tabRect.left - stripRect.left - 12;
      else if (tabRect.right > stripRect.right - 12) tabStrip.scrollLeft += tabRect.right - stripRect.right + 12;
    });
  }

  function sortCurated(items, chronological) {
    // Origins is a reading timeline; all other topics and whitepapers default to newest first.
    return items.sort(function (a, b) {
      return (Number(a.dataset.year) - Number(b.dataset.year)) * (chronological ? 1 : -1);
    });
  }

  function visibleCopy(item) {
    var card = item.cloneNode(true);
    card.hidden = false;
    return card;
  }

  function renderCurated() {
    var whitepapers = state.topic === WHITEPAPERS;
    foundationsLink.hidden = state.topic !== firstTopic;
    curatedHeading.textContent = whitepapers ? copy.whitepapers : defaultHeading;
    var cards = sortCurated(curatedItems.filter(function (item) {
      return whitepapers ? item.dataset.type === 'whitepaper' : item.dataset.topic === state.topic;
    }), state.topic === firstTopic);
    curatedList.replaceChildren.apply(curatedList, cards.map(visibleCopy));
    var secondary = whitepapers ? [] : sortCurated(curatedItems.filter(function (item) {
      return item.dataset.topic !== state.topic && (item.dataset.relatedTopics || '').split(' ').includes(state.topic);
    }), state.topic === firstTopic);
    related.hidden = !secondary.length;
    relatedList.replaceChildren.apply(relatedList, secondary.map(visibleCopy));
    var tab = tabByTopic.get(state.topic);
    var count = tab ? Number(tab.dataset.indexCount) : 0;
    discovery.hidden = !count;
    indexCount.textContent = copy.indexed(count);
    if (!count) state.indexOpen = false;
    discovery.open = state.indexOpen;
    indexSort.value = state.indexSort;
    if (state.indexOpen) renderResults(indexed, false);
  }

  var pagefindPromise;
  function loadPagefind() {
    if (!pagefindPromise) {
      pagefindPromise = import('/pagefind-archive/pagefind.js?v=20261203-archive9').catch(function (error) {
        pagefindPromise = null;
        throw error;
      });
    }
    return pagefindPromise;
  }

  function externalLink(url, label, className) {
    var link = make('a', className, label);
    try {
      var address = new URL(url);
      if (address.protocol === 'https:' || address.protocol === 'http:') {
        link.href = address.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
      }
    } catch (_) { /* The bibliographic text is still readable without a URL. */ }
    return make('span', className, label);
  }

  function resultItem(data) {
    var meta = data.meta;
    var known = curatedByUrl.get(data.url);
    if (known) return visibleCopy(known);
    var item = make('article', 'arc-item arc-item--found');
    item.appendChild(make('span', 'arc-item__year', meta.year));
    var body = make('div', 'arc-item__body');
    var heading = make('h3', 'arc-item__title');
    heading.appendChild(externalLink(data.url, meta.title));
    body.appendChild(heading);
    var byline = [meta.authors, meta.venue].filter(Boolean).join(' · ');
    if (byline) body.appendChild(make('p', 'arc-item__by', byline));
    if (meta.unclassified === '1') body.appendChild(make('span', 'arc-item__unclassified', copy.unclassified));
    if (meta.topics) body.appendChild(make('p', 'arc-item__topics', copy.keywords + ' · ' + meta.topics));
    var links = make('p', 'arc-item__links');
    if (meta.cites) links.appendChild(make('span', 'arc-item__cites', copy.cites(Number(meta.cites))));
    if (meta.oa) links.appendChild(externalLink(meta.oa, copy.oa, 'arc-item__oa'));
    if (links.childNodes.length) body.appendChild(links);
    item.appendChild(body);
    return item;
  }

  function searchOptions(q, set) {
    var filters = { set: set };
    if (state.from || state.to) {
      var start = state.from || firstYear;
      var end = state.to || lastYear;
      if (start > end) { var swap = start; start = end; end = swap; }
      filters.year = { any: Array.from({ length: end - start + 1 }, function (_, i) { return String(start + i); }) };
    }
    if (state.lang === 'other') filters.lang = { none: listedLanguages };
    else if (state.lang) filters.lang = state.lang;
    var options = { filters: filters };
    if (state.sort || !q) options.sort = { [state.sort || 'cites']: 'desc' };
    return options;
  }

  var synonymPromise;
  function loadSynonyms() {
    if (!synonymPromise) {
      synonymPromise = fetch('/js/archive-synonyms.json?v=20261203-archive4').then(function (response) {
        if (!response.ok) throw new Error('Could not load archive synonyms');
        return response.json();
      }).catch(function () {
        synonymPromise = null;
        return {};
      });
    }
    return synonymPromise;
  }

  async function expandQuery(query) {
    var expansion = { queries: [query], terms: [] };
    if (!/[가-힣]/.test(query)) return expansion;
    var synonyms = await loadSynonyms();
    var keys = Object.keys(synonyms).filter(function (key) {
      return key && Array.isArray(synonyms[key]) && synonyms[key].some(Boolean);
    }).sort(function (a, b) { return b.length - a.length; });
    if (!keys.length) return expansion;
    // Match whole dictionary phrases before shorter terms, once per part of the original query.
    var pattern = new RegExp(keys.map(function (key) {
      return key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('|'), 'g');
    var text = query.normalize('NFKC').replace(/\s+/g, ' ');
    var matches = Array.from(text.matchAll(pattern));
    if (!matches.length) return expansion;
    var variants = [{ query: '', terms: [] }];
    var start = 0;
    matches.forEach(function (match) {
      var before = text.slice(start, match.index);
      variants = variants.flatMap(function (variant) {
        return synonyms[match[0]].filter(Boolean).map(function (term) {
          return { query: variant.query + before + term, terms: variant.terms.concat(term) };
        });
      }).slice(0, MAX_EXPANSIONS);
      start = match.index + match[0].length;
    });
    variants.forEach(function (variant) {
      var alternative = variant.query + text.slice(start);
      if (expansion.queries.includes(alternative)) return;
      expansion.queries.push(alternative);
      expansion.terms.push.apply(expansion.terms, variant.terms);
    });
    expansion.terms = Array.from(new Set(expansion.terms));
    return expansion;
  }

  async function searchGroup(engine, queries, options) {
    var matches = await Promise.all(queries.map(function (query) {
      return engine.search(query || null, options);
    }));
    if (matches.length === 1) return matches[0].results;
    if (options.sort) {
      // The index provides one consistent order for the merged hits without fetching every record.
      var ids = new Set(matches.flatMap(function (match) {
        return match.results.map(function (result) { return result.id; });
      }));
      if (!ids.size) return [];
      var ordered = await engine.search(null, options);
      return ordered.results.filter(function (hit) { return ids.has(hit.id); });
    }
    var results = new Map();
    // Rankings from different queries are combined by position, with preference for the original.
    matches.forEach(function (match, source) {
      match.results.forEach(function (hit, rank) {
        var record = results.get(hit.id) || { hit: hit, score: 0 };
        record.score += (source === 0 ? 1.2 : 1) / (60 + rank);
        results.set(hit.id, record);
      });
    });
    return Array.from(results.values()).sort(function (a, b) { return b.score - a.score; })
      .map(function (record) { return record.hit; });
  }

  function normalizeSearchText(value) {
    return (value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  async function coreRows(hits, start, stop, queries) {
    if (start === stop || !queries) return pageRows(hits, start, stop);
    var terms = queries.map(normalizeSearchText).filter(Boolean);
    var ranked = await Promise.all(hits.map(async function (hit) {
      var data = await hit.data();
      var title = ' ' + normalizeSearchText(data.meta.title) + ' ';
      var aliases = (data.meta.aliases || '').split('|').map(normalizeSearchText);
      var keywords = (data.meta.keywords || '').split('|').map(normalizeSearchText);
      var priority = terms.some(function (term) {
        return title.includes(' ' + term + ' ') || aliases.includes(term);
      }) ? 2 : terms.some(function (term) { return keywords.includes(term); }) ? 1 : 0;
      return { data: data, priority: priority };
    }));
    return ranked.sort(function (a, b) { return b.priority - a.priority; })
      .slice(start, stop).map(function (row) { return row.data; });
  }

  async function pageRows(hits, start, stop, queries) {
    var ranked = [];
    if (queries && start < RERANK) {
      var terms = queries.map(normalizeSearchText).filter(Boolean);
      ranked = await Promise.all(hits.slice(0, RERANK).map(async function (hit) {
        var data = await hit.data();
        // Keep stemmed hits, but favor a direct title or topic match over a similar word.
        var direct = [data.meta.title, data.meta.topics].some(function (field) {
          var normalized = ' ' + normalizeSearchText(field) + ' ';
          return terms.some(function (term) { return normalized.includes(' ' + term + ' '); });
        });
        // Results merged from several queries already have a combined relevance order.
        var score = queries.length === 1 ? hit.score * (1 + Math.log10(1 + Number(data.meta.cites || 0)) / 3) : 0;
        return { data: data, direct: direct, score: score };
      }));
      ranked.sort(function (a, b) { return Number(b.direct) - Number(a.direct) || b.score - a.score; });
    }
    return Promise.all(hits.slice(start, stop).map(function (hit, i) {
      return ranked[start + i] ? ranked[start + i].data : hit.data();
    }));
  }

  function appendGroup(list, title, rows) {
    if (!rows.length) return;
    var group = make('section', 'arc-search-group');
    group.appendChild(make('h3', 'arc-search-group__title', title));
    var cards = make('div', 'arc-list');
    cards.append.apply(cards, rows.map(resultItem));
    group.appendChild(cards);
    list.appendChild(group);
  }

  async function renderResults(view, fullSearch, focusStatus) {
    var mine = ++request;
    var q = fullSearch ? state.q.trim() : '';
    var coreOptions = fullSearch ? searchOptions(q, 'curated') : null;
    var indexedOptions = fullSearch
      ? (state.curated ? null : searchOptions(q, 'all'))
      : { filters: { set: 'all', tab: state.topic }, sort: { [state.indexSort]: 'desc' } };
    var page = state.page;
    var useRelevance = Boolean(q && !state.sort);
    view.status.textContent = copy.loading;
    view.list.setAttribute('aria-busy', 'true');
    view.list.replaceChildren();
    view.pager.hidden = true;
    if (view.empty) view.empty.hidden = true;
    try {
      var resources = await Promise.all([loadPagefind(), expandQuery(q)]);
      if (mine !== request) return;
      var engine = resources[0];
      var expansion = resources[1];
      var groups = await Promise.all([coreOptions, indexedOptions].map(function (options) {
        return options ? searchGroup(engine, expansion.queries, options) : [];
      }));
      if (mine !== request) return;
      var coreCount = groups[0].length;
      var indexedCount = groups[1].length;
      var total = coreCount + indexedCount;
      state.page = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
      var start = (state.page - 1) * PAGE_SIZE;
      var stop = Math.min(start + PAGE_SIZE, total);
      var coreStart = Math.min(coreCount, start);
      var coreStop = Math.min(coreCount, stop);
      var indexStart = Math.max(0, start - coreCount);
      var indexStop = Math.max(0, stop - coreCount);
      var rows = await Promise.all([
        coreRows(groups[0], coreStart, coreStop, useRelevance ? expansion.queries : null),
        indexStart < indexStop
          ? pageRows(groups[1], indexStart, indexStop, useRelevance ? expansion.queries : null) : []
      ]);
      if (mine !== request) return;
      if (fullSearch && coreCount) {
        appendGroup(view.list, copy.core(coreCount), rows[0]);
        appendGroup(view.list, copy.indexed(indexedCount), rows[1]);
      } else {
        view.list.replaceChildren.apply(view.list, rows[1].map(resultItem));
      }
      view.status.textContent = fullSearch ? (q ? copy.results(q, total) : copy.browse(total)) : copy.indexed(total);
      if (expansion.terms.length) {
        view.status.appendChild(make('span', 'arc-results__expanded', copy.expansions(expansion.terms.join(', '))));
      }
      if (view.empty) view.empty.hidden = total > 0;
      renderPager(view.pager, total);
      if (state.page !== page) saveHistory('replaceState');
      if (focusStatus) view.status.focus();
    } catch (error) {
      if (mine !== request) return;
      view.status.textContent = copy.failed + ' ';
      var retry = make('button', 'arc-results__retry', copy.retry);
      retry.type = 'button';
      retry.addEventListener('click', function () { renderResults(view, fullSearch, true); });
      view.status.appendChild(retry);
    } finally {
      if (mine === request) view.list.removeAttribute('aria-busy');
    }
  }

  function render() {
    ++request;
    curatedView.hidden = state.search;
    searchView.hidden = !state.search;
    returnLink.href = '?topic=' + encodeURIComponent(state.topic);
    renderTabLinks();
    if (state.search) renderResults(search, true);
    else renderCurated();
  }

  function performSearch(history) {
    clearTimeout(typing);
    state.search = true;
    state.q = input.value;
    state.sort = sort.value;
    state.from = years.value === 'custom' ? year(from.value) : year(years.value);
    state.to = years.value === 'custom' ? year(to.value) : null;
    state.lang = language.value;
    state.curated = curatedOnly.checked;
    state.page = 1;
    syncSortLabel();
    saveHistory(history);
    updateFilterCount();
    render();
  }

  function ordinaryClick(event) {
    return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    performSearch('pushState');
  });
  input.addEventListener('input', function () {
    clearTimeout(typing);
    if (!state.search && !input.value.trim()) return;
    var history = state.search ? 'replaceState' : 'pushState';
    typing = setTimeout(function () { performSearch(history); }, 250);
  });
  [sort, years, from, to, language, curatedOnly].forEach(function (control) {
    control.addEventListener('change', function () {
      range.hidden = years.value !== 'custom';
      updateFilterCount();
      if (control === years && years.value === 'custom') { from.focus(); return; }
      if (state.search) performSearch('replaceState');
    });
  });

  root.addEventListener('click', function (event) {
    var link = event.target.closest('[data-arc-tab], [data-arc-topic-link], [data-arc-type-link], [data-arc-return]');
    if (!link || !ordinaryClick(event)) return;
    event.preventDefault();
    clearTimeout(typing);
    var sourceCard = link.matches('[data-arc-topic-link]') ? link.closest('.arc-item') : null;
    state = browseState(link.dataset.arcTab || link.dataset.arcTopicLink ||
      (link === typeLink ? WHITEPAPERS : state.topic));
    syncControls();
    saveHistory('pushState');
    render();
    if (sourceCard) {
      var matchingCard = Array.from(curatedView.querySelectorAll('.arc-item')).find(function (item) {
        return item.dataset.url === sourceCard.dataset.url;
      });
      if (matchingCard) {
        matchingCard.querySelector('.arc-item__title a').focus();
        return;
      }
    }
    if (!link.isConnected || link === returnLink) {
      var target = tabByTopic.get(state.topic) || typeLink;
      target.focus({ preventScroll: true });
    }
  });

  discovery.addEventListener('toggle', function () {
    if (state.search || discovery.hidden || discovery.open === state.indexOpen) return;
    state.indexOpen = discovery.open;
    state.page = 1;
    saveHistory('replaceState');
    if (state.indexOpen) renderResults(indexed, false);
    else ++request;
  });
  indexSort.addEventListener('change', function () {
    state.indexSort = indexSort.value;
    state.page = 1;
    saveHistory('replaceState');
    renderResults(indexed, false);
  });
  [search, indexed].forEach(function (view) {
    view.status.tabIndex = -1;
    view.pager.addEventListener('click', function (event) {
      var link = event.target.closest('a[data-page]');
      if (!link || !ordinaryClick(event)) return;
      event.preventDefault();
      state.page = Number(link.dataset.page);
      saveHistory('pushState');
      renderResults(view, view === search, true);
    });
  });
  window.addEventListener('popstate', function () {
    clearTimeout(typing);
    state = readState();
    syncControls();
    render();
  });
  window.addEventListener('resize', renderTabLinks);

  syncControls();
  render();
})();
