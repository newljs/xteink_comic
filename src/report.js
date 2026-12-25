export function buildReport(settings, pages, screens) {
  const excluded = [],
    warnings = []
  pages.forEach((page, i) => {
    const entry = { original: i + 1, name: page.entry?.name || page.name || '' }
    if (page.excluded) {
      excluded.push(entry)
      return
    }
    const messages = []
    if (page.hint) messages.push(page.hint)
    if (page.issues?.length) messages.push(...page.issues.map((x) => (typeof x === 'string' ? x : x.message)))
    else if (page.warning) messages.push(page.warning)
    if (messages.length) warnings.push({ ...entry, messages, confirmed: !!page.confirmed })
  })
  return {
    settings,
    totals: {
      originalPages: pages.length,
      excludedPages: excluded.length,
      includedPages: pages.length - excluded.length,
      screens: screens.length,
    },
    excluded,
    warnings,
    pages: screens,
  }
}
