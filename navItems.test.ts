import { describe, expect, it } from 'vitest'
import { getNavGroups } from 'src/Components/Navbar/menu/navItems'

const labelsFor = (isLoggedIn: boolean) =>
  getNavGroups(isLoggedIn).flatMap(group => group.items.map(item => item.label))

describe('mobile navigation links', () => {
  it('shows the public Help link to signed-out users', () => {
    const groups = getNavGroups(false)
    const help = groups.flatMap(group => group.items).find(item => item.label === 'Help')

    expect(labelsFor(false)).toContain('Help')
    expect(help?.to).toBe('/help')
  })

  it('keeps the public Help link available to signed-in users', () => {
    const groups = getNavGroups(true)
    const helpItems = groups.flatMap(group => group.items).filter(item => item.label === 'Help')

    expect(labelsFor(true)).toContain('Help')
    expect(helpItems).toHaveLength(1)
    expect(helpItems[0].to).toBe('/help')
  })
})
