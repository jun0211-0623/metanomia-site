/* The HTML is the no-script fallback. Only trusted, same-origin paths and plain
   text from the published catalogue and news feeds are applied to these slots. */
(() => {
  'use strict';
  const main = document.querySelector('#main-content');
  if (!main) return;
  const ko = document.documentElement.lang.toLowerCase().startsWith('ko');
  const root = ko ? '/ko' : '';
  const lang = (kr, en) => ko ? kr : en;
  const text = node => node?.textContent.trim() || '';
  const showDate = date => date.replaceAll('-', '.');
  const newest = (a, b) => b.date.localeCompare(a.date);
  const isDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date);
  const series = {
    OUTLOOK: '전망', FINDINGS: '규명', PERSPECTIVES: '관점',
    'POLICY & STRATEGY': '정책·전략', GUIDE: '가이드'
  };

  function path(value, prefix) {
    if (!value) return '';
    try {
      const url = new URL(value, location.origin);
      if (url.origin === location.origin && url.pathname.startsWith(prefix)) {
        return url.pathname + url.search;
      }
    } catch { /* Ignore malformed catalogue entries. */ }
    return '';
  }

  async function read(url, json = false) {
    const response = await fetch(url, { mode: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error('Unavailable home source');
    if (json) return response.json();
    return new DOMParser().parseFromString(await response.text(), 'text/html');
  }

  function readCard(card) {
    const title = card.querySelector('.cat-card__title, h2, h3');
    const image = card.querySelector('img');
    const seriesName = text(card.querySelector('.cat-card__tag, .rtype')) || card.dataset.type;
    return {
      date: card.dataset.published || card.dataset.date,
      title: title?.getAttribute('aria-label') || text(title),
      href: path(card.getAttribute('href'), root + '/articles/'),
      src: path(image?.getAttribute('src'), '/images/'),
      alt: image?.getAttribute('alt') || '',
      author: text(card.querySelector('.cat-card__authors, .meta span')),
      tag: card.dataset.type || (ko && series[seriesName]) || seriesName,
      excerpt: card.dataset.excerpt || ''
    };
  }

  function fill(node, report, lead) {
    const img = node.querySelector('img');
    img.alt = lead ? report.alt : '';
    img.src = report.src;
    node.querySelector('.meta span').textContent = report.author;
    const time = node.querySelector('.meta time');
    time.dateTime = report.date;
    time.textContent = showDate(report.date);
    if (lead) {
      const heading = node.querySelector('.featuretitle, h3 a');
      const preserve = path(heading.getAttribute('href'), root + '/articles/') === report.href;
      heading.textContent = report.title;
      node.querySelectorAll('.pic, h3 a, .actions .btn').forEach(a => { a.href = report.href; });
      node.querySelector('.pic').setAttribute('aria-label', report.title);
      node.querySelector('.label span').textContent = report.tag;
      if (!preserve) {
        const desc = node.querySelector('p');
        desc.textContent = report.excerpt;
        desc.hidden = !report.excerpt;
      }
    } else {
      node.href = report.href;
      node.dataset.date = report.date;
      node.dataset.type = report.tag;
      node.querySelector('.rtype').textContent = report.tag;
      node.querySelector('h3').textContent = report.title;
    }
    return node;
  }

  const hero = main.querySelector('.reportset .mainreport');
  const previous = main.querySelector('.reportset .prevset');
  const trigger = hero?.querySelector('[data-play], .preview');
  const dialog = document.getElementById('homeMovie');
  const player = dialog?.querySelector('video');
  let activeReport;
  let trailer;

  function openPreview(event) {
    if (!trailer || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const link = document.createElement('a');
    link.href = activeReport.href;
    const label = document.createElement('span');
    label.textContent = lang('보고서 읽기 ↗', 'Read report ↗');
    link.append(activeReport.title, label);
    dialog.querySelector('.caption').replaceChildren(link);
    player.setAttribute('aria-label', activeReport.title + lang(' 예고편', ' preview'));
    player.poster = activeReport.src;
    if (trailer.track) {
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.label = 'English';
      track.srclang = 'en';
      track.default = !ko;
      track.src = trailer.track;
      player.append(track);
    }
    player.src = trailer.src;
    dialog.showModal();
    if (player.textTracks.length) player.textTracks[0].mode = ko ? 'disabled' : 'showing';
    player.play().catch(() => { /* Native controls and a link to the article remain. */ });
  }

  if (trigger && player && dialog.showModal) {
    trigger.addEventListener('click', openPreview);
    dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      player.pause();
      player.removeAttribute('src');
      player.replaceChildren();
      player.load();
    });
  }

  async function preparePreview(report) {
    if (!trigger || !player || !dialog.showModal) return;
    activeReport = report;
    if (trigger.tagName === 'A') trigger.href = report.href + '#report-video';
    trigger.hidden = true;
    const doc = await read(report.href);
    const film = doc.querySelector('#report-video video');
    const src = path(film?.getAttribute('src') || film?.querySelector('source')?.getAttribute('src'), '/videos/');
    const track = path(film?.querySelector('track[srclang="en"]')?.getAttribute('src'), '/videos/');
    if (!src || (!ko && !track)) return;
    trailer = { src, track };
    const time = trigger.querySelector('time');
    if (time) {
      const sec = Math.round(Number(film.dataset.duration));
      time.hidden = !(sec > 0 && Number.isFinite(sec));
      if (!time.hidden) time.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    }
    trigger.setAttribute('aria-label', report.title + lang(' 예고편 재생', ' · Play preview'));
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.hidden = false;
  }

  async function refreshReports() {
    if (!hero || !previous) return;
    let latest = {
      href: path(hero.querySelector('.pic')?.getAttribute('href'), root + '/articles/'),
      title: text(hero.querySelector('h3')),
      src: hero.querySelector('img')?.getAttribute('src')
    };
    try {
      const doc = await read(root + '/publications');
      const cards = [...doc.querySelectorAll('a.cat-card, .librarygrid a.tile')];
      const seen = new Set();
      const reports = cards.map(readCard).filter(item => {
        if (!item.title || !item.href || !item.src || !isDate(item.date) || seen.has(item.href)) return false;
        seen.add(item.href);
        return true;
      }).sort(newest);
      if (reports.length < 4) return;
      const model = previous.querySelector('a.tile');
      const tiles = reports.slice(1, 4).map(item => fill(model.cloneNode(true), item, false));
      fill(hero, reports[0], true);
      previous.replaceChildren(...tiles);
      latest = reports[0];
    } finally {
      if (latest.href) preparePreview(latest).catch(() => { /* Keep the article link. */ });
    }
  }

  async function refreshNews() {
    const grid = main.querySelector('.newsgrid');
    if (!grid) return;
    const illustrated = new Set((grid.dataset.newsThumbs || '').split(','));
    const payload = await read(ko ? '/data/crypto-news.json' : '/data/crypto-news.en.json', true);
    const seen = new Set();
    const stories = payload.items.filter(item => {
      if (!item?.title || !isDate(item.date_kst) || !/^[\w-]+$/.test(item.slug || '') || seen.has(item.slug)) return false;
      seen.add(item.slug);
      return true;
    }).map(item => ({
      date: item.date_kst, title: item.title, slug: item.slug,
      href: root + '/crypto-news-' + item.slug,
      thought: String(item.metanomia_thought || '').trim()
    })).sort(newest).slice(0, 2);
    if (!stories.length) return;
    const model = grid.querySelector('a.story');
    const links = stories.map(item => {
      const link = model.cloneNode(true);
      link.href = item.href;
      const time = link.querySelector('time');
      time.dateTime = item.date;
      time.textContent = showDate(item.date);
      link.querySelector('h3').textContent = item.title;
      if (illustrated.has(item.slug)) {
        const pic = document.createElement('img');
        pic.alt = '';
        pic.loading = 'lazy';
        pic.decoding = 'async';
        pic.width = 224;
        pic.height = 259;
        pic.addEventListener('error', () => {
          pic.remove();
          link.classList.remove('has-news-art');
        }, { once: true });
        pic.src = '/images/share/generated/thumb-' + item.slug + '.webp';
        link.classList.add('has-news-art');
        link.prepend(pic);
      }
      return link;
    });
    const first = stories[0];
    const aside = grid.querySelector('aside');
    const more = aside.querySelector('a.textlink');
    if (path(more.getAttribute('href'), root + '/crypto-news-') !== first.href) {
      aside.hidden = !first.thought;
      more.href = first.href;
      const title = aside.querySelector('small');
      if (title) title.textContent = first.title;
      // Avoid splitting decimals, initials or common English abbreviations mid-sentence.
      const sentence = first.thought.match(ko ? /^.+?[.!?](?=\s|$)/ : /^.+?[a-z0-9)"’”][.!?](?=\s+[A-Z“"0-9]|$)/);
      aside.querySelector('p').textContent = sentence ? sentence[0] : first.thought;
    }
    grid.querySelector('.stories').replaceChildren(...links);
  }

  refreshReports().catch(() => { /* Keep the static reports when the feed is offline. */ });
  refreshNews().catch(() => { /* Keep the static stories when the feed is offline. */ });
})();
