// One spelling for a food's name, so "Extra-Virgin Olive Oil" and "extra virgin
// olive oil" are the same key. Shared by the lookup and the script that builds
// the table, which have to agree.
const normalizeFoodName = name =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9%/&]+/g, ' ')
    .trim()

module.exports = { normalizeFoodName }
