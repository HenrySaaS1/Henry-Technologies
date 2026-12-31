import { useState, useEffect, useLayoutEffect, useCallback } from 'react'
import { BrowserRouter } from 'react-router-dom'
import ClientDashboard from './ClientDashboard.jsx'
import ClientOnboarding from './ClientOnboarding.jsx'

import ProductsPage from './pages/ProductsPage.jsx'
import CaseStudiesPage from './pages/CaseStudiesPage.jsx'
import PricingPage from './pages/PricingPage.jsx'
import VideoLibraryPage from './pages/VideoLibraryPage.jsx'
import HomePage from './pages/HomePage.jsx'
import ComputerVisionTestPage from './pages/ComputerVisionTestPage.jsx'
import RobotTrainingTestPage from './pages/RobotTrainingTestPage.jsx'

import SiteHeader, {
  SHOW_NAV_PRICING_LINK,
} from './components/SiteHeader.jsx'

import SiteFooter from './components/SiteFooter.jsx'
import RequestDemoSection from './components/RequestDemoSection.jsx'
import RequestDemoIntroSection from './components/RequestDemoIntroSection.jsx'

import AuthDialog from './components/AuthDialog.jsx'
import { mapUserFromApi, managedWorkspace, needsWorkspaceSetup } from './mapUserFromApi.js'
import { useLocoAccess } from './useLocoAccess.js'
import { AUTH_BYPASS, bypassDemoUser } from './authBypass.js'
import {
  apiJson,
  clearAuth,
  avioraApexDashboardPath,
  clientDashboardBasename,
  getTenantSlug,
  getToken,
  harlandApexDashboardPath,
  isAvioraTenantHostname,
  isAvioraWorkspaceUser,
  isDemoDashboardToken,
  isHarlandTenantHostname,
  isHarlandWorkspaceUser,
} from './apiClient.js'
const BOOK_DEMO_URL = 'https://larrya-dostiglobal61.zohobookings.com/#/yourbusinessname'

