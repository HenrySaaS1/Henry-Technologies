// Only server-side code sets the expected workspace. Profile roles come from the DB.
const scopes = new Map([
  ['loco', ['shared', 'northline', 'greenbelt', 'riverport']],
  ['aviora', ['shared', 'skyline', 'greenfield', 'riverstone']],
  ['harland', ['shared', 'bu120', 'bu125', 'bu140', 'bu150', 'bu180', 'bu190', 'bu220', 'warehouse']],
])
export const managed = slug => scopes.has(slug)
export const validScope = (slug, scope) => scopes.get(slug)?.includes(scope) === true
export function workspaceProfile(user) {
  return managed(user.slug) ? { role: user.role === 'ADMIN' ? 'ADMIN' : 'USER' } : {}
}
export function requireWorkspaceAdmin(slug) {
  if (!managed(slug)) throw new Error('Unknown managed workspace')
  return (req, res, next) => {
    if (!req.account) return res.status(401).json({ok:false, code:'SIGN_IN_REQUIRED'})
    if (req.account.slug !== slug || req.account.role !== 'ADMIN') {
      return res.status(403).json({ok:false, code:slug.toUpperCase() + '_ADMIN_REQUIRED'})
    }
    return next()
  }
}
