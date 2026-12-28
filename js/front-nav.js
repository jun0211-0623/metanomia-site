(function () {
  'use strict'
  const header = document.querySelector('header.c3-nav')
  if (!header) return
  const drawer = header.querySelector('#drawer')
  const toggle = header.querySelector('#navToggle')
  const groups = Array.from(header.querySelectorAll('.desktop-set'))
  const mobile = window.matchMedia('(max-width: 960px)')
  const ko = document.documentElement.lang === 'ko'
  let hovered = null
  let hoverTimer

  function setOpen(button, open) {
    const panel = document.getElementById(button.getAttribute('aria-controls'))
    button.setAttribute('aria-expanded', String(open))
    panel.hidden = !open
    if (button === toggle) {
      header.classList.toggle('is-open', open)
      button.setAttribute('aria-label', ko ? (open ? '메뉴 닫기' : '메뉴 열기') : (open ? 'Close menu' : 'Open menu'))
      if (open) panel.scrollTop = 0
    }
  }
  function closeGroups() {
    clearTimeout(hoverTimer)
    hovered = null
    groups.forEach(group => setOpen(group.querySelector('.reveal'), false))
  }
  function closeAll() {
    closeGroups()
    setOpen(toggle, false)
  }
  toggle.addEventListener('click', () => {
    closeGroups()
    setOpen(toggle, drawer.hidden)
  })
  for (const group of groups) {
    const button = group.querySelector('.reveal')
    const panel = group.querySelector('.section-links')
    const reveal = () => { closeGroups(); setOpen(button, true) }

    // Mouse users can move diagonally between the trigger and the full-width bar.
    // Touch and keyboard activation use the button, never a synthetic hover.
    group.addEventListener('pointerenter', event => {
      if (mobile.matches || event.pointerType !== 'mouse' || header.querySelector('.sitesearch:not([hidden])')) return
      clearTimeout(hoverTimer)
      if (!panel.hidden) return
      const openOnHover = () => {
        reveal()
        hovered = button
      }
      // Crossing another heading on the way to a link must not replace the panel.
      if (header.querySelector('.reveal[aria-expanded=true]')) {
        hoverTimer = setTimeout(openOnHover, 260)
      } else openOnHover()
    })
    group.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'mouse') return
      clearTimeout(hoverTimer)
      hoverTimer = setTimeout(() => {
        if (hovered && !header.querySelector('.section-links:focus-within')) closeGroups()
      }, 240)
    })
    button.addEventListener('click', () => {
      // First click after a hover pins the menu instead of immediately hiding it.
      if (panel.hidden || hovered === button) reveal()
      else closeGroups()
    })
    group.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      const links = Array.from(panel.querySelectorAll('a'))
      const i = links.indexOf(document.activeElement)
      const down = event.key === 'ArrowDown'
      const next = i < 0 ? (down ? 0 : links.length - 1) : (i + (down ? 1 : -1) + links.length) % links.length
      reveal()
      links[next].focus()
    })
    group.addEventListener('focusout', event => {
      if (event.relatedTarget && !group.contains(event.relatedTarget)) setOpen(button, false)
    })
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return
    const trigger = header.querySelector('.reveal[aria-expanded=true], .open-menu[aria-expanded=true]')
    if (!trigger) return
    event.preventDefault()
    closeAll()
    trigger.focus({preventScroll:true})
  })
  document.addEventListener('click', event => {
    if (!header.contains(event.target) || event.target.closest('a')) return closeAll()
    if (!event.target.closest('.desktop-set')) closeGroups()
    if (!event.target.closest('#drawer, .open-menu')) setOpen(toggle, false)
  })
  document.addEventListener('focusin', event => {
    if (!header.contains(event.target) || event.target.closest('.sitesearch')) closeAll()
  })
  mobile.addEventListener('change', closeAll)
  window.addEventListener('pagehide', closeAll)
  // The shared search module restores language-switch menu state before DOMContentLoaded.
  function restore() {
    setOpen(toggle, mobile.matches && header.classList.contains('is-open'))
  }
  if (document.readyState === 'loading' || document.readyState === 'interactive') {
    document.addEventListener('DOMContentLoaded', restore, {once:true})
  }
  restore()
})()
