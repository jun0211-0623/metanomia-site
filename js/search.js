// Shared masthead and public role labels for the legacy profile and news templates.
// Existing author credits and the underlying profile records are retained.
(function () {
  var ko = document.documentElement.lang === 'ko';
  var description = document.querySelector('.footer__tagline');
  if (description && /연구 공동체|research community/.test(description.textContent)) {
    description.textContent = ko
      ? '메타노미아는 비트코인과 디지털 자산이 화폐와 금융, 나아가 사회의 질서를 어떻게 변화시키는지 연구하는 싱크탱크입니다.'
      : 'Metanomia is a think tank that studies how Bitcoin and digital assets are reshaping money, finance, and the broader social order.';
  }
  var url = location.pathname.replace(/\.html$|\/$/g, '').replace(/^\/ko\//, '/');
  var role = ko ? '연구책임자 · 원장' : 'Research Director · Director of Metanomia';
  if (url === '/members') {
    var link = document.querySelector('.person__profile[href$="/people/taemin-oh"]');
    var card = link && link.closest('.person');
    var label = card && card.querySelector('.person__role');
    if (label) label.textContent = role;
  }
  if (url !== '/people/taemin-oh') return;
  var heading = document.querySelector('.profile__role');
  if (heading) heading.textContent = role;
  document.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]').forEach(function (tag) {
    tag.content = tag.content.replace(/( · )(연구책임자|Academic Advisor)$/, '$1' + role);
  });
  document.querySelectorAll('.profile span').forEach(function (entry) {
    if (!/^(\(現\) 한양대학교 .*겸임교수|Current Adjunct Professor, .*Hanyang University)$/.test(entry.textContent)) return;
    entry.textContent = entry.textContent.replace(/^\(現\)/, '(前)').replace(/^Current /, 'Former ');
    var next = entry.nextElementSibling;
    if (next && next.tagName === 'SPAN' && /^(\(現\)|Current )/.test(next.textContent)) next.after(entry);
  });
})();

