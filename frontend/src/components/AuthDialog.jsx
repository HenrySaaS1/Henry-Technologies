import { useEffect, useRef, useState } from 'react'
import { apiJson, ApiError, isDemoDashboardToken, setToken } from '../apiClient.js'
import { mapUserFromApi } from '../mapUserFromApi.js'
import AuthCaptcha from './AuthCaptcha.jsx'
import './AuthDialog.css'

const paths = {
  close: 'M5 5l14 14M19 5L5 19',
  email: 'M2 5h20v14H2z M2 6l10 7 10-7',
  website: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20',
  phone: 'M6 3H4a2 2 0 0 0-2 2c1 9 8 16 17 17a2 2 0 0 0 2-2v-3a2 2 0 0 0-1.6-2l-4-1-2 2A16 16 0 0 1 8 10l2-2-1-4a2 2 0 0 0-2-1Z',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3',
  eye: 'M1 12Q12-4 23 12Q12 28 1 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M3 3l18 18M9 5Q17 3 23 12l-3 4M5 7l-4 5q6 10 15 7M9 10a3 3 0 0 0 5 5',
  company: 'M3 21h18M5 21V3h11v18M16 9h4v12M8 7h1m3 0h1m-5 4h1m3 0h1M9 21v-6h3v6',
  fullName: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 8 0 1 1 16 0',
  Safety: 'M2 17h20v3H2z M4 17v-2a8 8 0 0 1 6-8M14 7a8 8 0 0 1 6 8v2M10 13V5h4v8',
  Security: 'M12 2l9 4v5q0 7-9 11-9-4-9-11V6z',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
}

function Icon({ name }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor"
    fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

function Field({ name, label, ...props }) {
  return <label className="ha-field">{label}
    <span className="ha-input"><Icon name={name} /><input name={name} required {...props} /></span>
  </label>
}

function PasswordField({ signup = false, confirmation = false }) {
  const [visible, setVisible] = useState(false)
  const [help, setHelp] = useState(false)
  const name = confirmation ? 'confirmPassword' : 'password'
  const id = 'ha-' + name
  const toggleLabel = (visible ? 'Hide ' : 'Show ') + (confirmation ? 'confirmation password' : 'password')
  return <div className="ha-field">
    <div className="ha-row">
      <label htmlFor={id}>{confirmation ? 'Confirm password' : 'Password'}</label>
      {!signup && <button type="button" aria-expanded={help} onClick={() => setHelp(!help)}>Forgot password?</button>}
    </div>
    <div className="ha-input">
      <Icon name="lock" />
      <input id={id} name={name} type={visible ? 'text' : 'password'} required
        autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup && !confirmation ? 8 : undefined}
        placeholder={confirmation ? 'Repeat password' : signup ? 'At least 8 characters' : 'Enter your password'} />
      <button className="ha-icon" type="button" aria-label={toggleLabel}
        onClick={() => setVisible(!visible)}><Icon name={visible ? 'hidden' : 'eye'} /></button>
    </div>
    {help && <p role="status">For password help, email <a href="mailto:info@goaskhenry.com?subject=HENRY%20password%20help">info@goaskhenry.com</a> from your work address.</p>}
  </div>
}

