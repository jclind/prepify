/// <reference types="node" />
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { moveStylesheets } from '../../vite/stylesheetAfterShell'

const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8')

// index.html with its inline script run, as if opened at `pathname`.
const openAt = (pathname: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const code = [...doc.body.querySelectorAll('script:not([src])')].map(s => s.textContent)
  new Function('document', 'location', code.join('\n'))(doc, { pathname })
  return doc
}

describe('the loading shell in index.html', () => {
  it('shows until React puts something in #root', () => {
    document.documentElement.innerHTML = openAt('/recipes').documentElement.innerHTML
    const root = document.getElementById('root')!
    const shell = document.getElementById('shell')!
    expect(root.childNodes).toHaveLength(0)
    expect(getComputedStyle(shell).display).not.toBe('none')

    root.append(document.createElement('div'))
    expect(getComputedStyle(shell).display).toBe('none')
  })

  it.each([
    ['/', 'home'],
    ['/recipes', ''],
    ['/login', 'bare'],
    ['/signup/', 'bare'],
    ['/forgot-password', 'bare'],
    ['/create-username', 'bare'],
    ['/login-tips', ''],
  ])('%s gets the %j look', (pathname, look) => {
    expect(openAt(pathname).getElementById('shell')!.className).toBe(look)
  })
})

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
