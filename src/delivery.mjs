// Only symbolic destinations exist in this model. No address lines are read.
const known = new Set(['home', 'desk'])

export function checkDestination(alias, saved, selected) {
  if (!known.has(alias) || !Array.isArray(saved) ||
      !saved.every(value => known.has(value))) return 'UNVERIFIED'
  const count = saved.filter(value => value === alias).length
  if (!count) return 'NO_MATCH'
  if (count > 1) return 'AMBIGUOUS'
  return selected === alias ? 'SELECTED' : 'UNVERIFIED'
}
