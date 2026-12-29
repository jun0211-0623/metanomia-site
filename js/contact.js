// Contact pages prepare mail locally. Only an explicit click hands it to the mail app.
(() => {
  'use strict'
  const root = document.querySelector('main[data-inquiry]')
  if (!root) return
  const get = (selector, node = root) => node.querySelector(selector)
  const all = (selector, node = root) => Array.from(node.querySelectorAll(selector))
  const ko = document.documentElement.lang === 'ko'
  const t = (kr, en) => ko ? kr : en
  const recipient = get('.mailbox a').textContent.trim()
  const dialog = get('#draft')
  const subject = get('#subject')
  const message = get('#message')
  const manual = get('#manual')
  const status = get('#status2')
  const version = get('.version')
  const alternate = get('#alternate')
  const toast = get('.toast')
  let timer

  function choose(buttons, panels, selected) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button === selected))
    for (const panel of panels) panel.hidden = panel.id !== selected.getAttribute('aria-controls')
  }

  const tabs = all('[data-tab]')
  const modes = all('[data-mode]')
  for (const tab of tabs) tab.onclick = () => choose(tabs, all('[data-brief]'), tab)
  for (const mode of modes) mode.onclick = () => choose(modes, all('[data-fields]'), mode)

  // Only the two links on the president's profile share a proposed guest.
  // Never copy a visitor's name into a URL or prefill arbitrary query text.
  const query = new URLSearchParams(location.search)
  const target = query.get('kind')
  const people = all('[name="talk_speaker"], [name="fbooking_2"], [name="finterview_3"]')
  const director = t('오태민', 'Taemin Oh')
  let invitation = ''
  if (query.get('invite') === 'taemin-oh' && ['talk', 'media'].includes(target)) {
    invitation = 'preset'
    tabs.find(tab => tab.dataset.kind === target).click()
    for (const field of people) field.value = director
  }
  for (const field of people) field.addEventListener('input', () => {
    if (!invitation) return
    invitation = 'custom'
    for (const other of people) if (other !== field) other.value = field.value
  })

  const proposal = get('[name="fresearch_2"]')
  get('#editProposal').onclick = () => {
    dialog.close()
    proposal.focus({ preventScroll: true })
    proposal.scrollIntoView({ block: 'center', behavior: 'instant' })
  }

  // Text pasted or cut at an input's maxlength may end with a single surrogate.
  function wellFormed(text) {
    if (text.toWellFormed) return text.toWellFormed()
    return Array.from(text, c => c.length === 1 && /[\uD800-\uDFFF]/.test(c) ? '�' : c).join('')
  }

  function mailto() {
    const title = encodeURIComponent(wellFormed(subject.value))
    const body = encodeURIComponent(wellFormed(message.value.replace(/\r?\n/g, '\r\n')))
    return 'mailto:' + recipient + '?subject=' + title + '&body=' + body
  }

  function refresh() {
    // Offer a copy alternative without limiting the length of the user's draft.
    get('#limitNote').hidden = mailto().length <= 1900
    status.textContent = ''
    manual.hidden = true
    manual.value = ''
  }
  subject.oninput = message.oninput = refresh

  function openMail() {
    // Keep draft text out of the page's links and outbound-click analytics.
    const link = document.createElement('a')
    link.href = mailto()
    link.click()
  }
  get('#launch').onclick = get('.recipient .addr-link').onclick = openMail

  function draftFor(group) {
    const fields = all('input, textarea', group)
    const { topic, opening, closing, fields: mode } = group.dataset
    const lines = []
    for (const field of fields) {
      const value = field.value.trim() || field.dataset.fallback
      if (value) lines.push(get('span', field.closest('label')).textContent + '  ' + value)
    }
    const who = fields.slice(0, mode === 'booking' ? 2 : 1)
      .map(field => field.value.trim()).filter(Boolean).join(' · ')
    const title = '[' + topic + ']' + (who ? ' ' + who : '')
    const greeting = t('안녕하세요, 메타노미아 담당자님.', 'Dear Metanomia team,')
    const body = [greeting + '\n' + opening, lines.join('\n'), closing + '\n' + t('감사합니다.', 'Thank you.')]
      .filter(Boolean).join('\n\n')
    return [title, body]
  }

  // Each type and language has its own edited draft. Keep the previous
  // manual edit available when the request details change.
  const edits = new Map()
  let key, generated, previous, current
  let showingPrevious = false

  function remember() {
    const pair = [subject.value, message.value]
    if (!showingPrevious && pair.every((item, i) => item === generated[i])) return
    edits.set(key, { original: showingPrevious ? previous.original : generated, pair })
  }

  function show(parts) {
    subject.value = parts[0]
    message.value = parts[1]
    get('span', version).textContent = showingPrevious
      ? t('이전 수정본입니다. 최근 입력한 항목은 포함되지 않습니다.', 'Earlier edits are shown without the latest form changes.')
      : t('변경된 입력 내용으로 새 초안을 만들었습니다.', 'This draft uses the updated form.')
    alternate.textContent = showingPrevious
      ? t('새 초안 보기', 'Show updated draft') : t('이전 수정본 보기', 'Show previous edits')
    refresh()
  }

  alternate.onclick = () => {
    if (showingPrevious) previous.pair = [subject.value, message.value]
    else current = [subject.value, message.value]
    showingPrevious = !showingPrevious
    show(showingPrevious ? previous.pair : current)
  }

  for (const button of all('[data-open]')) {
    button.onclick = () => {
      const panel = button.closest('[data-brief]')
      const group = get('.fieldset:not([hidden])', panel)
      get('#proposalTip').hidden = panel.dataset.kind !== 'research' || !!proposal.value.trim()
      generated = draftFor(group)
      key = document.documentElement.lang + '|' + (group.dataset.fields || panel.dataset.kind)
      previous = edits.get(key)
      const unchanged = previous && previous.original.every((item, i) => item === generated[i])
      showingPrevious = false
      version.hidden = !previous || unchanged
      show(unchanged ? previous.pair : generated)
      dialog.showModal()
      dialog.scrollTop = 0
    }
  }
  dialog.onclose = remember
  get('#hide').onclick = () => dialog.close()
  dialog.onclick = event => { if (event.target === dialog) dialog.close() }

  function notify(text) {
    if (dialog.open) {
      status.textContent = text
      status.scrollIntoView({ block: 'nearest' })
      return
    }
    clearTimeout(timer)
    toast.textContent = text
    toast.hidden = false
    timer = setTimeout(() => { toast.hidden = true }, 2800)
  }

  async function copy(value, button) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      const temp = document.createElement('textarea')
      temp.value = value
      temp.readOnly = true
      temp.style.cssText = 'position:fixed;opacity:0;left:0;top:0'
      ;(dialog.open ? dialog : root).append(temp)
      temp.select()
      try { return document.execCommand('copy') }
      catch { return false }
      finally { temp.remove(); button.focus({ preventScroll: true }) }
    }
  }

  for (const button of all('[data-copy]')) {
    button.onclick = async () => {
      const draft = button.dataset.copy === 'draft'
      const value = draft ? subject.value + '\n\n' + message.value : recipient
      manual.hidden = true
      if (await copy(value, button)) {
        notify(draft ? t('제목과 본문을 복사했습니다.', 'Subject and message copied.')
          : t('메일 주소를 복사했습니다.', 'Email address copied.'))
      } else if (draft) {
        manual.hidden = false
        manual.value = value
        manual.focus()
        manual.select()
        notify(t('아래에 제목과 본문을 모두 선택했어요. 직접 복사해 주세요.', 'Subject and message selected below. Please copy them manually.'))
        manual.scrollIntoView({ block: 'nearest' })
      } else {
        const range = document.createRange()
        range.selectNodeContents(button.previousElementSibling)
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        notify(t('선택한 주소를 직접 복사해 주세요.', 'Copy the selected address manually.'))
      }
    }
  }

  // The language link loads the other static document. Hand off only in the
  // same tab, once. No draft goes in a URL or permanent browser storage.
  const storageKey = 'metanomia:contact:handoff'
  const language = document.querySelector('#siteNav a.nav__lang')
  const fields = all('.fieldset [name]')

  language?.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || language.origin !== location.origin) return
    const state = {
      target: language.pathname,
      expires: Date.now() + 60000,
      category: get('[data-tab][aria-pressed=true]').dataset.kind,
      mode: get('[data-mode][aria-pressed=true]').dataset.mode,
      invitation,
      values: fields.filter(field => field.value).map(field => [field.name, field.value]),
      expanded: all('.extra').map(item => item.open),
      edits: Array.from(edits)
    }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state))
      setTimeout(() => {
        try { sessionStorage.removeItem(storageKey) } catch {}
      }, 60000)
    } catch {
      if (state.values.length || edits.size) {
        event.preventDefault()
        notify(t('입력 내용을 유지할 수 없습니다. 초안을 복사한 뒤 다른 탭에서 언어를 전환해 주세요.',
          'This browser cannot keep your entries. Copy the draft and open the other language in a new tab.'))
      }
    }
  })

  try {
    const raw = sessionStorage.getItem(storageKey)
    if (!raw) return
    sessionStorage.removeItem(storageKey)
    const state = JSON.parse(raw)
    if (!(state.expires > Date.now()) || state.target !== location.pathname) return
    tabs.find(tab => tab.dataset.kind === state.category)?.click()
    modes.find(button => button.dataset.mode === state.mode)?.click()
    const values = new Map(state.values)
    for (const field of fields) field.value = values.get(field.name) || ''
    // Translate the default only. Keep a manually replaced or cleared name.
    invitation = state.invitation || ''
    if (invitation === 'preset') for (const field of people) field.value = director
    all('.extra').forEach((item, i) => { item.open = !!state.expanded[i] })
    for (const [name, entry] of state.edits) {
      if ([entry?.pair, entry?.original].every(list =>
        Array.isArray(list) && list.length === 2 && list.every(v => typeof v === 'string'))) {
        edits.set(name, entry)
      }
    }
  } catch {
    // Without session storage the standalone contact page still works.
  }
})()
