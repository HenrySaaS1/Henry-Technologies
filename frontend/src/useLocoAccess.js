import { useCallback, useEffect, useRef, useState } from 'react'
import { apiJson, clearAuth, getToken, isDemoDashboardToken } from './apiClient.js'
import { canEditWorkspace, managedWorkspace, mapUserFromApi } from './mapUserFromApi.js'

// Keep the role in memory. Never transfer privileges across accounts or tabs.
export function useLocoAccess(user, setUser) {
  const scope = managedWorkspace(user?.slug) ? user.slug : null
  const email = scope ? user.email : null
  const token = scope ? getToken() : null
  const real = Boolean(token && !isDemoDashboardToken(token))
  const pending = useRef(null)
  const [checking, setChecking] = useState(false)

  const refreshAccess = useCallback(async () => {
    if (!real || token !== getToken()) return
    pending.current?.abort()
    const request = new AbortController()
    pending.current = request
    setChecking(true)
    try {
      const data = await apiJson('/api/auth/me', { token, signal: request.signal })
      if (request.signal.aborted || token !== getToken()) return
      const next = data.ok === true && mapUserFromApi(data.user, scope)
      if (!next || next.email !== email) throw new Error('Invalid company session')
      setUser(next)
    } catch {
      if (request.signal.aborted || token !== getToken()) return
      // Match initial session restore. Never keep stale admin rights on failure.
      clearAuth()
      setUser(null)
    } finally {
      if (pending.current === request) {
        pending.current = null
        setChecking(false)
      }
    }
  }, [email, real, token, setUser, scope])

  useEffect(() => {
    if (!scope) return
    const onStorage = () => {
      if (getToken() !== token) setUser(null)
    }
    const onShow = (event) => {
      if (event.persisted) refreshAccess()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', refreshAccess)
    window.addEventListener('pageshow', onShow)
    return () => {
      pending.current?.abort()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', refreshAccess)
      window.removeEventListener('pageshow', onShow)
    }
  }, [scope, refreshAccess, setUser, token])

  return { canEdit: !scope || (!checking && canEditWorkspace(user, real)), refreshAccess }
}