function AuthForm({ signup, managed, tenant, onSignedIn, switchMode, finish }) {
  const [captcha, setCaptcha] = useState('')
  const [generation, setGeneration] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)
  const action = signup ? 'register' : 'login'
  useEffect(() => () => request.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (busy || !captcha || request.current) return
    const form = new FormData(event.currentTarget)
    const body = { email: form.get('email').trim(), password: form.get('password'), captchaToken: captcha }
    if (signup) {
      body.fullName = form.get('fullName').trim()
      body.company = form.get('company').trim()
      body.website = form.get('website').trim()
      body.phone = form.get('phone').trim()
      body.interests = form.getAll('interests')
      const fields = event.currentTarget.elements
      const digits = body.phone.replace(/\D/g, '')
      if (!/^\+?[0-9(). -]+$/.test(body.phone) || digits.length < 7 || digits.length > 15) {
        fields.phone.setCustomValidity('Enter a phone number with 7 to 15 digits.')
        fields.phone.reportValidity()
        return
      }
      if (body.password !== form.get('confirmPassword')) {
        fields.confirmPassword.setCustomValidity('Passwords do not match. Please enter the same password.')
        fields.confirmPassword.reportValidity()
        return
      }
      if (!body.fullName || !body.company) return setError('Enter your full name and company name.')
      if (!body.interests.length) return setError('Select Safety, Security or both.')
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const data = await apiJson('/api/auth/' + action, {
        method: 'POST', token: null, body,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      })
      if (controller.signal.aborted) return
      if (signup) {
        if (data.ok !== true || data.status !== 'PENDING_APPROVAL') throw new Error()
        finish()
        return
      }
      const profile = data.ok === true && mapUserFromApi(data.user, tenant)
      if (!profile || typeof data.token !== 'string' || !data.token.trim() || isDemoDashboardToken(data.token)) {
        throw new Error()
      }
      setToken(data.token)
      onSignedIn(profile)
    } catch (e) {
      if (controller.signal.aborted) return
      setError(e instanceof ApiError ? e.message : 'Could not complete your request. Please verify again and retry.')
      setBusy(false)
      setCaptcha('')
      setGeneration(n => n + 1)
      request.current = null
    }
  }

  return <>
    <h2 id="ha-heading">{signup ? 'Create your account' : 'Welcome back'}</h2>
    {!signup && <p>Sign in to your HENRY account.</p>}
    <form onSubmit={submit} onChange={event => {
      setError('')
      if (!signup) return
      const fields = event.currentTarget.elements
      if (event.target.name === 'phone') fields.phone.setCustomValidity('')
      if (['password', 'confirmPassword'].includes(event.target.name)) fields.confirmPassword.setCustomValidity('')
    }}>
      {signup && <div className="ha-pair">
        <Field name="fullName" label="Full name" placeholder="Your full name" autoComplete="name" maxLength={120} />
        <Field name="company" label="Company name" placeholder="Your company" autoComplete="organization" maxLength={180} />
      </div>}
      <Field name="email" label={signup ? 'Work email' : 'Email address'} type="email"
        autoComplete={signup ? 'email' : 'username'} placeholder="you@company.com" maxLength={254} />
      {signup && <div className="ha-pair">
        <Field name="website" label="Website (optional)" inputMode="url" autoComplete="url"
          placeholder="example.com" autoCapitalize="none" spellCheck={false} maxLength={512} required={false} />
        <Field name="phone" label="Phone number" type="tel" autoComplete="tel" maxLength={32}
          placeholder="+1 202 555 0123" />
      </div>}
      {signup ? <div className="ha-pair">
        <PasswordField signup />
        <PasswordField signup confirmation />
      </div> : <PasswordField />}
      {signup && <fieldset>
        <legend>What do you want to monitor?</legend>
        <p>Select one or both.</p>
        <div className="ha-pair">
          {['Safety', 'Security'].map(item => <label key={item} className="ha-choice">
            <Icon name={item} />{item}<input type="checkbox" name="interests" value={item} />
          </label>)}
        </div>
      </fieldset>}
      <AuthCaptcha key={generation} action={action} onToken={setCaptcha} />
      {error && <p className="ha-error" role="alert">{error}</p>}
      <button className="ha-primary" disabled={!captcha || busy} type="submit">
        {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <Icon name="arrow" />
      </button>
    </form>
    {!managed && <p className="ha-switch">{signup ? 'Already have an account?' : 'Don’t have an account?'}{' '}
      <button disabled={busy} type="button" onClick={switchMode}>{signup ? 'Sign in' : 'Sign up'}</button>
    </p>}
  </>
}

export default function AuthDialog({ initialMode, tenant, managed, onClose, onSignedIn }) {
  const [mode, setMode] = useState(managed ? 'signin' : initialMode)
  const dialog = useRef(null)
  const signup = mode === 'signup'
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    dialog.current.scrollTop = 0
    dialog.current.querySelector('input, .ha-primary')?.focus({ preventScroll: true })
  }, [mode])
  return (
    <dialog className={'ha-dialog ha-' + mode} ref={dialog} aria-labelledby="ha-heading"
      onCancel={onClose} onClick={e => { if (e.target === dialog.current) onClose() }}>
      <div className="ha-body">
        <div className="ha-row">
          <span className="ha-brand">HENRY <span>Technologies</span></span>
          <button type="button" className="ha-icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        {mode === 'pending' ? <>
          <h2 id="ha-heading">Registration received</h2>
          <p>Your request is pending approval. We’ll email you when your HENRY account is ready.</p>
          <button className="ha-primary" type="button" onClick={onClose}>Done</button>
        </> : <AuthForm key={mode} signup={signup} managed={managed} tenant={tenant} onSignedIn={onSignedIn}
          switchMode={() => setMode(signup ? 'signin' : 'signup')} finish={() => setMode('pending')} />}
      </div>
    </dialog>
  )
}
