const symbols = {
  settings: 'M4 7h3m4 0h9M4 17h9m4 0h3M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  plus: 'M12 5v14M5 12h14',
  request: 'M6 3h8l5 5v13H5V3h1Zm8 0v5h5M9 12h6m-6 4h4',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  x: 'M6 6l12 12M18 6 6 18',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 5 5',
  external: 'M6 18 18 6M7 6h11v11',
  back: 'M19 12H5m7-7-7 7 7 7',
  down: 'm6 9 6 6 6-6',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C11 1 5 1 6 5q.5 2 6 2Zm0 0c1-6 7-6 6-2q-.5 2-6 2Z',
  alert: 'M12 8v5m0 3v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z',
  refresh: 'M20 5v5h-5M4 19v-5h5M4 9a8.3 8.3 0 0 1 15.7-.5L20 10M4 14l.3 1.5A8.3 8.3 0 0 0 20 15',
  shield: 'M12 2 3.8 5v6.2C3.8 16.3 8.1 20 12 22c3.9-2 8.2-5.7 8.2-10.8V5L12 2Zm-3.5 9.5 2.4 2.4 4.7-5',
  more: 'M5 12h.1m6.8 0h.1m6.9 0h.1'
}

function icon(name) {
  return `<svg class="icon ${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3.2 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${symbols[name]}"/></svg>`
}

document.querySelectorAll('[data-icon]').forEach(node => {
  node.outerHTML = icon(node.dataset.icon)
})

function avatar(account) {
  const letters = Array.from((account.accountName || '').trim().toUpperCase())
  const first = letters.find(c => /[\p{L}\p{N}]/u.test(c)) || '·'
  const color = Array.from(String(account.id)).reduce((acc, c) => (acc * 31 + c.codePointAt(0)) % 997, 0) % 8
  return `<span aria-hidden="true" class="avatar tone-${color}">${escapeHtml(first)}</span>`
}

const compact = window.matchMedia('(max-width: 860px)')
let modalRoot = null
let trigger = null
let answer = null
let listPosition = 0

function showPanel(root, focus) {
  if (modalRoot) return
  modalRoot = root
  trigger = document.activeElement
  root.classList.remove('hidden')
  for (const other of document.querySelectorAll('body > header, body > main, #welcome, #notice')) other.inert = true
  root.querySelector('.modal').scrollTop = 0
  const initial = focus || root.querySelector('.modal')
  initial.focus({preventScroll: true})
}

function hidePanel(root) {
  if (root !== modalRoot) return
  root.classList.add('hidden')
  modalRoot = null
  for (const other of document.querySelectorAll('body > header, body > main, #welcome, #notice')) other.inert = false
  if (trigger?.isConnected) trigger.focus({preventScroll: true})
  trigger = null
}

function ask({title, message, action, field = false}) {
  if (modalRoot) return Promise.resolve(null)
  const root = $('#question')
  $('#questionTitle').textContent = title
  $('#questionMessage').textContent = message
  $('#questionField').hidden = !field
  $('#questionValue').value = ''
  $('#questionValue').removeAttribute('aria-invalid')
  $('#questionError').hidden = true
  $('#questionOk').textContent = action
  $('#questionOk').className = field ? 'btn-accent' : 'btn-danger'
  showPanel(root, field ? $('#questionValue') : $('#questionCancel'))
  return new Promise(resolve => {
    answer = value => {
      $('#questionValue').value = ''
      hidePanel(root)
      answer = null
      resolve(value)
    }
  })
}

function dismissPanel() {
  if (modalRoot?.id === 'linkOverlay') closeLink()
  else if (answer) answer(null)
  else if (modalRoot) hidePanel(modalRoot)
}

document.addEventListener('keydown', e => {
  if (!modalRoot) return
  if (e.key === 'Escape') {
    e.preventDefault()
    dismissPanel()
    return
  }
  if (e.key !== 'Tab') return
  const stops = [...modalRoot.querySelectorAll('button:enabled,input:enabled,a[href]')].filter(n => n.getClientRects().length)
  const first = stops[0]
  const last = stops.at(-1)
  if (e.shiftKey && (document.activeElement === first || !stops.includes(document.activeElement))) {
    e.preventDefault()
    last?.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first?.focus()
  }
})

