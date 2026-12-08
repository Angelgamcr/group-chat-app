import Link from 'next/link'

export default function AuthErrorPage() {
  return (
    <main className="flex min-h-svh items-center justify-center px-6">
      <section className="auth-card w-full max-w-md p-8 text-center">
        <p className="eyebrow">GROUPCHAT / AUTH</p>
        <h1 className="mt-5 text-2xl font-semibold">No pudimos confirmar tu cuenta</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          El enlace puede haber caducado. Vuelve a iniciar sesión o solicita un nuevo enlace de confirmación.
        </p>
        <Link className="primary-button mt-7 inline-flex" href="/">Volver al inicio</Link>
      </section>
    </main>
  )
}
