import { DEFAULT_PRODUCT_IDS } from './productCatalog.js'

export const managedWorkspace = slug => ['loco', 'harland', 'aviora'].includes(slug)

/** Normalize `/api/auth/me` and auth responses into client `user` shape. */
export function mapUserFromApi(user, tenant = null) {
  if (!user || typeof user.email !== 'string' || !user.email.trim()) return null
  if (managedWorkspace(tenant) && user.slug !== tenant) return null
  if (managedWorkspace(user.slug) && user.role !== 'ADMIN' && user.role !== 'USER') return null
  const company =
    typeof user.company === 'string' && user.company.trim() ? user.company.trim() : 'Workspace'
  const presetRaw = user.dashboardPreset
  const dashboardPreset =
    typeof presetRaw === 'string' && presetRaw.trim() ? presetRaw.trim().toLowerCase() : null

  return {
    email: user.email.trim().toLowerCase(),
    company,
    slug: typeof user.slug === 'string' ? user.slug : 'generic',
    ...(managedWorkspace(user.slug) ? { role: user.role } : {}),
    dashboardPreset,
    products:
      Array.isArray(user.products) && user.products.length > 0 ? user.products : DEFAULT_PRODUCT_IDS,
    planId:
      typeof user.planId === 'string' && ['basic', 'plus', 'premium'].includes(user.planId)
        ? user.planId
        : null,
    createdAt: typeof user.createdAt === 'string' ? user.createdAt : null,
    lastLoginAt: typeof user.lastLoginAt === 'string' ? user.lastLoginAt : null,
    onboardingComplete: user.onboardingComplete === true,
    onboarding: user.onboarding && typeof user.onboarding === 'object' ? user.onboarding : null,
  }
}

// Demo profiles have no server role. Only the backend can authorize a write.
export function canEditWorkspace(user, hasRealSession) {
  return hasRealSession === true && managedWorkspace(user?.slug) && user.role === 'ADMIN'
}

export function canEditLoco(user, hasRealSession) {
  return hasRealSession === true && user?.slug === 'loco' && user.role === 'ADMIN'
}

export function needsWorkspaceSetup(user) {
  return Boolean(user && !user.onboardingComplete && (!managedWorkspace(user.slug) || user.role === 'ADMIN'))
}