function App() {
  const isRobotTrainingTestPage =
    typeof window !== 'undefined' &&
    /^\/robot-training-test\/?$/.test(window.location.pathname)
  const isPricingPage =
    typeof window !== 'undefined' &&
    /\/pricing\/?$/.test(window.location.pathname)
  const isProductsPage =
    typeof window !== 'undefined' &&
    /\/products\/?$/.test(window.location.pathname)
  const isCaseStudiesPage =
    typeof window !== 'undefined' &&
    /\/case-studies\/?$/.test(window.location.pathname)
  const isVideoLibraryPage =
    typeof window !== 'undefined' &&
    /^\/videos\/?$/.test(window.location.pathname)
  const isPublicSubpage = isPricingPage || isProductsPage || isCaseStudiesPage || isVideoLibraryPage
  const isOnboardingPage =
    typeof window !== 'undefined' && /\/onboarding\/?$/.test(window.location.pathname)

  const [showCaseDemo, setShowCaseDemo] = useState(false)
  const [form, setForm] = useState({
    name: '',
    email: '',
    companyName: '',
    interest: 'Smart Monitoring Setup',
    notes: '',
  })
  const [status, setStatus] = useState('')
  const [currentUser, setCurrentUser] = useState(() => (AUTH_BYPASS ? bypassDemoUser() : null))
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const tenantSlug = getTenantSlug()
  const managedTenant = managedWorkspace(tenantSlug)
  const [authMode, setAuthMode] = useState(() => {
    if (typeof window === 'undefined' || isPublicSubpage) return null
    const mode = new URLSearchParams(window.location.search).get('auth')
    if (mode !== 'signin' && mode !== 'signup') return null
    return managedTenant ? 'signin' : mode
  })
  const needsSetup = needsWorkspaceSetup(currentUser)
  const { canEdit, refreshAccess } = useLocoAccess(currentUser, setCurrentUser)
  useLayoutEffect(() => {
    if (!isProductsPage || typeof window === 'undefined') return undefined

    const hashId = () => {
      const raw = String(window.location.hash || '').replace(/^#/, '')
      return raw ? decodeURIComponent(raw) : ''
    }

    const topOffset = () => {
      const topbar = document.querySelector('.topbar')
      return (topbar ? topbar.getBoundingClientRect().height : 72) + 16
    }

    const scrollToId = (id, behavior) => {
      const el = document.getElementById(id)
      if (!el) return false
      const top = el.getBoundingClientRect().top + window.scrollY - topOffset()
      window.scrollTo({ top: Math.max(0, top), behavior })
      return true
    }

    const prevRestoration = window.history.scrollRestoration
    let attempts = 0
    let cancelled = false
    let timeoutId = 0

    const finish = () => {
      window.history.scrollRestoration = prevRestoration
    }

    const run = () => {
      if (cancelled) return
      const id = hashId()
      if (!id) {
        finish()
        return
      }
      window.history.scrollRestoration = 'manual'
      const behavior = attempts === 0 ? 'smooth' : 'auto'
      if (scrollToId(id, behavior)) {
        finish()
        return
      }
      attempts += 1
      if (attempts < 40) {
        timeoutId = window.setTimeout(run, 50)
      } else {
        finish()
      }
    }

    run()

    const onHashChange = () => {
      attempts = 0
      if (timeoutId) window.clearTimeout(timeoutId)
      run()
    }
    window.addEventListener('hashchange', onHashChange)

    return () => {
      cancelled = true
      if (timeoutId) window.clearTimeout(timeoutId)
      window.removeEventListener('hashchange', onHashChange)
      window.history.scrollRestoration = prevRestoration
    }
  }, [isProductsPage])

  useEffect(() => {
    if (AUTH_BYPASS) return

    const ac = new AbortController()

      ; (async () => {
        const tokenSnapshot = getToken()
        if (!tokenSnapshot) return

        if (isDemoDashboardToken(tokenSnapshot)) {
          clearAuth()
          return
        }

        try {
          const data = await apiJson('/api/auth/me', { signal: ac.signal })
          if (ac.signal.aborted) return
          // Ignore stale responses if the user signed in/out while this request was in flight
          if (getToken() !== tokenSnapshot) return
          const u = data.ok === true && mapUserFromApi(data.user, tenantSlug)
          if (u) setCurrentUser(u)
          else clearAuth()
        } catch (e) {
          if (ac.signal.aborted || e?.name === 'AbortError') return
          if (getToken() === tokenSnapshot) clearAuth()
        }
      })()

    return () => ac.abort()
  }, [managedTenant, tenantSlug])

  /**
   * After sign-in, normalize the apex URL to the tenant dashboard or setup route.
   * Harland subdomain hosts keep the root URL (no `/harland` prefix).
   */
  useEffect(() => {
    if (!currentUser || typeof window === 'undefined') return

    const host = window.location.hostname
    const onHarlandHost = isHarlandTenantHostname(host)
    const onAvioraHost = isAvioraTenantHostname(host)

    const path = window.location.pathname.replace(/\/+$/, '') || '/'
    const allow = (p) => path === p || path.startsWith(`${p}/`)
    if (path === '/videos') return
    if (managedWorkspace(currentUser.slug)) {
      const base = clientDashboardBasename(currentUser)
      if (needsSetup && !isOnboardingPage && !isPublicSubpage && !isRobotTrainingTestPage && path !== '/test') {
        window.location.replace(base === '/' ? '/onboarding' : base + '/onboarding')
      } else if (!needsSetup && (isOnboardingPage || (path === '/' && base !== '/'))) {
        window.location.replace(base)
      }
      return
    }
    if (allow('/onboarding') || allow('/pricing') || allow('/products') || allow('/case-studies')) return

    const harlandUser = isHarlandWorkspaceUser(currentUser)
    const avioraUser = isAvioraWorkspaceUser(currentUser)

    if (harlandUser && !onHarlandHost) {
      if (path === '/harland' || path.startsWith('/harland/')) return
      if (path === '/' || path === '/aviora' || path.startsWith('/aviora/')) {
        window.location.replace(harlandApexDashboardPath())
      }
      return
    }

    if (avioraUser && !onAvioraHost) {
      if (path === '/aviora' || path.startsWith('/aviora/')) return
      if (path === '/' || path === '/harland' || path.startsWith('/harland/')) {
        window.location.replace(avioraApexDashboardPath())
      }
    }
  }, [currentUser, needsSetup, isOnboardingPage, isPublicSubpage, isRobotTrainingTestPage])

  useEffect(() => {
    if (AUTH_BYPASS || managedWorkspace(currentUser?.slug)) return
    if (!currentUser || currentUser.onboardingComplete) return
    if (typeof window === 'undefined') return
    const path = window.location.pathname
    if (
      path === '/onboarding' ||
      path === '/onboarding/' ||
      path === '/test' ||
      path === '/test/' ||
      isRobotTrainingTestPage
    ) return
    window.location.replace('/onboarding')
  }, [currentUser, isRobotTrainingTestPage])

  const signOut = useCallback(() => {
    clearAuth()
    setCurrentUser(null)
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.replace(/\/+$/, '') || '/'
      if (p === '/loco' || p.startsWith('/loco/') || p === '/harland' || p.startsWith('/harland/') || p === '/aviora' || p.startsWith('/aviora/')) {
        window.location.replace('/')
      }
    }
  }, [])

  const enterBypassWorkspace = () => {
    setCurrentUser(bypassDemoUser())
  }

  const openBookDemo = () => {
    if (typeof window !== 'undefined') {
      window.location.assign(BOOK_DEMO_URL)
    }
  }

  const updateField = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const submitContact = async (event) => {
    event.preventDefault()
    setStatus('Submitting...')
    try {
      await apiJson('/api/contact', { method: 'POST', body: form })
      setStatus('Thanks! We received your demo request and will be in touch.')
      setForm({
        name: '',
        email: '',
        companyName: '',
        interest: 'Smart Monitoring Setup',
        notes: '',
      })
    } catch (error) {
      setStatus(error.message)
    }
  }

  const openCaseDemoModal = (caseStudyTitle) => {
    setStatus('')
    setForm((current) => ({
      ...current,
      notes: current.notes || `Interested in "${caseStudyTitle}" case study.`,
    }))
    setShowCaseDemo(true)
  }

  const closeCaseDemoModal = () => {
    setShowCaseDemo(false)
    setStatus('')
  }

  const openAuthFromAnyPage = (mode = 'signin') => {
    if (typeof window === 'undefined') return
    if (!isPublicSubpage) {
      setAuthMode(managedTenant ? 'signin' : mode)
      return
    }
    window.location.assign(`/?auth=${mode}`)
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (isPublicSubpage) return
    const params = new URLSearchParams(window.location.search)
    const auth = params.get('auth')
    if (auth !== 'signin' && auth !== 'signup') return
    params.delete('auth')
    const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash || ''}`
    window.history.replaceState({}, '', next || '/')
  }, [isPublicSubpage])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => {
      if (window.innerWidth > 900) setMobileMenuOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const renderMobileMenu = (links) => {
    if (!mobileMenuOpen) return null
    const goTo = (href) => {
      setMobileMenuOpen(false)
      if (typeof window !== 'undefined') {
        window.location.assign(href)
      }
    }
    return (
      <section className="mobile-menu-overlay" onClick={() => setMobileMenuOpen(false)}>
        <nav className="mobile-menu" aria-label="Mobile navigation" onClick={(e) => e.stopPropagation()}>
          {links.map((item) => (
            <button
              key={`${item.href}-${item.label}`}
              type="button"
              className="mobile-menu-link"
              onClick={() => goTo(item.href)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </section>
    )
  }

  const mobileNavLinks = [
    { href: '/products', label: 'Products' },
    { href: '/products', label: '• SnapShot' },
    { href: '/products#safety', label: '   ◦ Safety' },
    { href: '/products#security', label: '   ◦ Security' },
    { href: '/products#systems', label: '   ◦ Systems' },
    { href: '/products#status', label: '   ◦ Status' },
    /* { href: '/case-studies', label: 'CASE STUDIES' }, */
    { href: '/videos', label: 'VIDEOS' },
    { href: '/#about', label: 'ABOUT' },
    ...(SHOW_NAV_PRICING_LINK ? [{ href: '/pricing', label: 'PRICING' }] : []),
    { href: '/#request-demo', label: 'CONTACT' },
  ]

  if (isRobotTrainingTestPage) return <RobotTrainingTestPage />

  // HENRY Computer Vision Test Dashboard
  if (
    typeof window !== 'undefined' &&
    /^\/test\/?$/.test(window.location.pathname)
  ) {
    return <ComputerVisionTestPage />
  }

  if (needsSetup && isOnboardingPage) {
    return (
      <div className="page page--onboarding">
        <ClientOnboarding
          canEdit={canEdit}
          refreshAccess={refreshAccess}
          user={currentUser}
          onComplete={(u) => {
            setCurrentUser(u)
            if (typeof window !== 'undefined') {
              if (managedWorkspace(u.slug)) {
                window.location.replace(clientDashboardBasename(u))
                return
              }
              const host = window.location.hostname
              const apexHarland = isHarlandWorkspaceUser(u) && !isHarlandTenantHostname(host)
              const apexAviora = isAvioraWorkspaceUser(u) && !isAvioraTenantHostname(host)
              window.location.replace(
                apexHarland ? harlandApexDashboardPath() : apexAviora ? avioraApexDashboardPath() : '/',
              )
            }
          }}
          onSignOut={signOut}
        />
      </div>
    )
  }

  if (needsSetup && !(managedWorkspace(currentUser.slug) && isPublicSubpage)) {
    return (
      <div className="page page--onboarding-wait" aria-live="polite">
        <p className="onboarding-wait-text">Opening workspace setup…</p>
      </div>
    )
  }

  const currentPath =
    typeof window !== 'undefined'
      ? window.location.pathname.replace(/\/+$/, '') || '/'
      : '/'

  const dashboardBase = currentUser ? clientDashboardBasename(currentUser) : ''
  const isDashboardPage =
    currentUser &&
    dashboardBase &&
    (dashboardBase === '/' || currentPath === dashboardBase || currentPath.startsWith(`${dashboardBase}/`))

  if (isDashboardPage && !isOnboardingPage && !isPublicSubpage) {
    return (
      <BrowserRouter basename={dashboardBase}>
        <div className="page page--client">
          <ClientDashboard refreshAccess={refreshAccess} canEdit={canEdit} key={currentUser.email} user={currentUser} onSignOut={signOut} />
        </div>
      </BrowserRouter>
    )
  }

  if (isPricingPage || isVideoLibraryPage) {
    return (
      <div className="page">

        <SiteHeader
          allowSignup={!managedTenant}
          currentUser={currentUser}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          mobileNavLinks={mobileNavLinks}
          renderMobileMenu={renderMobileMenu}
          openAuthFromAnyPage={openAuthFromAnyPage}
          signOut={signOut}
        />

        {isVideoLibraryPage ? <VideoLibraryPage /> : <PricingPage />}

        <SiteFooter />

      </div>
    )
  }

  if (isProductsPage) {
    return (
      <div className="page">
        <SiteHeader
          allowSignup={!managedTenant}
          currentUser={currentUser}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          mobileNavLinks={mobileNavLinks}
          renderMobileMenu={renderMobileMenu}
          openAuthFromAnyPage={openAuthFromAnyPage}
          signOut={signOut}
        />

        <ProductsPage
          openBookDemo={openBookDemo}
        />

        <RequestDemoIntroSection />

        <RequestDemoSection
          form={form}
          status={status}
          updateField={updateField}
          submitContact={submitContact}
        />

        <SiteFooter />
      </div>
    )
  }

  if (isCaseStudiesPage) {
    return (
      <div className="page page-case-studies">
        <SiteHeader
          allowSignup={!managedTenant}
          currentUser={currentUser}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          mobileNavLinks={mobileNavLinks}
          renderMobileMenu={renderMobileMenu}
          openAuthFromAnyPage={openAuthFromAnyPage}
          signOut={signOut}
        />

        <CaseStudiesPage
          showCaseDemo={showCaseDemo}
          openCaseDemoModal={openCaseDemoModal}
          closeCaseDemoModal={closeCaseDemoModal}
          form={form}
          status={status}
          updateField={updateField}
          submitContact={submitContact}
        />

        <RequestDemoIntroSection />

        <RequestDemoSection
          form={form}
          status={status}
          updateField={updateField}
          submitContact={submitContact}
        />

        <SiteFooter />
      </div>
    )
  }

  return (
    <div className="page">
      <SiteHeader
        allowSignup={!managedTenant}
        currentUser={currentUser}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        mobileNavLinks={mobileNavLinks}
        renderMobileMenu={renderMobileMenu}
        openAuthFromAnyPage={openAuthFromAnyPage}
        signOut={signOut}
      />

      <HomePage
        authBypass={AUTH_BYPASS}
        onGetStarted={() =>
          AUTH_BYPASS
            ? enterBypassWorkspace()
            : document.getElementById('request-demo')?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            })
        }
      />

      {authMode && (
        <AuthDialog initialMode={authMode} tenant={tenantSlug} managed={managedTenant}
          onClose={() => setAuthMode(null)}
          onSignedIn={(user) => {
            setCurrentUser(user)
            setAuthMode(null)
          }} />
      )}

      <RequestDemoIntroSection />

      <RequestDemoSection
        form={form}
        status={status}
        updateField={updateField}
        submitContact={submitContact}
      />

      <SiteFooter />
    </div>
  )
}

export default App
