'use strict'
;(() => {
  const byId = id => document.getElementById(id)
  const field = byId('token')
  const button = byId('unlock')
  const feedback = byId('feedback')
  const bar = byId('ownerbar')
  byId('word').append(byId('mark').content.cloneNode(true))
  byId('app').before(bar)

  let token = ''
  function lock() {
    token = ''
    field.value = ''
    document.body.replaceChildren()
  }
  byId('lock').addEventListener('click', () => {
    lock()
    location.reload()
  })
  window.addEventListener('pagehide', lock)
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })

  async function dispatch(request) {
    if (!token) throw Error('Locked')
    const response = await fetch('/api/command', {
      method: 'POST', mode: 'same-origin', redirect: 'error',
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(request)
    })
    if (!response.ok) throw Error('Command rejected')
    return response.json()
  }

  field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) button.click()
  })
  button.addEventListener('click', async () => {
    button.disabled = field.disabled = true
    feedback.textContent = ''
    token = field.value
    field.value = ''
    try {
      if (!/^[0-9a-fA-F]{64}$/.test(token)) throw Error('Invalid token')
      let initial = await dispatch({op: 'snapshot'})
      // The shared studio uses the same command interface in the native WebView.
      const core = Object.freeze({
        async invoke(command, {request}) {
          if (command !== 'dispatch' || !token) throw Error('Unavailable')
          if (initial && request.op === 'snapshot' && !request.brand) {
            const snapshot = initial
            initial = null
            return snapshot
          }
          return dispatch(request)
        }
      })
      Object.defineProperty(window, '__TAURI__', {value: Object.freeze({core})})
      const studio = document.createElement('script')
      studio.src = '/studio.js'
      studio.onerror = () => {
        token = ''
        feedback.textContent = 'Reload to retry. · أعد تحميل الصفحة للمحاولة مجددًا.'
      }
      studio.onload = () => {
        byId('signin').remove()
        byId('app').hidden = bar.hidden = false
        byId('lock').focus()
      }
      document.body.append(studio)
    } catch {
      token = ''
      feedback.textContent = 'Check the token and server. · تحقق من الرمز والخادم.'
      button.disabled = field.disabled = false
      field.focus()
    }
  })
})()
