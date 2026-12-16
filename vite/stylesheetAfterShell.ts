import type { Plugin } from 'vite'

// Vite puts the built stylesheet in <head>, where the browser paints nothing
// until it arrives. At the end of <body> it only holds back what comes after it,
// so the loading shell in index.html shows first, and covers the page until the
// stylesheet is in.
export const moveStylesheets = (html: string): string => {
  const links: string[] = []
  const rest = html.replace(/\s*<link\s[^>]*rel="stylesheet"[^>]*>/g, link => {
    links.push(link.trim())
    return ''
  })
  return rest.replace('</body>', () => `  ${links.join('\n    ')}\n  </body>`)
}

const PRELOAD_HELPER = '\0vite/preload-helper.js'
const APPEND_TO_HEAD = 'document.head.appendChild(link)'

// Vite adds a lazy page's stylesheet to <head>. With the main stylesheet in
// <body>, that puts the page's rules before the shared ones they override, so
// `.page { max-width }` beat `.public-profile { max-width }`. Adding them to
// <body> instead keeps them after it.
export const appendStylesToBody = (code: string): string => {
  if (!code.includes(APPEND_TO_HEAD))
    throw new Error(
      'stylesheet-after-shell: Vite’s preload helper changed, so lazy page styles would load in the wrong order'
    )
  return code.replace(
    APPEND_TO_HEAD,
    '(isCss ? document.body : document.head).appendChild(link)'
  )
}

export const stylesheetAfterShell = (): Plugin => ({
  name: 'stylesheet-after-shell',
  apply: 'build',
  transform: {
    order: 'post',
    handler: (code, id) =>
      id === PRELOAD_HELPER
        ? { code: appendStylesToBody(code), map: null }
        : undefined,
  },
  transformIndexHtml: { order: 'post', handler: moveStylesheets },
})
