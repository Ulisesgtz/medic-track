// Spec 107: sets <html data-theme="light|dark"> BEFORE the first frame, so a device in dark never flashes white. External and
// synchronous in the <head> (the CSP allows no inline scripts), before the stylesheet and boot-guard.js. It only decides the
// first frame: shared/theme/useTheme.ts follows the device afterwards. Same key and rule as shared/theme/themePreference.ts:
// «light» and «dark» are the only chosen values; anything else is «system», which follows prefers-color-scheme. Any error: light.
(function () {
  var theme = 'light'
  var chosen = null
  try {
    chosen = localStorage.getItem('peditrack.theme')
  } catch (e) {
    chosen = null // storage blocked: same as «system», the device still decides
  }
  if (chosen === 'light' || chosen === 'dark') theme = chosen
  else {
    try {
      if (window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark'
    } catch (e) {
      theme = 'light'
    }
  }
  document.documentElement.setAttribute('data-theme', theme)
})()
