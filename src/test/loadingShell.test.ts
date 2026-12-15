/// <reference types="node" />
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { moveStylesheets } from '../../vite/stylesheetAfterShell'

const read = (file: string) =>
  fs.readFileSync(path.resolve(process.cwd(), file), 'utf-8')
const html = read('index.html')
const hideRule = read('src/index.scss').match(/^#root:not[^}]*}/m)?.[0] ?? ''

// index.html with its inline script run, as if opened at `pathname`.
const openAt = (pathname: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const code = [...doc.body.querySelectorAll('script:not([src])')].map(s => s.textContent)
  new Function('document', 'location', code.join('\n'))(doc, { pathname })
  return doc
}

describe('the loading shell in index.html', () => {
  it('shows until the stylesheet is in and React puts something in #root', () => {
    document.documentElement.innerHTML = openAt('/recipes').documentElement.innerHTML
    const root = document.getElementById('root')!
    const shell = document.getElementById('shell')!
    expect(root.childNodes).toHaveLength(0)
    root.append('the app')
    expect(getComputedStyle(shell).display).toBe('block')

    const stylesheet = document.createElement('style')
    stylesheet.textContent = hideRule
    document.head.append(stylesheet)
    expect(getComputedStyle(shell).display).toBe('none')
    root.replaceChildren()
    expect(getComputedStyle(shell).display).toBe('block')
  })

  // Without one, Safari shows a blank page until the scripts arrive.
  it.each(['/recipes', '/about'])('has an inline SVG with a set width on %s', pathname => {
    document.documentElement.innerHTML = openAt(pathname).documentElement.innerHTML
    const logo = document.querySelector('#shell svg')!
    expect(getComputedStyle(logo).width).toMatch(/^\d/)
  })

  it.each([
    ['/', 'home outlined'],
    ['/recipes', 'list outlined'],
    ['/recipes/', 'list outlined'],
    ['/recipes/6ae801472c7a8b038dffef39', 'recipe outlined'],
    ['/recipes/a/b', ''],
    ['/login', 'bare login outlined'],
    ['/signup/', 'bare signup outlined'],
    ['/forgot-password', 'bare'],
    ['/create-username', 'bare'],
    ['/login-tips', ''],
    ['/about', ''],
  ])('%s gets the %j look', (pathname, look) => {
    expect(openAt(pathname).getElementById('shell')!.className).toBe(look)
  })

  it.each([
    ['/', '.for-home'],
    ['/recipes', '.for-list'],
    ['/recipes/abc', '.for-recipe'],
    ['/login', '.for-login'],
    ['/signup', '.for-signup'],
    ['/about', '.shell-spin'],
    ['/forgot-password', '.shell-spin'],
  ])('%s shows only %s', (pathname, only) => {
    document.documentElement.innerHTML = openAt(pathname).documentElement.innerHTML
    const shown = [...document.querySelectorAll('.shell-page, .shell-spin')].filter(
      el => getComputedStyle(el).display !== 'none'
    )
    expect(shown).toEqual([document.querySelector(only)])
  })

  // Without it, the page slides left when it loads and gets a scrollbar.
  it('leaves room for the scrollbar, except on the sign-in pages', () => {
    const css = openAt('/').querySelector('head style')!.parentElement!.textContent!
    expect(css).toContain('#shell:not(.bare) { scrollbar-gutter: stable; }')
  })

  it('repeats the cards and fields', () => {
    const doc = openAt('/recipes')
    expect(doc.querySelectorAll('.for-list .shell-img')).toHaveLength(8)
    expect(doc.querySelectorAll('.for-login .shell-field')).toHaveLength(2)
    expect(doc.querySelectorAll('.for-signup .shell-field')).toHaveLength(3)
  })
})

// The outline copies text from these pages. A reworded page has to reword it too.
describe('the outline\'s words', () => {
  it.each([
    ['.for-home .shell-line', 'src/pages/Home/HomeHero/HomeHero.tsx'],
    ['.for-home .shell-h', 'src/pages/Home/Home.tsx'],
    ['.for-home .shell-sub', 'src/pages/Home/Home.tsx'],
    ['.for-list .shell-h', 'src/pages/Recipes/Recipes.tsx'],
    ['.for-list .shell-sub', 'src/pages/Recipes/Recipes.tsx'],
    ['.for-recipe .shell-h', 'src/pages/SingleRecipe/SingleRecipe.tsx'],
    ['.for-login .shell-h', 'src/pages/Login/Login.tsx'],
    ['.for-signup .shell-h', 'src/pages/Signup/Signup.tsx'],
  ])('%s matches %s', (selector, file) => {
    const words = openAt('/').querySelector(selector)!.textContent!
    expect(read(file).replace(/\s+/g, ' ')).toContain(words)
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
