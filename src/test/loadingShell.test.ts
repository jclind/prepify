import { describe, it, expect } from 'vitest'
import { appendStylesToBody, moveStylesheets } from '../../vite/stylesheetAfterShell'

describe('moveStylesheets', () => {
  it('moves stylesheets after the shell, in order, and nothing else', () => {
    const out = moveStylesheets(
      '<head><link rel="modulepreload" href="/a.js"><link rel="stylesheet" crossorigin href="/a.css">' +
        '<link rel="stylesheet" href="/b$&.css"></head><body><div id="shell"></div></body>'
    )
    expect(out.replace(/\s*\n\s*|\s{2,}/g, '')).toBe(
      '<head><link rel="modulepreload" href="/a.js"></head><body><div id="shell"></div>' +
        '<link rel="stylesheet" crossorigin href="/a.css"><link rel="stylesheet" href="/b$&.css"></body>'
    )
  })
})

describe('lazy page stylesheets', () => {
  // Vite's preload helper, cut down to the call the plugin rewrites.
  const helper = 'document.head.appendChild(link)'
  const add = (rel: string, isCss: boolean) => {
    const link = document.createElement('link')
    link.rel = rel
    new Function('document', 'link', 'isCss', appendStylesToBody(helper))(document, link, isCss)
    return link
  }

  it('load after the main stylesheet, so a page can override shared rules', () => {
    document.documentElement.innerHTML = moveStylesheets(
      '<head><link rel="stylesheet" href="/main.css"></head><body></body>'
    )
    const main = document.querySelector('link[href="/main.css"]')!
    const page = add('stylesheet', true)
    expect(main.compareDocumentPosition(page)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('leaves script preloads in the head', () => {
    document.documentElement.innerHTML = '<head></head><body></body>'
    expect(add('modulepreload', false).parentElement).toBe(document.head)
  })

  it('fails the build if Vite changes its helper', () => {
    expect(() => appendStylesToBody('document.head.append(link)')).toThrow(/preload helper changed/)
  })
})
