import { useEffect, useRef, useState } from 'react'
import { apiJson } from '../apiClient.js'

let loading
function loadWidget() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      const fail = () => {
        clearTimeout(timer)
        script.remove()
        loading = undefined
        reject(new Error('Verification unavailable'))
      }
      const timer = setTimeout(fail, 15000)
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onerror = fail
      script.onload = () => {
        clearTimeout(timer)
        if (!window.turnstile) return fail()
        resolve(window.turnstile)
      }
      document.head.append(script)
    })
  }
  return loading
}

export default function AuthCaptcha({ action, onToken }) {
  const node = useRef(null)
  const [state, setState] = useState('loading')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let widget
    const fail = () => {
      if (!signal.aborted) {
        onToken('')
        setState('failed')
      }
      return true
    }
    async function start() {
      const data = await apiJson('/api/auth/captcha', {
        token: null, signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      })
      if (signal.aborted) return
      if (!data.siteKey) return fail()
      const api = await loadWidget()
      if (signal.aborted) return
      setState('ready')
      widget = api.render(node.current, {
        sitekey: data.siteKey, action, theme: 'dark',
        size: node.current.clientWidth < 300 ? 'compact' : 'flexible',
        callback: token => { if (!signal.aborted) onToken(token) },
        'expired-callback': () => { if (!signal.aborted) onToken('') },
        'refresh-expired': 'auto', retry: 'never',
        'error-callback': fail, 'timeout-callback': fail,
        'unsupported-callback': fail,
      })
    }
    start().catch(fail)
    return () => {
      controller.abort()
      if (widget != null) window.turnstile?.remove(widget)
    }
  }, [action, attempt, onToken])
  return (
    <div className="ha-captcha">
      <div ref={node} hidden={state === 'failed'} />
      {state === 'loading' && <span role="status">Loading verification…</span>}
      {state === 'failed' && <span role="alert">Verification unavailable.{' '}
        <button type="button" onClick={() => { setState('loading'); retry(n => n + 1) }}>Try again</button>
      </span>}
    </div>
  )
}
