/* Metanomia Crypto News — one manifest powers the public list and detail pages. */
(function () {
  'use strict';

  var listRoot = document.querySelector('[data-crypto-news-list]');
  var listPaginationRoot = document.querySelector('[data-crypto-news-pagination]');
  var detailRoot = document.querySelector('[data-crypto-news-detail]');
  if (!listRoot && !detailRoot) return;

  var isKo = document.documentElement.lang === 'ko';

  var COPY = isKo ? {
    manifest: '/data/crypto-news.json',
    detailHref: '/ko/crypto-news-detail',
    titleSuffix: ' | 메타노미아 크립토 뉴스',
    count: function (n) { return '총 ' + n + '건'; },
    emptyTitle: '아직 게시된 뉴스가 없습니다.',
    emptyBody: '승인된 크립토 뉴스가 이곳에 순서대로 게시됩니다.',
    missingTitle: '뉴스를 찾을 수 없습니다.',
    missingBody: '목록으로 돌아가 다른 뉴스를 확인해 주세요.',
    failedTitle: '뉴스를 불러오지 못했습니다.',
    failedBody: '잠시 후 다시 시도해 주세요.',
    noSources: '출처 정보 준비 중',
    previousPage: '이전',
    nextPage: '다음',
    pageLabel: function (n) { return n + '페이지로 이동'; },
    previousNews: '이전 뉴스',
    nextNews: '다음 뉴스'
  } : {
    manifest: '/data/crypto-news.en.json',
    detailHref: '/crypto-news-detail',
    titleSuffix: ' | Metanomia Crypto News',
    count: function (n) { return n + (n === 1 ? ' item' : ' items'); },
    emptyTitle: 'No news published yet.',
    emptyBody: 'Approved crypto news will appear here in order.',
    missingTitle: 'This story could not be found.',
    missingBody: 'Head back to the list to read something else.',
    failedTitle: 'The news could not be loaded.',
    failedBody: 'Please try again in a moment.',
    noSources: 'Sources to follow',
    previousPage: 'Previous',
    nextPage: 'Next',
    pageLabel: function (n) { return 'Go to page ' + n; },
    previousNews: 'Previous News',
    nextNews: 'Next News'
  };

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

  var manifestUrl = COPY.manifest;
  var PAGE_SIZE = 20;
  var listItems = [];
  var artElement = document.getElementById('mn-news-art');
  var artwork = null;
  if (listRoot && artElement) {
    try { artwork = JSON.parse(artElement.textContent); }
    catch (_) { /* The text-only news list still works without illustrations. */ }
  }

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function itemKey(item) {
    return text(item.slug) || text(item.id);
  }

  function formatDate(value, longForm) {
    var match = text(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return text(value);
    if (longForm) {
      return isKo
        ? Number(match[1]) + '년 ' + Number(match[2]) + '월 ' + Number(match[3]) + '일'
        : MONTHS[Number(match[2]) - 1] + ' ' + Number(match[3]) + ', ' + match[1];
    }
    return match[1] + '.' + match[2] + '.' + match[3];
  }

  function excerpt(value, limit) {
    var clean = text(value).replace(/\s+/g, ' ');
    if (clean.length <= limit) return clean;
    return clean.slice(0, limit).replace(/\s+\S*$/, '') + '…';
  }

  function safeExternalUrl(value) {
    try {
      var url = new URL(value);
      return (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : '';
    } catch (error) {
      return '';
    }
  }

  function emptyState(root, title, message) {
    root.replaceChildren();
    var state = document.createElement('div');
    state.className = 'crypto-news-state';
    var heading = document.createElement('strong');
    heading.textContent = title;
    var copy = document.createElement('span');
    copy.textContent = message;
    state.append(heading, copy);
    root.appendChild(state);
  }

  function validItems(data) {
    if (!data || !Array.isArray(data.items)) return [];
    return data.items.filter(function (item) {
      return item && itemKey(item) && text(item.title) && text(item.content);
    }).sort(function (a, b) {
      var dateOrder = text(b.date_kst).localeCompare(text(a.date_kst));
      // The publisher stores same-day editorial order in both feeds. Only
      // archived editions keep the old slug ordering and detail links.
      return dateOrder || (text(a.date_kst) < '2026-12-29' ? itemKey(a).localeCompare(itemKey(b)) : 0);
    });
  }

  function loadManifest() {
    return fetch(manifestUrl, { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('manifest');
      return response.json();
    });
  }

  function requestedPage() {
    var value = new URLSearchParams(window.location.search).get('page');
    return /^\d+$/.test(value || '') && Number(value) > 0 ? Number(value) : 1;
  }

  function listPageUrl(page) {
    var url = new URL(window.location.href);
    if (page > 1) url.searchParams.set('page', String(page));
    else url.searchParams.delete('page');
    url.hash = '';
    return url.pathname + url.search;
  }

  function updateListLanguageLinks(page) {
    var counterpart = isKo ? '/crypto-news' : '/ko/crypto-news';
    var href = counterpart + (page > 1 ? '?page=' + page : '');
    document.querySelectorAll('.nav__lang, .nav__drawer-link[href="/crypto-news"], .nav__drawer-link[href="/ko/crypto-news"]')
      .forEach(function (link) {
        link.href = href;
      });
  }

  function paginationPages(currentPage, totalPages) {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, function (_, index) { return index + 1; });
    }
    var pages = [1, totalPages];
    for (var page = currentPage - 1; page <= currentPage + 1; page += 1) {
      if (page > 1 && page < totalPages) pages.push(page);
    }
    pages.sort(function (a, b) { return a - b; });
    var tokens = [];
    pages.forEach(function (page, index) {
      if (index && page - pages[index - 1] > 1) tokens.push('ellipsis-' + page);
      tokens.push(page);
    });
    return tokens;
  }

  function paginationLink(label, page, className, current) {
    var link = document.createElement('a');
    link.className = 'crypto-news-list-pagination__link ' + className;
    link.href = listPageUrl(page);
    link.dataset.page = String(page);
    link.textContent = label;
    if (current) link.setAttribute('aria-current', 'page');
    else link.setAttribute('aria-label', COPY.pageLabel(page));
    return link;
  }

  function paginationEdge(label, page, className, disabled) {
    if (!disabled) {
      var link = paginationLink(label, page, className, false);
      link.setAttribute('aria-label', label.replace(/[←→]/g, '').trim());
      return link;
    }
    var edge = document.createElement('span');
    edge.className = 'crypto-news-list-pagination__link ' + className + ' is-disabled';
    edge.setAttribute('aria-disabled', 'true');
    edge.textContent = label;
    return edge;
  }

  function renderListPagination(totalItems, page) {
    if (!listPaginationRoot) return;
    var totalPages = Math.ceil(totalItems / PAGE_SIZE);
    listPaginationRoot.replaceChildren();
    if (totalPages <= 1) {
      listPaginationRoot.hidden = true;
      return;
    }

    var pages = document.createElement('div');
    pages.className = 'crypto-news-list-pagination__pages';
    paginationPages(page, totalPages).forEach(function (token) {
      if (typeof token === 'string') {
        var ellipsis = document.createElement('span');
        ellipsis.className = 'crypto-news-list-pagination__ellipsis';
        ellipsis.setAttribute('aria-hidden', 'true');
        ellipsis.textContent = '…';
        pages.appendChild(ellipsis);
        return;
      }
      pages.appendChild(paginationLink(String(token), token, 'crypto-news-list-pagination__link--number', token === page));
    });

    listPaginationRoot.append(
      paginationEdge('← ' + COPY.previousPage, page - 1, 'crypto-news-list-pagination__link--previous', page === 1),
      pages,
      paginationEdge(COPY.nextPage + ' →', page + 1, 'crypto-news-list-pagination__link--next', page === totalPages)
    );
    listPaginationRoot.hidden = false;
  }

  function newsPart(tag, className, value) {
    var node = document.createElement(tag);
    node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function illustrate(link, item, role, time, copy, summary, arrow) {
    var art = artwork[itemKey(item)];
    var meta = newsPart('div', 'mn-news-meta');
    link.classList.add('mn-news-' + role);
    if (art && art.src) {
      var img = newsPart('img', 'mn-news-art');
      img.alt = art.alt;
      img.width = 1024;
      img.height = 1184;
      img.decoding = 'async';
      if (role === 'lead') img.fetchPriority = 'high';
      if (role === 'row') img.loading = 'lazy';
      img.src = role === 'lead' ? art.src : art.thumb || art.src;
      link.classList.add('mn-has-art');
      link.appendChild(img);
      if (art.topic) meta.appendChild(newsPart('span', 'mn-news-topic', art.topic));
    }
    meta.appendChild(time);
    copy.prepend(meta);
    if (role === 'lead') {
      // Keep the original wording. A single complete first sentence avoids
      // cutting off a short lede in the middle of an abbreviation or a quote.
      var paragraph = text(item.content).split(/\r?\n/)[0];
      if (typeof Intl.Segmenter === 'function') {
        var segmenter = new Intl.Segmenter(isKo ? 'ko' : 'en', { granularity: 'sentence' });
        var first = segmenter.segment(paragraph)[Symbol.iterator]().next().value;
        if (first) paragraph = first.segment.trim();
      }
      summary.textContent = paragraph;
      copy.appendChild(newsPart('span', 'mn-news-read', isKo ? '기사와 해석 읽기' : 'Read the story'));
    } else {
      summary.hidden = true;
    }
    link.appendChild(copy);
    if (role === 'row') link.appendChild(arrow);
  }

  function renderList(items, page) {
    var count = document.querySelector('[data-crypto-news-count]');
    if (count) count.textContent = COPY.count(items.length);
    if (!items.length) {
      emptyState(listRoot, COPY.emptyTitle, COPY.emptyBody);
      return;
    }

    var totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    var currentPage = Math.min(Math.max(page, 1), totalPages);
    var start = (currentPage - 1) * PAGE_SIZE;
    var fragment = document.createDocumentFragment();
    var featured = artwork && currentPage === 1 && items.length >= 4;
    var feature, stack;
    if (artwork) {
      var head = document.querySelector('.crypto-news-index__head');
      if (head) head.classList.toggle('mn-news-sr', !!featured);
      listRoot.classList.toggle('mn-news-first', !!featured);
    }
    if (featured) {
      feature = newsPart('div', 'mn-news-feature');
      stack = newsPart('div', 'mn-news-stack');
      fragment.appendChild(feature);
      if (items.length > 4) {
        var earlier = newsPart('div', 'mn-news-earlier');
        earlier.append(newsPart('h2', 'crypto-news-index__label', isKo ? '이전 뉴스' : 'Earlier news'),
          newsPart('span', 'crypto-news-index__count', COPY.count(items.length)));
        fragment.appendChild(earlier);
      }
    }
    items.slice(start, start + PAGE_SIZE).forEach(function (item, index) {
      var link = document.createElement('a');
      link.className = 'crypto-news-card';
      link.href = detailUrl(item);

      var time = document.createElement('time');
      time.className = 'crypto-news-card__date';
      time.dateTime = text(item.date_kst);
      time.textContent = formatDate(item.date_kst, false);

      var copy = document.createElement('div');
      var title = document.createElement('h2');
      title.className = 'crypto-news-card__title';
      var headline = text(item.title);
      if (artwork && isKo && headline.includes('·')) {
        // Keep short compound terms together so a new line never starts with a middle dot.
        headline.split(/([가-힣]+(?:·[가-힣]+)+)/).forEach(function (part, i) {
          title.append(i % 2 && part.length <= 8 ? newsPart('span', 'mn-news-term', part) : part);
        });
      } else {
        title.textContent = headline;
      }
      var summary = document.createElement('p');
      summary.className = 'crypto-news-card__excerpt';
      summary.textContent = excerpt(item.content, 180);
      copy.append(title, summary);

      var arrow = document.createElement('span');
      arrow.className = 'crypto-news-card__arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';

      if (artwork) {
        var role = !featured || index >= 4 ? 'row' : index === 0 ? 'lead' : 'side';
        illustrate(link, item, role, time, copy, summary, arrow);
        var parent = role === 'lead' ? feature : role === 'side' ? stack : fragment;
        parent.appendChild(link);
      } else {
        link.append(time, copy, arrow);
        fragment.appendChild(link);
      }
    });
    if (featured) feature.appendChild(stack);
    listRoot.replaceChildren(fragment);
    renderListPagination(items.length, currentPage);
    updateListLanguageLinks(currentPage);
  }

  function showListPage(page, updateHistory) {
    if (!listItems.length) return;
    var totalPages = Math.ceil(listItems.length / PAGE_SIZE);
    var currentPage = Math.min(Math.max(page, 1), totalPages);
    if (updateHistory) window.history.pushState({ page: currentPage }, '', listPageUrl(currentPage));
    renderList(listItems, currentPage);
    if (updateHistory) {
      var heading = document.getElementById('latestNews');
      if (heading) heading.scrollIntoView({ block: 'start' });
    }
  }

  function appendParagraphs(root, value) {
    var blocks = text(value).split(/\n\s*\n/).filter(Boolean);
    blocks.forEach(function (block) {
      var paragraph = document.createElement('p');
      paragraph.textContent = block;
      root.appendChild(paragraph);
    });
  }

  function updateMetadata(item) {
    var title = text(item.title) + COPY.titleSuffix;
    var description = excerpt(item.content, 155);
    document.title = title;

    var descriptionMeta = document.querySelector('meta[name=description]');
    if (descriptionMeta) descriptionMeta.content = description;
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = title;
    var ogDescription = document.querySelector('meta[property="og:description"]');
    if (ogDescription) ogDescription.content = description;
    var twitterTitle = document.querySelector('meta[name="twitter:title"]');
    if (twitterTitle) twitterTitle.content = title;
    var twitterDescription = document.querySelector('meta[name="twitter:description"]');
    if (twitterDescription) twitterDescription.content = description;
    var canonical = document.querySelector('link[rel=canonical]');
    if (canonical && window.location.protocol !== 'file:') {
      var articleUrl = window.location.origin + window.location.pathname + '?slug=' + encodeURIComponent(itemKey(item));
      canonical.href = articleUrl;
      var ogUrl = document.querySelector('meta[property="og:url"]');
      if (ogUrl) ogUrl.content = articleUrl;
    }
  }

  function detailUrl(item) {
    return (isKo ? '/ko/crypto-news-' : '/crypto-news-') + encodeURIComponent(itemKey(item));
  }

  function updateDetailLanguageLinks(slug) {
    var counterpart = isKo ? '/crypto-news-detail' : '/ko/crypto-news-detail';
    var href = counterpart + (slug ? '?slug=' + encodeURIComponent(slug) : '');
    document.querySelectorAll('.nav__lang, .nav__drawer-link[href*="crypto-news-detail"]')
      .forEach(function (link) {
        link.href = href;
      });
  }

  function renderDetailNavigation(items, currentIndex) {
    var previousLink = detailRoot.querySelector('[data-news-previous]');
    var nextLink = detailRoot.querySelector('[data-news-next]');

    function configure(link, item, titleSelector, label) {
      if (!link) return;
      if (!item) {
        link.hidden = true;
        link.removeAttribute('href');
        return;
      }
      var itemTitle = text(item.title);
      link.href = detailUrl(item);
      link.hidden = false;
      link.setAttribute('aria-label', label + ': ' + itemTitle);
      var title = link.querySelector(titleSelector);
      if (title) title.textContent = itemTitle;
    }

    // Items are newest first: previous moves to an older story, next to a newer one.
    configure(previousLink, items[currentIndex + 1], '[data-news-previous-title]', COPY.previousNews);
    configure(nextLink, items[currentIndex - 1], '[data-news-next-title]', COPY.nextNews);
  }

  function renderDetail(items) {
    var slug = new URLSearchParams(window.location.search).get('slug') || '';
    updateDetailLanguageLinks(slug);
    var item = items.find(function (candidate) { return itemKey(candidate) === slug; });
    if (!item) {
      emptyState(detailRoot, COPY.missingTitle, COPY.missingBody);
      return;
    }

    // Keep old shared links working while serving the article from its static URL.
    if (/\/(?:ko\/)?crypto-news-detail(?:\.html)?$/.test(window.location.pathname)) {
      window.location.replace(detailUrl(item));
      return;
    }

    updateMetadata(item);
    renderDetailNavigation(items, items.indexOf(item));
    var date = detailRoot.querySelector('[data-news-date]');
    var title = detailRoot.querySelector('[data-news-title]');
    var body = detailRoot.querySelector('[data-news-content]');
    var thought = detailRoot.querySelector('[data-news-thought]');
    var sources = detailRoot.querySelector('[data-news-sources]');

    date.dateTime = text(item.date_kst);
    date.textContent = formatDate(item.date_kst, true);
    title.textContent = text(item.title);
    body.replaceChildren();
    appendParagraphs(body, item.content);
    thought.textContent = text(item.metanomia_thought);
    sources.replaceChildren();

    var safeSources = Array.isArray(item.sources) ? item.sources.filter(function (source) {
      return source && text(source.title) && safeExternalUrl(source.url);
    }) : [];

    if (!safeSources.length) {
      var unavailable = document.createElement('li');
      unavailable.className = 'crypto-news-sources__empty';
      unavailable.textContent = COPY.noSources;
      sources.appendChild(unavailable);
      return;
    }

    safeSources.forEach(function (source) {
      var row = document.createElement('li');
      row.className = 'crypto-news-sources__item';
      var link = document.createElement('a');
      link.className = 'crypto-news-sources__link';
      link.href = safeExternalUrl(source.url);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = text(source.title);
      row.appendChild(link);
      sources.appendChild(row);
    });
  }

  loadManifest()
    .then(function (data) {
      var items = validItems(data);
      if (listRoot) {
        listItems = items;
        showListPage(requestedPage(), false);
      }
      if (detailRoot) renderDetail(items);
    })
    .catch(function () {
      var root = listRoot || detailRoot;
      emptyState(root, COPY.failedTitle, COPY.failedBody);
    });

  if (listPaginationRoot) {
    listPaginationRoot.addEventListener('click', function (event) {
      var link = event.target.closest('a[data-page]');
      if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      showListPage(Number(link.dataset.page), true);
    });
    window.addEventListener('popstate', function () {
      showListPage(requestedPage(), false);
    });
  }
})();
