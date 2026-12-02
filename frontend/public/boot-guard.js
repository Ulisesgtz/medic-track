// Loaded before the app's module (bugfix/090). If one of the app's own files under /assets/ fails to load
// (after a deploy the host answers a missing file with an HTML 200), React never mounts and the screen is blank.
// Recover once per session: drop service workers and Cache Storage (never IndexedDB or localStorage) and reload.
(function () {
  var KEY = 'peditrack.bootRecovery'

  function ownAsset(el) {
    if (!el || !el.tagName) return false
    var url
    if (el.tagName === 'SCRIPT') url = el.src
    else if (el.tagName === 'LINK' && (el.rel === 'stylesheet' || el.rel === 'modulepreload')) url = el.href
    if (!url) return false
    try {
      var u = new URL(url, location.href)
      return u.origin === location.origin && u.pathname.indexOf('/assets/') === 0
    } catch (e) {
      return false
    }
  }

  function recover() {
    // Without a connection a file that doesn't load is expected, and the saved copy is what opens the app (specs/067): keep it.
    try {
      if (navigator.onLine === false) return
    } catch (e) {}
    try {
      if (sessionStorage.getItem(KEY)) return
      sessionStorage.setItem(KEY, '1')
    } catch (e) {
      return
    }
    var steps = []
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        steps.push(
          navigator.serviceWorker.getRegistrations().then(function (regs) {
            return Promise.all(regs.map(function (r) { return r.unregister() }))
          }),
        )
      }
    } catch (e) {}
    try {
      if (typeof caches !== 'undefined' && caches && caches.keys) {
        steps.push(
          caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (k) { return caches.delete(k) }))
          }),
        )
      }
    } catch (e) {}
    var reload = function () { location.reload() }
    Promise.all(steps.map(function (p) { return p.catch(function () {}) })).then(reload, reload)
  }

  window.addEventListener('error', function (event) {
    if (event && ownAsset(event.target)) recover()
  }, true)

  window.addEventListener('vite:preloadError', function (event) {
    if (event && event.preventDefault) event.preventDefault()
    recover()
  })

  // Forget the recovery mark only after 30 s of a mounted app: a file that is really missing then reloads at most once per 30 s.
  window.__peditrackBooted = function () {
    setTimeout(function () {
      try { sessionStorage.removeItem(KEY) } catch (e) {}
    }, 30000)
  }
})()