/* Metanomia site search — nav dropdown, client-side over search-index.json */
(function () {
  var nav = document.getElementById('siteNav') || document.querySelector('.nav');
  var navToggle = document.getElementById('navToggle');
  var languageMenuStateKey = 'metanomia:language-menu-open';

  if (nav && navToggle) {
    try {
      if (window.sessionStorage.getItem(languageMenuStateKey) === '1') {
        window.sessionStorage.removeItem(languageMenuStateKey);
        nav.classList.add('is-open');
        navToggle.setAttribute('aria-expanded', 'true');
      }
    } catch (error) {}

    var headerLanguageLink = nav.querySelector('.nav__lang');
    if (headerLanguageLink) {
      headerLanguageLink.addEventListener('click', function () {
        if (!nav.classList.contains('is-open')) return;
        try { window.sessionStorage.setItem(languageMenuStateKey, '1'); } catch (error) {}
      });
    }

    var drawerLanguageLinks = nav.querySelectorAll('.nav__drawer > .nav__drawer-link:last-child');
    Array.prototype.forEach.call(drawerLanguageLinks, function (link) {
      link.addEventListener('click', function () {
        try { window.sessionStorage.setItem(languageMenuStateKey, '1'); } catch (error) {}
      });
    });
  }

  // Shared publication and mobile search
  var isKo = document.documentElement.lang === 'ko';
  var lang = isKo ? 'ko' : 'en';
  var reportType = isKo ? '보고서' : 'Report';
  var paperType = isKo ? '논문' : 'Paper';
  var TEXT = isKo ? {
    button: '통합 검색', placeholder: '연구·간행물, 저자, 뉴스 검색', close: '닫기',
    hint: '검색어를 입력하세요.', empty: '검색 결과가 없습니다.', none: '검색 결과가 없습니다.',
    loading: '검색 자료를 불러오는 중입니다.', retry: '검색 자료를 불러오지 못했습니다. 다시 시도해 주세요.',
    newest: '(최신순)', oldest: '(오래된순)'
  } : {
    button: 'Search site', placeholder: 'Search publications, authors, news', close: 'Close',
    hint: 'Type to search.', empty: 'No results.', none: 'No reports match your search.',
    loading: 'Loading search results.', retry: 'Search data could not be loaded. Please try again.',
    newest: '(Newest)', oldest: '(Oldest)'
  };

  function normalize(value) {
    return String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function terms(value) { return normalize(value).split(' ').filter(Boolean); }
  function rank(row, query) {
    if (!query.length) return 0;
    var title = normalize(row.title);
    if (query.every(function (term) { return title.includes(term); })) return 0;
    var all = normalize([title, row.meta, row.sub, row.intro, row.keywords, row.type].join(' '));
    return query.every(function (term) { return all.includes(term); }) ? 1 : -1;
  }
  function byDate(a, b, order) {
    var left = String(a.published || '').replace(/-/g, '');
    var right = String(b.published || '').replace(/-/g, '');
    return (order === 'asc' ? 1 : -1) * (left < right ? -1 : left > right ? 1 : 0);
  }
  var pending;
  function rows() {
    if (!pending) {
      pending = fetch('/search-index.json', {cache:'no-cache'}).then(function (response) {
        if (!response.ok) throw new Error('Search index unavailable');
        return response.json();
      }).then(function (data) {
        return data.filter(function (row) { return row.lang === lang; });
      }).catch(function (err) { pending = null; throw err; });
    }
    return pending;
  }
  function make(tag, cls, text) {
    var element = document.createElement(tag);
    element.className = cls;
    if (text) element.textContent = text;
    return element;
  }

  // Keep catalog filtering usable, even if the server is momentarily offline.
  function catalogSearch() {
    var grid = document.querySelector('.cat-grid');
    var field = document.getElementById('catSearch');
    if (!grid || !field) return;
    var sort = document.getElementById('sortBtn');
    var cards = Array.from(grid.querySelectorAll('.cat-card')).map(function (card, position) {
      var title = card.querySelector('.cat-card__title');
      return {card:card, position:position, row:{
        title:title ? title.textContent : '', meta:card.textContent,
        intro:card.dataset.excerpt || '', published:card.dataset.published || card.dataset.date
      }};
    });
    var message = make('p', 'cat-noresults', TEXT.none);
    message.setAttribute('role', 'status');
    function apply() {
      var order = sort ? sort.dataset.order : 'desc';
      var query = terms(field.value);
      var visible = 0;
      cards.forEach(function (item) {
        item.match = rank(item.row, query);
        item.card.classList.toggle('is-hidden', item.match < 0);
        if (item.match >= 0) visible++;
      });
      cards.sort(function (a,b) {
        return a.match - b.match || byDate(a.row, b.row, order) || a.position - b.position;
      });
      cards.forEach(function (item) { grid.appendChild(item.card); });
      if (!visible) grid.appendChild(message); else message.remove();
    }
    if (sort) sort.addEventListener('click', function () {
      sort.dataset.order = sort.dataset.order === 'asc' ? 'desc' : 'asc';
      var label = sort.querySelector('.cat-filter__dir');
      if (label) label.textContent = sort.dataset.order === 'asc' ? TEXT.oldest : TEXT.newest;
      apply();
    });
    field.addEventListener('input', apply);
    field.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      apply();
      var first = grid.querySelector('.cat-card:not(.is-hidden)') || message;
      first.scrollIntoView({block:'start'});
    });
    apply();
    rows().then(function (data) {
      var mapped = new Map(data.map(function (item) { return [item.url, item]; }));
      cards.forEach(function (item) {
        var row = mapped.get(item.card.getAttribute('href'));
        if (row && row.type === reportType) item.row = row;
      });
      apply();
    }).catch(function () { /* The visible catalog is still searchable. */ });
  }
  catalogSearch();
  if (!nav) return;
  var drawer = nav.querySelector('.nav__drawer');
  var desktop = nav.querySelector('.nav__search');
  var mobile;
  if (drawer) {
    mobile = make('button', 'nav__drawer-search');
    mobile.type = 'button';
    var icon = desktop && desktop.querySelector('svg');
    if (icon) mobile.appendChild(icon.cloneNode(true));
    mobile.appendChild(document.createTextNode(TEXT.button));
    drawer.prepend(mobile);
  }
  var triggers = [desktop,mobile].filter(Boolean);
  if (!triggers.length) return;
  var panel = make('div','sitesearch');
  panel.id = 'siteSearchPanel';
  panel.hidden = true;
  panel.setAttribute('role','search');
  panel.setAttribute('aria-label',TEXT.button);
  var inner = make('div','container sitesearch__inner');
  var controls = make('div','sitesearch__controls');
  var input = make('input','sitesearch__input');
  input.type = 'search';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = TEXT.placeholder;
  input.setAttribute('aria-label',TEXT.placeholder);
  var dismiss = make('button','sitesearch__close',TEXT.close);
  dismiss.type = 'button';
  var results = make('div','sitesearch__results');
  results.setAttribute('aria-live','polite');
  controls.append(input,dismiss);
  inner.append(controls,results);
  panel.appendChild(inner);
  nav.appendChild(panel);

  var groups, loading = false, failed = false;
  function render() {
    var query = terms(input.value);
    results.replaceChildren();
    if (!query.length || !groups) {
      results.appendChild(make('p','sitesearch__msg',!query.length ? TEXT.hint : failed ? TEXT.retry : TEXT.loading));
      return;
    }
    groups.forEach(function (items) {
      var matches = items.map(function (row) { return {row:row,match:rank(row,query)}; })
        .filter(function (entry){ return entry.match >= 0; })
        .sort(function (a,b) { return a.match - b.match || byDate(a.row,b.row,'desc'); });
      if (!matches.length) return;
      var type = matches[0].row.type;
      results.appendChild(make('div','sitesearch__group',type));
      var limit = type === reportType ? matches.length : 12;
      matches.slice(0,limit).forEach(function (entry) {
        var row = entry.row;
        var link = make('a','sitesearch__item');
        link.href = row.url;
        link.appendChild(make('span','sitesearch__title',row.title));
        if (row.meta) link.appendChild(make('span','sitesearch__meta',row.meta));
        results.appendChild(link);
      });
    });
    if (!results.firstChild) results.appendChild(make('p','sitesearch__msg',TEXT.empty));
    results.scrollTop = 0;
  }
  function load() {
    if (loading || groups) return;
    loading = true;
    failed = false;
    rows().then(function (data) {
      var reports = data.filter(function (row) { return row.type === reportType; });
      var papers = data.filter(function (row) { return row.type === paperType; });
      var authorNames = new Set();
      reports.concat(papers).forEach(function (book) {
        if (book.profileName) authorNames.add(book.profileName);
        String(book.meta || '').split('·')[0].split(',').forEach(function (name) {
          authorNames.add(name.trim());
        });
      });
      var authors = data.filter(function (row) {
        return row.type === (isKo ? '사람' : 'People') && authorNames.has(row.title);
      }).map(function (row) { return Object.assign({},row,{type:isKo?'저자':'Author'}); });
      groups = [reports,papers,authors];
      loading = false;
      render();
    }).catch(function () { loading=false; failed=true; render(); });
    // An unavailable or slow news feed must never hold up a publication match.
    var manifest = isKo ? '/data/crypto-news.json' : '/data/crypto-news.en.json';
    Promise.all([rows(), fetch(manifest,{cache:'no-store'}).then(function (r) { return r.json(); })])
      .then(function (payload) {
        var news = payload[1].items.filter(function (item) { return item && item.slug && item.title; })
          .map(function (item) {
            return {type:isKo?'뉴스':'News', title:item.title, sub:item.content || '', meta:item.date_kst || '',
                    url:(isKo?'/ko':'')+'/crypto-news-'+encodeURIComponent(item.slug)};
          });
        groups.push(news);
        render();
      }).catch(function () { /* Retain publication and author matches. */ });
  }
  function close(restore) {
    if (panel.hidden) return;
    panel.hidden = true;
    input.value = '';
    triggers.forEach(function (t) { t.setAttribute('aria-expanded','false'); });
    var returnTo = desktop && desktop.offsetWidth ? desktop : navToggle;
    if (restore && returnTo) returnTo.focus();
  }
  function open() {
    nav.classList.remove('is-open');
    if (navToggle) navToggle.setAttribute('aria-expanded','false');
    triggers.forEach(function (t) { t.setAttribute('aria-expanded','true'); });
    panel.hidden = false;
    load();
    render();
    input.focus();
  }
  triggers.forEach(function (t) {
    t.setAttribute('aria-expanded','false');
    t.setAttribute('aria-controls',panel.id);
    t.addEventListener('click',function (e) {
      e.preventDefault();
      if (panel.hidden) open(); else close(true);
    });
  });
  input.addEventListener('input',render);
  input.addEventListener('keydown',function (event) {
    if (event.key!=='Enter' || event.isComposing || event.keyCode===229) return;
    var first = results.querySelector('.sitesearch__item');
    if (first) window.location.assign(first.getAttribute('href'));
  });
  dismiss.addEventListener('click',function () { close(true); });
  document.addEventListener('keydown',function (event) {
    if (event.key==='Escape' && !event.isComposing) close(true);
  });
  document.addEventListener('click',function (event) {
    if (!panel.contains(event.target) && !triggers.some(function (t) { return t.contains(event.target); })) close(false);
  });
})();
/* Keep the quantum-computing report title to two balanced lines. */
(function () {
  var titles = document.querySelectorAll('.quantum-report-title');
  if (!titles.length) return;

  function setText(title, compact) {
    var lines = title.querySelectorAll('.quantum-report-title__line');
    if (lines.length !== 2) return;
    lines[0].textContent = compact ? '비트코인은 양자컴퓨팅' : '비트코인은 양자컴퓨팅 시대에도';
    lines[1].textContent = compact ? '시대에도 살아남을 수 있는가' : '살아남을 수 있는가';
  }

  function fit(title) {
    title.style.fontSize = '';
    setText(title, false);
    var computed = window.getComputedStyle(title);
    var lineHeight = parseFloat(computed.lineHeight);
    if (!lineHeight) return;

    if (title.getBoundingClientRect().height > lineHeight * 2.35) {
      setText(title, true);
      computed = window.getComputedStyle(title);
      var fontSize = parseFloat(computed.fontSize);
      lineHeight = parseFloat(computed.lineHeight);
      var attempts = 0;
      while (title.getBoundingClientRect().height > lineHeight * 2.35 && fontSize > 16 && attempts < 6) {
        fontSize = Math.max(16, fontSize * 0.92);
        title.style.fontSize = fontSize + 'px';
        lineHeight = parseFloat(window.getComputedStyle(title).lineHeight);
        attempts += 1;
      }
    }
  }

  function fitAll() {
    Array.prototype.forEach.call(titles, fit);
  }

  var resizeTimer;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(fitAll, 80);
  });
  window.requestAnimationFrame(fitAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);
})();
