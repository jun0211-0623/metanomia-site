// Copy for section and profile cards. A vertical bar requests a line break
// in the card only. Public page titles and headings remain unchanged.
const koTagline = '비트코인·크립토 싱크탱크'
const enTagline = 'Bitcoin & crypto think tank'

const sections = {
  '/': [
    'home',
    ['기관 소개', '화폐와 금융의 변화가|사회에 던지는 질문', koTagline],
    ['About', 'How changes in money|and finance reshape|society', enTagline],
  ],
  '/archive': [
    'archive',
    ['아카이브', '화폐와 금융,|크립토를 읽는|연구 문헌', '선정 문헌  ·  OpenAlex 색인'],
    ['Archive', 'Research on money,|finance and crypto', 'Selected readings  ·  OpenAlex index'],
  ],
  '/papers': [
    'papers',
    ['연구·간행물', '학술 논문', '학술지 게재 논문  ·  학술대회 발표 논문'],
    ['Publications', 'Academic|Papers', 'Journal articles  ·  Conference papers'],
  ],
  '/publications': [
    'papers',
    ['연구·간행물', '전체 보고서', '메타노미아 보고서 시리즈'],
    ['Publications', 'All Reports', 'Metanomia report series'],
  ],
  '/crypto-news': [
    'neutral',
    ['메타노미아 브리핑', '크립토 뉴스', '화폐와 금융의 변화, 그 의미'],
    ['Metanomia Briefing', 'Crypto News', 'What’s changing and why it matters'],
  ],
  '/about': [
    'home',
    ['기관 소개', '메타노미아는|무엇을 연구하는가', koTagline],
    ['About', 'What does|Metanomia study?', enTagline],
  ],
  '/members': [
    'home',
    ['기관 소개', '메타노미아|구성원', '연구 · 편집 · 운영'],
    ['About', 'Our Members', 'Research · Editing · Operations'],
  ],
  '/contact': [
    'home',
    ['문의하기', '강연·연구 문의', '강연·교육 · 언론·방송 · 공동 연구'],
    ['Contact', 'Speaking, media|and research|inquiries', 'Talks, interviews and partnerships'],
  ],
  '/privacy': [
    'home',
    ['이용 안내', '개인정보|처리방침', '메타노미아 웹사이트'],
    ['Site information', 'Privacy Policy', 'Metanomia website'],
  ],
  '/terms': [
    'home',
    ['이용 안내', '이용약관', '메타노미아 웹사이트'],
    ['Site information', 'Terms of Use', 'Metanomia website'],
  ],
}

const series = {
  '/series/outlook': [
    'market',
    ['전망', '변화의 신호와 향방'],
    ['Outlook', 'Signals and likely directions'],
  ],
  '/series/research': [
    'archive',
    ['규명', '자료와 사례로 밝히는 작동 원리'],
    ['Findings', 'What the evidence supports'],
  ],
  '/series/perspectives': [
    'neutral',
    ['관점', '기존 설명이 놓친 질문들'],
    ['Perspectives', 'What existing explanations miss'],
  ],
  '/series/policy-strategy': [
    'policy',
    ['정책·전략', '제도와 산업의 선택지와 실행 방안'],
    ['Policy & Strategy', 'Policy options and implementation'],
  ],
  '/series/guide': [
    'papers',
    ['가이드', '단계별 절차와 위험 관리'],
    ['Guide', 'Practical steps and risk controls'],
  ],
}

function plain(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|ensp|emsp);/gi, ' ')
    .replace(/&(?:middot|#183|#xb7);/gi, '·')
    .replace(/&(?:apos|#39|#x27);/gi, '’')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

// Restrict portrait inputs to published local people assets. The director's
// page uses a dedicated portrait element and a generic brand OG fallback.
function portrait(html, image) {
  const photo =
    html.match(/<div\b[^>]*\bclass=["']profile__photo["'][^>]*>\s*(<img\b[^>]*>)/i)?.[1] ||
    html.match(/<img\b[^>]*\bclass=["']portrait["'][^>]*>/i)?.[0]
  const path = photo?.match(/\ssrc=["']([^"']+)["']/i)?.[1] || image || ''
  return (
    String(path).match(
      /^(?:https:\/\/metanomia\.org)?(\/images\/people\/[\w-]+\.(?:webp|png|jpe?g|avif))(?:[?#].*)?$/i,
    )?.[1] || 'home'
  )
}

export function sectionCopy({ route, lang, title, description, html = '', image }) {
  const ko = lang === 'ko'
  const key = route.replace(/^\/(?:ko|en)(?=\/|$)/, '').replace(/\/$/, '') || '/'
  const label = plain(title).split(/\s*\|\s*/)[0] || (ko ? '메타노미아' : 'Metanomia')
  if (sections[key]) {
    const [art, kr, en] = sections[key]
    const [topic, heading, foot] = ko ? kr : en
    return { topic, title: heading, foot, art }
  }
  if (series[key]) {
    const [art, kr, en] = series[key]
    const [heading, foot] = ko ? kr : en
    return { topic: ko ? '보고서 시리즈' : 'Report series', title: heading, foot, art }
  }
  if (key.startsWith('/people/')) {
    const name = plain(html.match(/<h1\b[^>]*class="profile__name"[^>]*>([\s\S]*?)<\/h1>/i)?.[1]) || label
    const role = plain(html.match(/<p\b[^>]*class="profile__role"[^>]*>([\s\S]*?)<\/p>/i)?.[1])
    const intro = plain(description)
    const foot = role || (intro.startsWith(name + ' · ') ? intro.slice(name.length + 3) : '')
    const topic = key === '/people/taemin-oh' ? (ko ? '원장 소개' : 'President') : ko ? '구성원' : 'Members'
    return { topic, title: name, foot, art: portrait(html, image) }
  }
  if (key.startsWith('/papers/')) {
    const category = plain(html.match(/<span\b[^>]*class="article__cat"[^>]*>([\s\S]*?)<\/span>/i)?.[1])
    const topic = /학술대회|conference paper/i.test(category)
      ? ko
        ? '학술대회 논문'
        : 'Conference paper'
      : ko
        ? '학술 논문'
        : 'Academic paper'
    const foot = plain(html.match(/<div\b[^>]*class="article__author-name"[^>]*>([\s\S]*?)<\/div>/i)?.[1])
    const author = plain(html.match(/<div\b[^>]*class="byline"[^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>/i)?.[1])
    return { topic, title: label, foot: foot || author, art: 'papers' }
  }
  return { topic: ko ? '메타노미아' : 'Metanomia', title: label, foot: '', art: 'home' }
}
