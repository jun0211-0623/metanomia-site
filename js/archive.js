;(() => {
  'use strict'
  const $ = (sel) => document.querySelector(sel)
  const main = $('main.arc-b')
  if (!main || !$('#arc-config')) return
  const config = JSON.parse($('#arc-config').textContent)
  const { topics, years, languages: langlist, listedLanguages, synonyms } = config
  const lang = document.documentElement.lang,
    ko = lang === 'ko',
    N = 20,
    MAX_EXPANSIONS = 4
  const l = (a, b) => (ko ? a : b),
    n = (v) => v.toLocaleString('en-US')
  const esc = (s) =>
    String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const flat = (s) =>
    String(s || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const plain = (value) =>
    String(value || '')
      .replace(/<[^>]*>/g, '')
      .trim()
  const safe = (url) => /^https?:\/\/[^\s]+$/i.test(url || '')
  const scopeLabel = (x) => ({ all: l('전체', 'All'), core: l('선정 문헌', 'Selected'), ext: 'OpenAlex' })[x]
  const updated = new Intl.DateTimeFormat(ko ? 'ko-KR' : 'en-GB', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(config.updated))
  const names = () => new Intl.DisplayNames([lang], { type: 'language' })
  function languageName(code) {
    if (code === 'xx') return l('미상', 'Unknown')
    if (code === 'other') return l('기타 언어', 'Other languages')
    try {
      return names().of(code)
    } catch {
      return code
    }
  }
  const core = config.papers.map((p) => {
    const author = (p.cite || '').split(/ “| Regulation \(EU\) /)
    return {
      t: p.title,
      e: p.titleEn || '',
      a: plain(p.author || (author.length > 1 ? author[0].replace(/(?<!\b[A-Z])(?<!et al)\.$/, '') : '')),
      v: plain(p.venue || p.cite?.match(/<i>(.+?)<\/i>/)?.[1]),
      c: plain(p.cite),
      y: Number(p.year),
      l: p.language || 'en',
      p: p.topic,
      u: p.url,
      k: [...(p.keywords || []), ...(p.searchAliases || [])].join(' '),
      h: p.type === 'whitepaper',
      ko: plain(p.ko),
      en: plain(p.en),
    }
  })
  const limit = core.length
  const reading = [
    {
      id: 'https://bitcoin.org/bitcoin.pdf',
      slug: 'traceable-money',
      kind: 'citation',
      ko: {
        report: '추적 가능한 화폐',
        reason: '공개된 비트코인 거래 기록에서 주소의 주인을 어디까지 알아낼 수 있는가?',
      },
      en: {
        report: 'Traceable Money',
        reason: 'Bitcoin transactions are public. How can analysts tell who controls an address?',
      },
      tip: [
        '비트코인이 거래를 공개하면서도 사생활을 보호하려 한 방식은 백서 10절에서 확인할 수 있다.',
        'Section 10 explains how Bitcoin seeks to protect privacy while publishing transactions.',
      ],
      img: '/images/reports/jun2026-hero.webp',
    },
    {
      id: 'https://ethereum.org/en/whitepaper/',
      slug: 'where-is-ethereum-going',
      kind: 'citation',
      ko: {
        report: '2026년, 이더리움은 어디로 가고 있는가',
        reason: '누구나 계약을 만들 수 있게 설계한 이더리움은 어떻게 금융 플랫폼으로 자리 잡았는가?',
      },
      en: {
        report: 'Where Is Ethereum Headed in 2026?',
        reason: 'How did a platform designed to let anyone write contracts become a hub for finance?',
      },
      tip: [
        '이더리움이 결제를 넘어 어떤 규칙까지 코드로 구현하려 했는지 보여 주는 초기 설계안이다.',
        'This early proposal shows which rules Ethereum was designed to express beyond payments.',
      ],
      img: '/images/reports/jul1-2026-hero.webp',
    },
    {
      id: 'https://makerdao.com/whitepaper/White%20Paper%20-The%20Maker%20Protocol_%20MakerDAO%E2%80%99s%20Multi-Collateral%20Dai%20%28MCD%29%20System-FINAL-%20021720.pdf',
      slug: 'legibility-exit-and-staying',
      kind: 'citation',
      ko: {
        report: '가독성, 이탈, 그리고 머무름',
        reason: '다이의 담보 기준을 정한 MKR 보유자는 위기 때 어떤 손실을 떠안았는가?',
      },
      en: {
        report: 'Legibility, Exit, and Retention',
        reason: 'MKR holders set the rules for Dai collateral. What losses did they face in a crisis?',
      },
      tip: [
        '다이 발행에 필요한 담보와 위험을 누가 결정하는지 살펴볼 수 있다.',
        'The protocol describes who sets the rules for collateral and risk when Dai is issued.',
      ],
      img: '/images/reports/aug1-2026-hero.webp',
    },
    {
      id: 'https://lawreview.uchicago.edu/print-archive/taming-wildcat-stablecoins',
      slug: 'how-resistance-money-is-chosen',
      kind: 'topic',
      ko: {
        report: '저항의 화폐는 어떻게 선택되는가',
        reason: '발행사의 통제에도 아르헨티나 사람들이 달러 스테이블코인을 택한 이유는 무엇인가?',
      },
      en: {
        report: 'How Resistance Money Is Chosen',
        reason:
          'Why did people in Argentina choose dollar stablecoins despite the control their issuers retained?',
      },
      tip: [
        '오늘날의 스테이블코인과 19세기 미국 민간 은행권을 비교해 발행사를 어떻게 규제할지 묻는다.',
        'The authors compare stablecoins with nineteenth-century US banknotes to assess possible rules for issuers.',
      ],
      img: '/images/reports/jul2-2026-hero.webp',
    },
    {
      id: 'https://lightning.network/lightning-network-paper.pdf',
      slug: 'p2p-payments-and-crypto-cards',
      kind: 'topic',
      ko: {
        report: 'P2P 결제의 이상, 크립토 카드의 현실',
        reason: '결제가 빨라지고 수수료가 낮아져도 가맹점은 왜 카드망을 이용하는가?',
      },
      en: {
        report: 'The Ideal of P2P Payments, and the Reality of Crypto Cards',
        reason: 'Even with faster, cheaper payments, why do merchants still rely on card networks?',
      },
      tip: [
        '결제할 때마다 모든 거래를 블록체인에 기록하지 않아도 되는 원리를 설명한다.',
        'The paper explains how a payment channel can work without recording every payment on the blockchain.',
      ],
      img: '/images/reports/sep2-2026-hero.webp',
    },
    {
      id: 'https://doi.org/10.1186/s40854-022-00427-5',
      slug: 'tokenizing-gangnam-apartments',
      kind: 'topic',
      ko: {
        report: '토큰화',
        reason: '아파트 지분을 토큰으로 쪼개면 원할 때 제값에 팔 수 있는가?',
      },
      en: {
        report: 'Tokenizing Gangnam Apartments',
        reason:
          'If an apartment is split into tokens, can investors sell their shares at a fair price when they need to?',
      },
      tip: [
        '미국 임대주택 58곳의 사례를 통해 소유권을 쪼개는 일과 지분을 쉽게 사고파는 일이 어떻게 다른지 살펴볼 수 있다.',
        'Data from 58 US rental properties help distinguish fractional ownership from the ability to trade a share easily.',
      ],
      img: '/images/reports/apr2026-hero.webp',
    },
  ]
  const byURL = new Map(reading.map((r, i) => [r.id, i])),
    direct = reading.map((r) => core.findIndex((d) => d.u === r.id))
  const pair = (i) => reading[byURL.get(rows[i].u)]
  const labelTopic = (id) => topics.find((t) => t.id === id)?.[lang] || l('미분류', 'Unclassified')
  const link = (url, txt, cl = '') =>
    safe(url)
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="${cl}">${txt} <span aria-hidden="true">↗</span></a>`
      : ''
  const reportUrl = (x) => (ko ? '/ko' : '') + '/articles/' + x.slug
  const originReport = (x) => location.origin + reportUrl(x)
  const blank = () => ({
    q: '',
    scope: 'core',
    subject: '',
    field: '',
    year: '',
    from: '',
    to: '',
    language: '',
    wp: false,
    sort: '',
    page: 0,
    filters: false,
  })
  let s = readState(),
    rows = core.slice(),
    opened = -1,
    count = [limit, config.indexed],
    hits = [],
    variants = [],
    request = 0,
    failed = false
  const counterpart = $('#siteNav .nav__lang')
  const altPath = counterpart?.getAttribute('href') || (ko ? '/archive' : '/ko/archive')
  const languageLinks = Array.from(
    document.querySelectorAll('#siteNav .nav__lang, #siteNav .nav__drawer-link'),
  ).filter((e) => e.getAttribute('href') === altPath)
  function readState() {
    const p = new URLSearchParams(location.search),
      v = blank()
    const pick = (key, a) => (a.includes(p.get(key)) ? p.get(key) : '')
    v.q = (p.get('q') || '').trim().slice(0, 400)
    v.subject = pick('topic', [...topics.map((t) => t.id), 'other'])
    v.field = pick('field', ['a', 't', 'v', 'k'])
    v.wp = p.get('topic') === 'whitepapers' || p.get('wp') === '1'
    v.year = pick('year', years.map(String))
    if (!v.year) {
      for (const k of ['from', 'to']) if (/^\d{4}$/.test(p.get(k))) v[k] = p.get(k)
      if (v.from && v.to && v.from > v.to) [v.from, v.to] = [v.to, v.from]
    }
    v.language = pick('lang', [...langlist, 'other'])
    v.page = Math.max(0, Math.min(config.total, Number.parseInt(p.get('page'), 10) || 1) - 1)
    const sort = pick('sort', ['cites', 'date', 'old', 'new'])
    v.sort = sort === 'date' ? 'new' : sort
    const searching = Boolean(
      v.q || sort || v.from || v.to || v.year || v.language || p.get('view') === 'search',
    )
    v.scope =
      pick('scope', ['ext', 'core', 'all']) ||
      (p.get('indexed') === '1' || (!searching && v.page) ? 'ext' : searching ? 'all' : 'core')
    if (v.wp || p.get('curated') === '1') v.scope = 'core'
    if (v.scope === 'ext' && p.get('index-sort') === 'date') v.sort = 'new'
    return v
  }
  function sync(method) {
    const params = new URLSearchParams(location.search)
    for (const k of [
      'scope',
      'curated',
      'wp',
      'q',
      'field',
      'topic',
      'year',
      'from',
      'to',
      'lang',
      'page',
      'sort',
      'index-sort',
      'view',
      'indexed',
    ])
      params.delete(k)
    if (s.scope !== 'core' || s.q || s.sort || s.year || s.from || s.to || s.language || s.page)
      params.set('scope', s.scope)
    for (const [k, v] of Object.entries({
      q: s.q,
      topic: s.subject,
      lang: s.language,
      field: s.field,
      wp: s.wp ? '1' : '',
      year: s.year,
      from: s.from,
      to: s.to,
      sort: s.sort,
      page: s.page ? s.page + 1 : '',
    }))
      if (v) params.set(k, v)
    const suffix = params.size ? '?' + params : ''
    const target = location.pathname + suffix
    if (method && target !== location.pathname + location.search) history[method](null, '', target)
    for (const a of languageLinks) a.href = altPath + suffix
  }
  function permitted(year, code, topic) {
    return (
      (!s.subject || topic === s.subject) &&
      (!s.year || year === Number(s.year)) &&
      (!s.from || year >= +s.from) &&
      (!s.to || year <= +s.to) &&
      (!s.language || (s.language === 'other' ? !listedLanguages.includes(code) : code === s.language))
    )
  }
  function selectCore(terms) {
    const results = []
    for (const [i, r] of core.entries()) {
      if ((s.wp && !r.h) || !permitted(r.y, r.l, r.p)) continue
      const raw = flat(
        s.field
          ? s.field === 't'
            ? r.t + ' ' + r.e
            : r[s.field]
          : [r.t, r.e, r.a, r.v, r.k, r.c, r.ko, r.en].join(' '),
      )
      if (
        !terms.length ||
        terms.some((q) => raw.includes(q) || (!s.field && q.split(' ').every((t) => raw.includes(t))))
      )
        results.push(i)
    }
    const score = (i) => (pair(i) ? byURL.get(core[i].u) : reading.length + i)
    results.sort((a, b) =>
      s.sort === 'old' || s.sort === 'new'
        ? (s.sort === 'old' ? 1 : -1) * (core[a].y - core[b].y)
        : score(a) - score(b),
    )
    return results
  }
  // Pagefind supplies general searches and browsing. Only fetch the visible records.
  let pagefindPromise
  function pagefind() {
    return (pagefindPromise ??= import('/pagefind-archive/pagefind.js?v=20261228b').catch((e) => {
      pagefindPromise = null
      throw e
    }))
  }
  const noRecords = { length: 0, get: async () => [] }
  async function general(queries) {
    const filters = { set: 'all' }
    if (s.subject) filters.tab = s.subject
    if (s.year) filters.year = s.year
    if (s.from || s.to) {
      const eligible = years.filter((y) => (!s.from || y >= +s.from) && (!s.to || y <= +s.to))
      if (!eligible.length) return noRecords
      filters.year = { any: eligible.map(String) }
    }
    if (s.language) filters.lang = s.language === 'other' ? { none: listedLanguages } : s.language
    const options = { filters }
    if (s.sort || !s.q)
      options.sort =
        s.sort === 'old' ? { date: 'asc' } : s.sort === 'new' ? { date: 'desc' } : { cites: 'desc' }
    const found = await searchGroup(await pagefind(), queries, options)
    return {
      length: found.length,
      get: async (start, stop) =>
        Promise.all(
          found.slice(start, stop).map(async (hit) => {
            const { url, meta: m } = await hit.data()
            return {
              u: url,
              t: m.title,
              y: Number(m.year),
              p: m.tab || 'other',
              l: m.lang || 'xx',
              a: plain(m.authors),
              v: plain(m.venue),
              o: m.oa || '',
              cites: Number(m.cites || 0),
            }
          }),
        ),
    }
  }
  // Field searches use one compact column and filter table produced by the same build.
  const files = new Map()
  function dataFile(name) {
    if (!files.has(name)) {
      const file = fetch('/pagefind-archive/' + name + '.json', {
        cache: name === 'fields' ? 'no-cache' : 'default',
      })
        .then((r) => {
          if (!r.ok) throw new Error('Archive data ' + r.status)
          return r.json()
        })
        .catch((e) => {
          files.delete(name)
          throw e
        })
      files.set(name, file)
      if (files.size > 42) files.delete(files.keys().next().value)
    }
    return files.get(name)
  }
  async function fieldSearch(terms) {
    const { field, sort } = s,
      manifest = await dataFile('fields')
    const { id, block, count: size } = manifest
    if (!/^[a-f0-9]{16}$/.test(id) || block <= 0) throw new Error('Invalid fields index')
    const [col, meta] = await Promise.all([dataFile(id + '-' + field), dataFile(id + '-meta')])
    if (meta.length !== size || col.length !== size) throw new Error('Incomplete fields index')
    const matches = []
    meta.forEach(([y, code, topic], i) => {
      if (!permitted(y, code, topic)) return
      const value = flat(col[i])
      if (terms.some((t) => value.includes(t))) matches.push(i)
    })
    matches.sort((a, b) =>
      sort === 'new' || sort === 'old'
        ? (sort === 'new' ? -1 : 1) * (meta[a][0] - meta[b][0])
        : meta[b][3] - meta[a][3],
    )
    return {
      length: matches.length,
      get: (start, stop) =>
        Promise.all(
          matches.slice(start, stop).map(async (i) => {
            const result = (await dataFile(id + '-rows-' + Math.floor(i / block)))[i % block]
            if (!result || result[field] !== col[i]) throw new Error('Archive record mismatch')
            return result
          }),
        ),
    }
  }

  function expandQuery(query) {
    var expansion = { queries: [query], terms: [] }
    if (!/[가-힣]/.test(query)) return expansion

    var keys = Object.keys(synonyms)
      .filter(function (key) {
        return key && Array.isArray(synonyms[key]) && synonyms[key].some(Boolean)
      })
      .sort(function (a, b) {
        return b.length - a.length
      })
    if (!keys.length) return expansion
    // Match whole dictionary phrases before shorter terms, once per part of the original query.
    var pattern = new RegExp(
      keys
        .map(function (key) {
          return key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        })
        .join('|'),
      'g',
    )
    var text = query.normalize('NFKC').replace(/\s+/g, ' ')
    var matches = Array.from(text.matchAll(pattern))
    if (!matches.length) return expansion
    var variants = [{ query: '', terms: [] }]
    var start = 0
    matches.forEach(function (match) {
      var before = text.slice(start, match.index)
      variants = variants
        .flatMap(function (variant) {
          return synonyms[match[0]].filter(Boolean).map(function (term) {
            return { query: variant.query + before + term, terms: variant.terms.concat(term) }
          })
        })
        .slice(0, MAX_EXPANSIONS)
      start = match.index + match[0].length
    })
    variants.forEach(function (variant) {
      var alternative = variant.query + text.slice(start)
      if (expansion.queries.includes(alternative)) return
      expansion.queries.push(alternative)
      expansion.terms.push.apply(expansion.terms, variant.terms)
    })
    expansion.terms = Array.from(new Set(expansion.terms))
    return expansion
  }

  async function searchGroup(engine, queries, options) {
    var matches = await Promise.all(
      queries.map(function (query) {
        return engine.search(query || null, options)
      }),
    )
    if (matches.length === 1) return matches[0].results
    if (options.sort) {
      // The index provides one consistent order for the merged hits without fetching every record.
      var ids = new Set(
        matches.flatMap(function (match) {
          return match.results.map(function (result) {
            return result.id
          })
        }),
      )
      if (!ids.size) return []
      var ordered = await engine.search(null, options)
      return ordered.results.filter(function (hit) {
        return ids.has(hit.id)
      })
    }
    var results = new Map()
    // Rankings from different queries are combined by position, with preference for the original.
    matches.forEach(function (match, source) {
      match.results.forEach(function (hit, rank) {
        var record = results.get(hit.id) || { hit: hit, score: 0 }
        record.score += (source === 0 ? 1.2 : 1) / (60 + rank)
        results.set(hit.id, record)
      })
    })
    return Array.from(results.values())
      .sort(function (a, b) {
        return b.score - a.score
      })
      .map(function (record) {
        return record.hit
      })
  }

  const icon = (k, w = 19) =>
    `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="${{ go: 'M3 12h17m-7-7 7 7-7 7', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7', back: 'M21 12H4m7-7-7 7 7 7', find: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6', copy: 'M8 8h12v13H8zM16 5V3H4v13h2', filter: 'M2 7h5m5 0h10M7 5h5v4H7zM2 17h11m5 0h4m-9-2h5v4h-5z', reset: 'M4 3v6h6M4 9a8.3 8.3 0 1 1 0 6', close: 'm5 5 14 14M19 5 5 19' }[k]}"/></svg>`
  function libraryGlyph(type) {
    return `<svg class="glyph" aria-hidden="true" viewBox="0 0 90 84" stroke="#171a16" stroke-width="2.2" fill="none" stroke-linejoin="round">${
      type === 'core'
        ? `<path fill="#171a16" d="M12 26 48 10l29 12v38L42 76 12 63Z"/><path fill="white" d="M12 20 48 5l29 12v37L42 70 12 57Z"/><path fill="#c8ff34" d="M12 20 48 5l29 12-35 16Z"/><path d="M42 33v37M12 49l30 13 35-16M12 41l30 13 35-16M12 33l30 13 35-16"/><path fill="#171a16" d="m34 11 30 12v19l-5-2-6 7V28L23 16Z"/>`
        : `<path fill="#fff" d="M12 62 43 44l33 16-32 18Z"/><path fill="#afc6ff" d="M12 46 43 28l33 16-32 18Z"/><path fill="white" d="M12 30 43 12l33 16-32 18Z"/><path d="M13 29 43 12 74 28 44 46Z"/><path d="M44 46v31M13 29v33M75 27v33" stroke-dasharray="3 4"/>${[
            [13, 29],
            [43, 12],
            [75, 28],
            [44, 46],
          ]
            .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#131612"/>`)
            .join('')}`
    }</svg>`
  }
  function select(name, items, cl = '') {
    return `<select class="${cl}" data-change="${name}" aria-label="${items[0][1]}">${items.map(([val, label]) => `<option value="${esc(val)}" ${String(s[name]) === String(val) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`
  }
  const optTopics = () => [
    ['', l('전체 주제', 'All topics')],
    ...topics.map((x) => [x.id, x[lang]]),
    ...(s.scope === 'core' ? [] : [['other', labelTopic('other')]]),
  ]
  function search() {
    return `<form id="find">${select('field', [
      ['', l('통합', 'All fields')],
      ['t', l('제목', 'Title')],
      ['a', l('저자', 'Author')],
      ['v', l('학술지', 'Journal')],
      ['k', l('주제어', 'Keyword')],
    ])}<input id="q" data-arc-q maxlength="400" aria-label="${l('문헌 검색', 'Search archive')}" autocomplete="off" type="search" value="${esc(s.q)}" placeholder="${s.field ? { t: l('문헌 제목', 'Title'), a: l('저자 이름', 'Author name'), v: l('학술지 이름', 'Journal name'), k: l('주제어', 'Keyword') }[s.field] : innerWidth < 510 ? l('제목, 저자, 주제어', 'Title, author, topic') : l('제목, 저자, 학술지, 주제어', 'Title, author, journal, keyword')}"><button type="submit" aria-label="${l('검색', 'Search')}">${icon('find', 23)}<span>${l('검색', 'Search')}</span></button></form>`
  }
  const wpBtn = () =>
    `<button data-btn="wp" aria-pressed="${s.wp}" class="wp">${l('백서 모아보기', 'Whitepapers')}${s.wp ? ' ×' : ''}</button>`
  function scopes() {
    let labels = {
      all: l('전체 자료', 'All records'),
      core: l('메타노미아 선정 문헌', 'Metanomia selections'),
      ext: l('OpenAlex 색인', 'OpenAlex index'),
    }
    return `<div class="shelves">${['core', 'ext'].map((x, i) => `<button data-scope="${x}" aria-pressed="${s.scope === x}" class="sType ${x}"><span class="family">${labels[x]}</span><b>${n(i ? config.indexed : limit)}<small>${l(i ? '건' : '편', '')}</small></b><span class="blurb">${i ? l('외부 학술 자료의 서지정보와 원문 링크', 'Scholarly records and links to sources') : l('연구진이 고른 논문·백서·법령과 해설', 'Papers, whitepapers and laws with reading notes')}</span>${libraryGlyph(x)}</button>`).join('')}</div>`
  }
  function options() {
    return `<div class="options">${select('year', [['', l('전체 연도', 'All years')], ...years.map((y) => [y, y])])}${select('language', [['', l('문헌 언어', 'Source language')], ...[...new Set(['ko', 'en', ...langlist, 'other'])].map((x) => [x, languageName(x)])])}${wpBtn()}<button data-btn="reset" class="undo">${icon('reset', 16)}${l('초기화', 'Reset')}</button></div>`
  }
  function filterBar() {
    return `<div class="filters">${select('subject', optTopics(), 'subject')}<div class="extra">${options()}</div><button class="toggle" data-btn="filters" aria-expanded="${s.filters}">${icon('filter', 18)} ${l('상세 필터', 'Filters')}${s.year || s.language || s.wp ? ' •' : ''}</button><button class="entire" data-scope="all" aria-pressed="${s.scope === 'all'}">${l('두 범위 모두', 'Both sets')} <b>${n(config.total)}</b></button></div>${s.filters ? `<div class="miniOpt">${options()}</div>` : ''}`
  }
  function relation(x) {
    return x.kind === 'citation'
      ? l('이 문헌을 인용한 보고서', 'Report citing this work')
      : l('같은 주제의 보고서', 'Report on a related topic')
  }
  const source = (i) => (i < limit ? l('선정 문헌', 'Selected') : 'OpenAlex')
  function row(i) {
    const r = rows[i],
      x = pair(i),
      open = opened === i,
      core = i < limit
    const ua = l('저자 미상', 'Author unavailable'),
      title = lang === 'en' && r.e ? r.e : r.t
    const by = [r.a || ua, r.v].filter(Boolean)
    return `<article class="entry ${core ? 'chosen' : 'indexed'} ${open ? 'expanded' : ''}" id="work${i}"><div class="rowHead">
 <div class="rowMeta"><span class="label">${source(i)}</span><span>${r.y || '—'}</span><span>${labelTopic(r.p)}</span>${r.h ? `<span>${l('백서', 'Whitepaper')}</span>` : ''}</div>
 <div class="bodyText"><h3><button class="firstTitle" data-show="${i}" aria-expanded="${open}" aria-controls="detail${i}" lang="${lang === 'en' && r.e ? 'en' : esc(r.l) || 'en'}">${esc(title)}</button></h3><p class="by">${by.map(esc).join('　·　')}</p></div>
 <div class="tools">${link(r.u, r.u.includes('doi.org/') ? 'DOI' : /\.pdf(?:$|\?)/i.test(r.u) || r.h ? l('원문', 'Source') : l('출처', 'Source'), 'original')}<button class="op" data-show="${i}" aria-label="${esc(title)} ${l('상세', 'Details')}" aria-expanded="${open}" aria-controls="detail${i}">${icon(open ? 'up' : 'down', 21)}</button></div></div>
 <div class="detail" id="detail${i}" ${open ? '' : 'hidden'}>${
   open
     ? `<div class="expandedText">${x ? `<h4>${l('왜 읽을까', 'Why read this?')}</h4><p>${x.tip[+!ko]}</p>` : ''}${core ? `<h4>${l('문헌 해설', 'Reading note')}</h4><p>${esc(r[lang])}</p>` : `<h4>${l('색인 정보', 'Index record')}</h4><p>${esc([r.v, r.l?.toUpperCase(), r.y, Number.isFinite(r.cites) ? l('인용 ', 'Citations ') + n(r.cites) : ''].filter(Boolean).join(' · '))}</p><p class="url">${esc(r.u)}</p>`}
 <div class="cites">${r.o && r.o !== r.u ? link(r.o, l('공개 원문', 'Open access'), 'oa') : ''}<button data-copy="${i}">${icon('copy', 16)}${l('서지정보 복사', 'Copy reference')}</button>${r.a ? `<button data-author="${i}">${l('이 저자로 검색', 'Find by author')}</button>` : ''}${!core && r.o === r.u ? link(r.u, l('공개 원문', 'Open access'), 'oa') : ''}</div></div>
 ${x ? `<div class="pair"><span>${relation(x)}</span><button data-report="${byURL.get(r.u)}">${x[lang].report} ${icon('go', 19)}</button><p>${x[lang].reason}</p>${link(originReport(x), l('보고서 열기', 'Read report'))}</div>` : ''}`
     : ''
 }</div></article>`
  }
  function matches() {
    const alt = s.scope === 'core' ? count[1] : count[0],
      to = s.scope === 'core' ? 'ext' : 'core',
      isSearch = s.q || s.subject || s.year || s.language || s.wp || s.from || s.to
    const note =
      s.subject && s.scope !== 'core'
        ? `<p class="caution">${l('OpenAlex 주제는 자동 분류됩니다. 빠진 자료는 전체 주제에서 검색해 보세요.', 'OpenAlex topics are assigned automatically. Search all topics for wider coverage.')}</p>`
        : ''
    const chips = [
      s.q && '“' + s.q + '”',
      s.subject && labelTopic(s.subject),
      s.year,
      s.language && languageName(s.language),
      (s.from || s.to) && [s.from, s.to].join('–'),
      s.wp && l('백서', 'Whitepapers'),
    ].filter(Boolean)
    let pages = Math.ceil(hits.length / N)
    let begin = Math.max(0, Math.min(s.page - 2, pages - 5))
    let inner = hits
      .slice(s.page * N, s.page * N + N)
      .map(row)
      .join('')
    return `<section id="list" tabindex="-1"><div class="resultTop"><h2 aria-live="polite"><i></i>${s.scope === 'all' ? l('전체 자료', 'All records') : scopeLabel(s.scope)} <strong>${n(hits.length)}${l(s.scope === 'core' ? '편' : '건', '')}</strong></h2>
 ${select('sort', [['', l('기본순', 'Default')], ['new', l('최신순', 'Newest')], ['old', l('오래된순', 'Oldest')], ...(s.scope === 'core' ? [] : [['cites', l('인용순', 'Citations')]])], 'sort')}</div>
 ${isSearch ? `<div class="applied"><div><strong>${chips.map(esc).join(' · ')}</strong> ${variants.length > 1 ? `<span> ${l('함께 검색한 말', 'Also searched')}　${variants.slice(1).map(esc).join(', ')}</span>` : ''}</div><button data-btn="clear">${l('조건 지우기', 'Clear filters')} ×</button></div>` : ''}
 ${failed ? warning() : !s.wp && (isSearch || s.scope === 'ext') ? `<div class="split">${s.scope === 'all' ? `<button data-scope="core">${scopeLabel('core')} ${n(count[0])}</button><button data-scope="ext">OpenAlex ${n(count[1])}</button>` : `<button data-scope="${to}">${scopeLabel(to)} ${n(alt)}${l(to === 'core' ? '편 보기' : '건 보기', '')} ${icon('go', 15)}</button>`}</div>` : ''}${note}
 ${inner || (failed ? '' : `<div class="empty"><h3>${l('조건에 맞는 문헌이 없습니다.', 'No records match these filters.')}</h3>${s.scope !== 'all' && alt ? `<button data-scope="${to}">${scopeLabel(to)} ${n(alt)} ${icon('go')}</button>` : ''}${s.subject ? `<button data-sub="">${l('전체 주제에서 찾기', 'Search all topics')}</button>` : ''}<button data-btn="reset">${l('처음으로', 'Reset search')}</button></div>`)}
 ${pages > 1 ? `<div class="pagination"><button data-pg="${s.page - 1}" ${s.page === 0 ? 'disabled' : ''} aria-label="${l('이전', 'Previous')}">${icon('back')}</button>${Array.from({ length: Math.min(pages, 5) }, (_, j) => `<button data-pg="${begin + j}" aria-current="${begin + j === s.page ? 'page' : 'false'}">${n(begin + j + 1)}</button>`).join('')}<button data-pg="${s.page + 1}" ${s.page === pages - 1 ? 'disabled' : ''} aria-label="${l('다음', 'Next')}">${icon('go')}</button></div>` : ''}
 <div class="endNote"><span>${l('OpenAlex 색인 갱신일 ', 'OpenAlex index updated ') + updated}</span>${link('https://bitcoin.org/bitcoin.pdf', l('비트코인 백서 읽기', 'Bitcoin whitepaper'))}<button data-btn="top">${l('맨 위로', 'Back to top')} ↑</button></div></section>`
  }
  addEventListener('resize', () => {
    if (!s.field && $('#q'))
      $('#q').placeholder =
        innerWidth < 510
          ? l('제목, 저자, 주제어', 'Title, author, topic')
          : l('제목, 저자, 학술지, 주제어', 'Title, author, journal, keyword')
  })
  function go(selector, focus = false) {
    const el = $(selector)
    if (!el) return
    if (focus) el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  function showReport(index) {
    const dialog = $('#report'),
      x = reading[index],
      r = rows[direct[index]]
    dialog.innerHTML = `<div class="rHead"><span>${l('메타노미아 보고서', 'Metanomia report')}</span><button data-btn="close" aria-label="${l('닫기', 'Close')}">${icon('close', 22)}</button></div><img alt="" src="${x.img}"><div class="rBody"><h2 id="report-name">${x[lang].report}</h2><p>${x[lang].reason}</p>${link(originReport(x), l('보고서 열기', 'Read report'), 'goReport')}<h3>${x.kind === 'citation' ? l('보고서가 인용한 문헌', 'Cited by the report') : l('주제와 관련된 문헌', 'Related reading')}</h3><button data-jump="${direct[index]}">${esc(r.t)} ${icon('go')}</button></div>`
    dialog.showModal()
  }
  function typeSearch(q, field = '') {
    Object.assign(s, { ...blank(), q, field, scope: 'all' })
    refresh('#find')
  }
  function notify(str) {
    let msg = $('#notice')
    msg.hidden = false
    msg.textContent = str
    clearTimeout(window.msgtimer)
    window.msgtimer = setTimeout(() => (msg.hidden = true), 2300)
  }

  function ensureShell() {
    if (!$('#arc-layout')) {
      main.innerHTML = `<div class="bound root" id="arc-layout"><div class="topline"><h1><span>${l('아카이브', 'Archive')}</span></h1><p>${l('연구진이 고른 문헌을 읽거나, 더 넓은 학술 자료를 검색하세요.', 'Read our selections or search the wider literature.')}</p></div>
  ${scopes()}<div class="layout"><div class="catalog"><div id="arc-controls"></div><section id="list" tabindex="-1"></section></div></div></div><div id="notice" role="status" hidden></div><dialog id="report" aria-labelledby="report-name"></dialog>`
    }
  }
  function controls() {
    ensureShell()
    for (const b of main.querySelectorAll('.sType'))
      b.setAttribute('aria-pressed', String(s.scope === b.dataset.scope))
    $('#arc-controls').innerHTML = search() + filterBar()
  }
  const loading = () =>
    `<section id="list" aria-busy="true" tabindex="-1"><p class="arc-wait" role="status">${l('문헌을 찾고 있습니다…', 'Searching the archive…')}</p></section>`
  const warning = () =>
    `<div class="arc-wait" role="status">${l('OpenAlex 색인을 불러올 수 없습니다. 선정 문헌은 계속 읽을 수 있습니다.', 'OpenAlex is unavailable. You can still browse the selected works.')} <button data-btn="retry">${l('다시 시도', 'Retry')}</button></div>`
  function fill(coreIDs, externalCount, externalRows, mergedStart = null) {
    rows = core.concat(externalRows)
    count = [coreIDs.length, externalCount]
    hits = s.scope === 'ext' ? [] : coreIDs.slice()
    const local = hits.length
    if (s.scope !== 'core') {
      hits.length += externalCount
      const start = Math.max(local, s.page * N)
      if (mergedStart !== null) {
        // Only the nearest selections.length external rows can move across this page boundary.
        const nearby = coreIDs.concat(externalRows.map((r, i) => limit + i))
        nearby.sort((a, b) =>
          s.sort === 'cites'
            ? (rows[b].cites ?? -1) - (rows[a].cites ?? -1)
            : (s.sort === 'old' ? 1 : -1) * (rows[a].y - rows[b].y),
        )
        const skip = s.page * N - mergedStart
        nearby.slice(skip, skip + N).forEach((id, i) => (hits[s.page * N + i] = id))
      } else externalRows.forEach((r, i) => (hits[start + i] = limit + i))
    }
    const first = hits[s.page * N]
    opened = first != null && first < limit ? first : -1
    $('#list').outerHTML = matches()
  }
  async function render(method = 'pushState', target = '') {
    const mine = ++request
    if (s.scope === 'core' && s.sort === 'cites') s.sort = ''
    sync(method)
    controls()
    failed = false
    const expanded = expandQuery(s.q)
    const queries = s.field && s.field !== 'k' ? [s.q] : expanded.queries
    variants = s.q ? queries : []
    const terms = queries.map(flat).filter(Boolean)
    const selected = selectCore(terms)
    const needsSearch = s.scope !== 'core' || s.q || s.subject || s.year || s.language || s.from || s.to
    if (s.wp || !needsSearch) {
      if (s.page * N >= selected.length) s.page = 0
      fill(selected, s.wp ? 0 : config.indexed, [])
    } else {
      $('#list').outerHTML = loading()
      try {
        const external = s.field && s.q ? await fieldSearch(terms) : await general(queries)
        if (mine !== request) return
        const before = s.scope === 'ext' ? 0 : selected.length
        if (s.page * N >= before + (s.scope === 'core' ? 0 : external.length)) s.page = 0
        const merged = s.scope === 'all' && s.sort && before > 0
        const start = Math.max(0, s.page * N - before),
          stop = Math.max(0, (s.page + 1) * N - (merged ? 0 : before))
        const visible = s.scope !== 'core' && stop > start ? await external.get(start, stop) : []
        if (mine !== request) return
        fill(selected, external.length, visible, merged ? start : null)
      } catch (error) {
        if (mine !== request) return
        console.warn('Archive lookup unavailable', error)
        failed = true
        s.page = 0
        fill(selected, 0, [])
      }
    }
    sync('replaceState')
    if (target) go(target, target === '#list')
  }
  function refresh(target) {
    s.page = 0
    return render('pushState', target)
  }
  function reset() {
    s = blank()
    render()
    scrollTo(0, 0)
  }
  window.addEventListener('popstate', () => {
    if ($('#report')?.open) $('#report').close()
    s = readState()
    render('replaceState')
  })
  main.addEventListener('submit', (e) => {
    if (e.target.id !== 'find') return
    e.preventDefault()
    s.q = $('#q').value.trim().slice(0, 400)
    refresh()
    if ($('#find').getBoundingClientRect().top < 0) go('#find')
  })
  main.addEventListener('change', (e) => {
    const k = e.target.dataset.change
    if (!k) return
    const raw = $('#q').value
    s[k] = e.target.value
    if (k === 'year') s.from = s.to = ''
    if (k === 'field' && !s.q) {
      controls()
      $('#q').value = raw
      $('#q').focus()
      return
    }
    refresh()
    $('#q').value = raw
    if (k === 'field') $('#q').focus()
    else if (k !== 'sort')
      Array.from(main.querySelectorAll('[data-change="' + k + '"]'))
        .find((el) => el.offsetWidth)
        ?.focus({ preventScroll: true })
  })

  main.addEventListener('click', async (e) => {
    const b = e.target.closest('a,button')
    if (!b) return
    const d = b.dataset,
      act = d.btn
    const dialog = $('#report')
    if (act === 'retry') {
      files.clear()
      pagefindPromise = null
      render('replaceState')
      return
    }
    if (act === 'filters') {
      s.filters = !s.filters
      const q = $('#q').value
      controls()
      $('#q').value = q
      $('.toggle')?.focus({ preventScroll: true })
      return
    }
    if (act === 'reset') {
      reset()
      return
    }
    if (act === 'clear') {
      let scope = s.scope
      s = blank()
      s.scope = scope
      refresh()
      return
    }
    if (act === 'top') {
      scrollTo(0, 0)
      return
    }
    if (act === 'close') {
      dialog.close()
      return
    }
    if (act === 'wp') {
      s.wp = !s.wp
      if (s.wp) {
        s.scope = 'core'
        if (s.subject === 'other') s.subject = ''
      }
      refresh()
      return
    }
    if (d.scope !== undefined) {
      const raw = $('#q').value,
        active = b.closest('#list')
      s.scope = d.scope
      if (s.scope !== 'core') s.wp = false
      if (s.scope === 'core' && s.subject === 'other') s.subject = ''
      refresh(active ? '#find' : null)
      $('#q').value = raw
      return
    }
    if (d.sub !== undefined) {
      s.subject = d.sub
      refresh(b.closest('#list') ? '#find' : null)
      return
    }
    if (d.show !== undefined) {
      let i = +d.show
      opened = opened === i ? -1 : i
      $('#list').outerHTML = matches()
      let next = $('#work' + i + ' .firstTitle')
      next.focus({ preventScroll: true })
      if (next.getBoundingClientRect().top < 85 || next.getBoundingClientRect().bottom > innerHeight - 110)
        go('#work' + i)
      return
    }
    if (d.report !== undefined) {
      showReport(+d.report)
      return
    }
    if (d.jump !== undefined) {
      if (dialog.open) dialog.close()
      s = { ...blank(), scope: 'core', q: rows[+d.jump].t, field: 't' }
      await refresh('#work' + d.jump)
      return
    }
    if (d.pg !== undefined) {
      s.page = +d.pg
      render('pushState', '#list')
      return
    }
    if (d.author !== undefined) {
      typeSearch(rows[+d.author].a, 'a')
      return
    }
    if (d.copy !== undefined) {
      const r = rows[+d.copy],
        str = r.c || [r.a, r.t, r.v, r.y, r.u].filter(Boolean).join('. ')
      try {
        await navigator.clipboard.writeText(str)
        notify(l('서지정보를 복사했습니다.', 'Reference copied.'))
      } catch {
        let t = document.createElement('textarea')
        t.value = str
        document.body.append(t)
        t.select()
        const ok = document.execCommand('copy')
        t.remove()
        if (ok) notify(l('서지정보를 복사했습니다.', 'Reference copied.'))
        else window.prompt(l('서지정보', 'Reference'), str)
      }
    }
  })

  render('replaceState')
})()
