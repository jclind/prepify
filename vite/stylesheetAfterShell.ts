import type { Plugin } from 'vite'

// Vite puts the built stylesheet in <head>, where the browser paints nothing
// until it arrives. At the end of <body> it only holds back what comes after it,
// so the loading shell in index.html shows first. The app's script still waits
// for it, so a page never shows unstyled.
export const moveStylesheets = (html: string): string => {
  const links: string[] = []
  const rest = html.replace(/\s*<link\s[^>]*rel="stylesheet"[^>]*>/g, link => {
    links.push(link.trim())
    return ''
  })
  return rest.replace('</body>', () => `  ${links.join('\n    ')}\n  </body>`)
}

export const stylesheetAfterShell = (): Plugin => ({
  name: 'stylesheet-after-shell',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: moveStylesheets },
})
