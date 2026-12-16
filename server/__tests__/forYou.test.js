const {
  buildTasteProfile,
  selectForYou,
  weightedSample,
} = require('../util/forYou')

const profileOf = ({ cuisine = {}, meal = {}, diet = {} }) => {
  const toMap = (o) => new Map(Object.entries(o))
  const maxPos = (o) => Object.values(o).reduce((m, v) => (v > m ? v : m), 0)
  return {
    cuisine: toMap(cuisine),
    meal: toMap(meal),
    diet: toMap(diet),
    max: { cuisine: maxPos(cuisine), meal: maxPos(meal), diet: maxPos(diet) },
  }
}

describe('buildTasteProfile', () => {
  it('accumulates weighted affinity per feature dimension and skips zero-weight interactions', () => {
    const profile = buildTasteProfile([
      { recipe: { cuisine: 'Italian', mealTypes: ['dinner'], nutritionLabels: ['vegan'] }, weight: 3 },
      { recipe: { cuisine: 'Italian', mealTypes: ['lunch'], nutritionLabels: [] }, weight: 2 },
      { recipe: { cuisine: 'Thai', mealTypes: ['dinner'], nutritionLabels: [] }, weight: -2 },
      { recipe: { cuisine: 'French', mealTypes: ['breakfast'], nutritionLabels: [] }, weight: 0 },
    ])
    expect(profile.cuisine.get('Italian')).toBe(5)
    expect(profile.cuisine.get('Thai')).toBe(-2)
    expect(profile.cuisine.has('French')).toBe(false)
    expect(profile.meal.get('dinner')).toBe(1)
    expect(profile.meal.get('lunch')).toBe(2)
    expect(profile.meal.has('breakfast')).toBe(false)
    expect(profile.diet.get('vegan')).toBe(3)
    expect(profile.max.cuisine).toBe(5)
    expect(profile.max.meal).toBe(2)
  })
})

describe('selectForYou', () => {
  const profile = profileOf({ cuisine: { Italian: 3, Mexican: 3, Thai: -3 } })
  const r = (id, cuisine) => ({ _id: id, cuisine, mealTypes: [], nutritionLabels: [] })

  it('drops candidates with no positive taste match', () => {
    const out = selectForYou(
      [r('a', 'Italian'), r('b', 'Thai'), r('c', 'French')],
      profile,
      { rng: () => 0 }
    )
    const ids = out.map((x) => x._id)
    expect(ids).toContain('a')
    expect(ids).not.toContain('b')
    expect(ids).not.toContain('c')
  })

  it('excludes a popular off-taste recipe despite its positive blended score', () => {
    const lovedButOffTaste = {
      _id: 'french-hit',
      cuisine: 'French',
      mealTypes: [],
      nutritionLabels: [],
      rating: { rateValue: 5 },
      numTimesSaved: 100,
    }
    const out = selectForYou([lovedButOffTaste, r('it', 'Italian')], profile, {
      numTimesSavedMax: 100,
      rng: () => 0,
    })
    const ids = out.map((x) => x._id)
    expect(ids).toEqual(['it'])
    expect(ids).not.toContain('french-hit')
  })

  it('excludes a disliked-cuisine recipe even when it is community-loved', () => {
    const dislikedButLoved = {
      _id: 'thai-hit',
      cuisine: 'Thai',
      mealTypes: [],
      nutritionLabels: [],
      rating: { rateValue: 5 },
      numTimesSaved: 100,
    }
    const out = selectForYou([dislikedButLoved, r('it', 'Italian')], profile, {
      numTimesSavedMax: 100,
      rng: () => 0,
    })
    expect(out.map((x) => x._id)).toEqual(['it'])
  })

  it('uses quality to break ties among equally on-taste recipes', () => {
    const q = (id, rateValue, saves) => ({
      _id: id,
      cuisine: 'Mexican',
      mealTypes: [],
      nutritionLabels: [],
      rating: { rateValue },
      numTimesSaved: saves,
    })
    const loved = q('loved', 5, 50)
    const mid = q('mid', 4, 20)
    const weak = q('weak', 1, 0)
    for (const rng of [() => 0, () => 0.4, () => 0.99]) {
      const out = selectForYou([weak, mid, loved], profile, {
        limit: 1,
        numTimesSavedMax: 50,
        rng,
      })
      expect(out).toHaveLength(1)
      expect(out[0]._id).not.toBe('weak')
    }
  })

  it('caps at 2 recipes per cuisine for diversity', () => {
    const candidates = [
      r('i1', 'Italian'), r('i2', 'Italian'), r('i3', 'Italian'), r('i4', 'Italian'),
      r('m1', 'Mexican'),
    ]
    const out = selectForYou(candidates, profile, { limit: 10, rng: () => 0 })
    expect(out.filter((x) => x.cuisine === 'Italian')).toHaveLength(2)
    expect(out.filter((x) => x.cuisine === 'Mexican')).toHaveLength(1)
  })
})

describe('weightedSample', () => {
  it('selects by cumulative weight (rng maps into each band)', () => {
    const items = [
      { recipe: 'a', weight: 1 },
      { recipe: 'b', weight: 3 },
      { recipe: 'c', weight: 1 },
    ]
    expect(weightedSample(items, () => 0).recipe).toBe('a')
    expect(weightedSample(items, () => 0.5).recipe).toBe('b')
    expect(weightedSample(items, () => 0.99).recipe).toBe('c')
  })

  it('never picks zero, negative, or missing-weight items when positive weights exist', () => {
    const mixed = [
      { recipe: 'zero', weight: 0 },
      { recipe: 'neg', weight: -5 },
      { recipe: 'none' },
      { recipe: 'pos', weight: 4 },
    ]
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      expect(weightedSample(mixed, () => r).recipe).toBe('pos')
    }
  })
})
