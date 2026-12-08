'use client'

import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowRight, LockKeyhole, MessageCircle, Users } from 'lucide-react'

type AuthMode = 'signin' | 'signup'

function authMessage(error: unknown) {
  const { code, status, message } = (error ?? {}) as {
    code?: string
    status?: number
    message?: string
  }
  if (code === 'email_not_confirmed') return 'Confirma tu correo desde el enlace que te enviamos.'
  if (code === 'over_request_rate_limit' || status === 429) return 'Demasiados intentos. Espera un momento y vuelve a probar.'
  if (code === 'invalid_credentials') return 'Correo o contraseña incorrectos.'
  if (code === 'user_already_exists') return 'No se pudo crear la cuenta con esos datos.'
  if (message?.toLowerCase().includes('username')) return 'Ese nombre de usuario ya está en uso.'
  return 'No se pudo completar la solicitud. Revisa los datos y vuelve a intentarlo.'
}

export function AuthScreen() {
  const router = useRouter()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    setNotice(null)
    const supabase = createClient()

    try {
      if (mode === 'signup') {
        const cleanUsername = username.trim().replace(/^@/, '')
        if (!/^[\p{L}\p{N}_.-]{2,32}$/u.test(cleanUsername)) {
          setError('Usa 2–32 caracteres: letras, números, punto, guion o guion bajo.')
          return
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo:
              process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ??
              `${window.location.origin}/auth/callback`,
            data: { username: cleanUsername },
          },
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setNotice('Revisa tu correo para confirmar la cuenta y activar la sesión.')
          return
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInError) throw signInError
      }
      router.refresh()
    } catch (caught) {
      setError(authMessage(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-layout">
        <section className="auth-intro">
          <div className="brand-lockup">
            <span className="brand-mark"><MessageCircle aria-hidden="true" /></span>
            <span>lobby<span className="brand-dot">.</span></span>
          </div>
          <div className="auth-copy">
            <p className="eyebrow">CONVERSACIONES QUE AVANZAN</p>
            <h1>Un espacio para estar <span>en común.</span></h1>
            <p className="auth-lede">Tus grupos, tus ideas y las personas importantes. Todo en tiempo real, sin perder el hilo.</p>
          </div>
          <div className="auth-benefits">
            <div><Users aria-hidden="true" /><span>Grupos abiertos para descubrir</span></div>
            <div><LockKeyhole aria-hidden="true" /><span>Sesiones privadas con Supabase Auth</span></div>
          </div>
          <p className="auth-footer-note">Un buen lugar para ponerse al día.</p>
        </section>

        <section className="auth-panel" aria-labelledby="auth-title">
          <div className="auth-card">
            <div className="auth-tabs" role="tablist" aria-label="Acceso a Lobby">
              <button className={mode === 'signin' ? 'auth-tab active' : 'auth-tab'} role="tab" aria-selected={mode === 'signin'} onClick={() => { setMode('signin'); setError(null); setNotice(null) }}>Iniciar sesión</button>
              <button className={mode === 'signup' ? 'auth-tab active' : 'auth-tab'} role="tab" aria-selected={mode === 'signup'} onClick={() => { setMode('signup'); setError(null); setNotice(null) }}>Crear cuenta</button>
            </div>
            <p className="eyebrow auth-eyebrow">{mode === 'signin' ? 'QUÉ BUENO VERTE' : 'UN NUEVO COMIENZO'}</p>
            <h2 id="auth-title">{mode === 'signin' ? 'Vuelve a la conversación.' : 'Encuentra tu gente.'}</h2>
            <p className="auth-description">{mode === 'signin' ? 'Inicia sesión para volver a tus grupos.' : 'Crea tu cuenta para empezar a conversar.'}</p>
            <form onSubmit={handleSubmit} className="auth-form">
              {mode === 'signup' && (
                <label className="field-label" htmlFor="username">Nombre de usuario
                  <span className="input-wrap"><span className="input-prefix">@</span><input id="username" autoComplete="nickname" maxLength={32} minLength={2} required value={username} onChange={(event) => setUsername(event.target.value)} placeholder="tu.nombre" /></span>
                </label>
              )}
              <label className="field-label" htmlFor="email">Correo electrónico
                <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@correo.com" />
              </label>
              <label className="field-label" htmlFor="password">Contraseña
                <input id="password" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Al menos 8 caracteres" />
              </label>
              {error && <p className="form-feedback error" role="alert">{error}</p>}
              {notice && <p className="form-feedback success" role="status">{notice}</p>}
              <button className="primary-button auth-submit" type="submit" disabled={pending}>
                {pending ? 'Un momento…' : mode === 'signin' ? 'Entrar al workspace' : 'Crear mi cuenta'}
                {!pending && <ArrowRight aria-hidden="true" />}
              </button>
            </form>
            <p className="auth-smallprint">Tu correo y contraseña se gestionan de forma segura con Supabase Auth. Tu username será visible para los demás miembros.</p>
          </div>
          <p className="auth-panel-foot">Al continuar, aceptas usar Lobby con respeto y buena intención.</p>
        </section>
      </div>
    </main>
  )
}