document.querySelectorAll('.overlay').forEach(root => {
  root.addEventListener('input', e => {
    if (e.target.getAttribute('aria-invalid') !== 'true' || !e.target.value) return
    const error = document.getElementById(e.target.getAttribute('aria-describedby'))
    if (error?.classList.contains('field-error')) error.hidden = true
    e.target.removeAttribute('aria-invalid')
  })
  root.addEventListener('click', e => {
    if (e.target === root && root === modalRoot && root.id !== 'linkOverlay') dismissPanel()
  })
})
document.querySelector('#questionCancel').addEventListener('click', dismissPanel)
document.querySelector('#questionClose').addEventListener('click', dismissPanel)
document.querySelector('#questionForm').addEventListener('submit', e => {
  e.preventDefault()
  const input = $('#questionValue')
  if ($('#questionField').hidden) return answer(true)
  if (input.value) return answer(input.value)
  input.setAttribute('aria-invalid', 'true')
  $('#questionError').hidden = false
  input.focus()
})

function setMobileScreen(details, restore = false) {
  const scrollbox = () => window.matchMedia('(max-height: 535px)').matches ? $('.sidebar') : $('#accounts')
  if (details && !document.body.classList.contains('view-detail')) listPosition = scrollbox().scrollTop
  document.body.classList.toggle('view-detail', details)
  if (!compact.matches) return
  if (details) {
    $('#detail').scrollTop = 0
    $('#backList')?.focus({preventScroll: true})
  } else if (restore) {
    scrollbox().scrollTop = listPosition
    $('.acct.active .acct-select')?.focus({preventScroll: true})
  }
}

function openDetails() {
  if (!compact.matches) return
  const state = {detail:true, accountId:selectedId}
  if (!history.state?.detail) history.pushState(state, '')
  else history.replaceState(state, '')
  setMobileScreen(true)
}

function backToList() {
  if (history.state?.detail) history.back()
  else setMobileScreen(false, true)
}

window.addEventListener('popstate', () => {
  if (modalRoot) dismissPanel()
  closeAcctMenu()
  const id = history.state?.accountId
  const exists = history.state?.detail && accounts.some(account => account.id === id)
  if (exists && id !== selectedId) selectAccount(id, false)
  if (!exists && history.state?.detail && listLoaded) history.replaceState(null, '')
  setMobileScreen(Boolean(exists), true)
})
compact.addEventListener('change', () => setMobileScreen(Boolean(history.state?.detail && selectedId)))

const hint = document.createElement('span')
hint.className = 'hint'
hint.setAttribute('aria-hidden', 'true')
hint.hidden = true
document.body.appendChild(hint)
let hintDelay

function clearHint() {
  clearTimeout(hintDelay)
  hint.hidden = true
}

function queueHint(event) {
  const control = event.target.closest('button[aria-label]')
  if (!control || control.innerText.trim() || control.contains(event.relatedTarget)) return
  if (event.type === 'pointerover' && event.pointerType !== 'mouse') return
  if (event.type === 'focusin' && !control.matches(':focus-visible')) return
  clearHint()
  hintDelay = setTimeout(() => {
    if (!control.getClientRects().length || control.closest('[inert]')) return
    const rect = control.getBoundingClientRect()
    hint.textContent = control.getAttribute('aria-label')
    hint.hidden = false
    const x = rect.left + (rect.width - hint.offsetWidth) / 2
    const above = rect.top - hint.offsetHeight - 6
    hint.style.left = Math.max(8, Math.min(innerWidth - hint.offsetWidth - 8, x)) + 'px'
    hint.style.top = (above < 8 ? rect.bottom + 6 : above) + 'px'
  }, 450)
}

document.addEventListener('pointerover', queueHint)
document.addEventListener('focusin', queueHint)
document.addEventListener('pointerout', e => {
  if (!e.target.closest('button')?.contains(e.relatedTarget)) clearHint()
})
for (const event of ['pointerdown', 'keydown', 'focusout', 'resize', 'scroll']) {
  window.addEventListener(event, clearHint, true)
}

