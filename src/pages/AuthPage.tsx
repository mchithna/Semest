import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Check, Eye, EyeOff, Loader2, Lock } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { friendlyError } from '@/lib/errors'
import { LIMITS } from '@/lib/limits'
import { hasFinishedOnboarding, rememberOnboarded } from '@/lib/queries/profiles'
import { LOGO_BARS } from '@/lib/brand'
import { loadGuestDraft } from '@/lib/guestDraft'
import { totalCredits } from '@/lib/score'
import { cn } from '@/lib/utils'

const signInSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(LIMITS.signInPasswordMin, 'Password must be at least 6 characters'),
})

const signUpSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z
    .string()
    .max(LIMITS.passwordMax, 'Password must be 72 characters or fewer')
    .refine(
      (value) => value.length >= 10 && /[A-Za-z]/.test(value) && /\d/.test(value),
      'Use 10 or more characters and mix letters and numbers.',
    ),
  agreed: z.boolean().refine((value) => value, 'Agree to the Terms and Privacy Policy to continue.'),
})

type SignInData = z.infer<typeof signInSchema>
type SignUpData = z.infer<typeof signUpSchema>

const STRENGTH_COLORS = [LOGO_BARS[0].color, LOGO_BARS[1].color, LOGO_BARS[2].color, LOGO_BARS[3].color] as const

const STEPS = [
  {
    title: 'Pick a preset or build your degree',
    body: 'Clone a community preset in one tap, or add your own semesters and modules.',
    color: LOGO_BARS[0].color,
  },
  {
    title: 'Add your grades',
    body: 'Enter grades as you get them. Ungraded modules stay out of your GPA.',
    color: LOGO_BARS[1].color,
  },
  {
    title: 'See your class and your target',
    body: 'Watch the ruler place you, then plan the average you need next.',
    color: LOGO_BARS[2].color,
  },
] as const

function nameFromEmail(email: string) {
  const local = email.split('@')[0]?.replace(/[._+-]+/g, ' ').trim() ?? ''
  const titled = local.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
  if (titled.length >= 2) return titled.slice(0, LIMITS.displayName)
  return 'Student'
}

function passwordStrength(password: string) {
  if (!password) return { score: 0, label: '' }
  const letters = /[A-Za-z]/.test(password)
  const numbers = /\d/.test(password)
  const mixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password)
  const symbol = /[^A-Za-z0-9]/.test(password)
  if (password.length >= 12 && letters && numbers && (mixedCase || symbol)) return { score: 4, label: 'Strong' }
  if (password.length >= 10 && letters && numbers) return { score: 3, label: 'Good' }
  if (password.length >= 8) return { score: 2, label: 'Fair' }
  return { score: 1, label: 'Weak' }
}

function draftSummary() {
  const raw = sessionStorage.getItem('semest_guest_draft')
  if (!raw) return null
  try {
    const draft = loadGuestDraft(raw)
    if (!draft || draft.modules.length === 0) return null
    const credits = Math.round(totalCredits(draft.modules) * 10) / 10
    return { count: draft.modules.length, credits: credits.toFixed(1) }
  } catch {
    return null
  }
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.167 6.656 3.58 9 3.58z" />
    </svg>
  )
}

export default function AuthPage() {
  const { session, loading, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'signup' ? 'signup' : 'signin'
  const [showPassword, setShowPassword] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null)
  const [mode, setMode] = useState<'auth' | 'forgot' | 'recovery'>('auth')
  const [resetEmail, setResetEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [resetSent, setResetSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft] = useState(draftSummary)

  const signInForm = useForm<SignInData>({ resolver: zodResolver(signInSchema) })
  const signUpForm = useForm<SignUpData>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { agreed: false },
  })
  const [signupPassword, setSignupPassword] = useState('')
  const strength = passwordStrength(signupPassword)

  const chooseTab = (tab: 'signin' | 'signup') => {
    setSearchParams(tab === 'signup' ? { tab: 'signup' } : {}, { replace: true })
    signInForm.reset()
    signUpForm.reset({ agreed: false })
    setSignupPassword('')
    setShowPassword(false)
  }

  const redirectAfterSignIn = async () => {
    const { data: { session: current } } = await supabase.auth.getSession()
    const userId = current?.user.id
    const { data, error } = await supabase
      .from('profiles')
      .select('onboarded_at')
      .maybeSingle()

    const finished = !error && Boolean(data?.onboarded_at)
    if (finished && userId) rememberOnboarded(userId)
    if (finished || (error && userId && hasFinishedOnboarding(userId))) {
      navigate('/dashboard')
      return
    }
    if (error) {
      navigate('/dashboard')
      return
    }
    navigate('/onboarding')
  }

  const onSignIn = async (data: SignInData) => {
    const { error } = await signIn(data.email, data.password)
    if (error) {
      toast.error(friendlyError(error, "Couldn't sign in. Try again."))
      return
    }
    await redirectAfterSignIn()
  }

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setMode('recovery')
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const onSignUp = async (data: SignUpData) => {
    const { error, needsConfirmation } = await signUp(data.email, data.password, nameFromEmail(data.email))
    if (error) {
      toast.error(friendlyError(error, "Couldn't create the account. Try again."))
      return
    }
    if (needsConfirmation) {
      setConfirmEmail(data.email)
      return
    }
    navigate('/onboarding')
  }

  const continueWithGoogle = async () => {
    setBusy(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth` },
    })
    if (error) {
      setBusy(false)
      toast.error(friendlyError(error, "Couldn't continue with Google. Try again."))
    }
  }

  const sendReset = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: `${window.location.origin}/auth`,
    })
    setBusy(false)
    if (error) {
      toast.error(friendlyError(error, "Couldn't send the reset email. Try again."))
      return
    }
    setResetSent(true)
  }

  const saveNewPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (newPassword.length < LIMITS.passwordMin) {
      toast.error('Password must be at least 8 characters')
      return
    }
    if (newPassword.length > LIMITS.passwordMax) {
      toast.error('Password must be 72 characters or fewer')
      return
    }
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setBusy(false)
    if (error) {
      toast.error(friendlyError(error, "Couldn't update the password. Try again."))
      return
    }
    toast.success('Password updated')
    setMode('auth')
    navigate('/dashboard')
  }

  if (!loading && session && mode !== 'recovery') {
    return <Navigate to="/dashboard" replace />
  }

  if (mode !== 'auth' || confirmEmail) {
    return (
      <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center px-4 py-12">
        <title>{`${mode === 'forgot' ? 'Reset password' : mode === 'recovery' ? 'New password' : 'Check your email'} · Semest`}</title>
        <div className="w-full">
          {confirmEmail && (
            <div className="space-y-4">
              <h1 className="font-display text-4xl font-semibold tracking-tight">Check your email</h1>
              <p className="text-sm text-muted-foreground">
                We sent a confirmation link to {confirmEmail}. Open it, then sign in.
              </p>
              <Button variant="outline" onClick={() => setConfirmEmail(null)}>Back to sign in</Button>
            </div>
          )}
          {mode === 'forgot' && !confirmEmail && (
            <form onSubmit={sendReset} className="space-y-5">
              <h1 className="font-display text-4xl font-semibold tracking-tight">Reset password</h1>
              {resetSent ? (
                <p className="text-sm text-muted-foreground">If that email has an account, a reset link is on its way.</p>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="reset-email">Email</Label>
                  <Input id="reset-email" type="email" required value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} placeholder="you@university.edu" className="rounded-full" />
                </div>
              )}
              {!resetSent && (
                <Button type="submit" disabled={busy} className="h-12 w-full">
                  {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
                  {busy ? 'Sending reset link…' : 'Send reset link'}
                </Button>
              )}
              <Button type="button" variant="ghost" className="w-full" onClick={() => setMode('auth')}>Back</Button>
            </form>
          )}
          {mode === 'recovery' && !confirmEmail && (
            <form onSubmit={saveNewPassword} className="space-y-5">
              <h1 className="font-display text-4xl font-semibold tracking-tight">Choose a new password</h1>
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input id="new-password" type="password" required minLength={LIMITS.passwordMin} maxLength={LIMITS.passwordMax} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" className="rounded-full" />
              </div>
              <Button type="submit" disabled={busy} className="h-12 w-full">
                {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
                {busy ? 'Updating password…' : 'Update password'}
              </Button>
            </form>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl items-start gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16 lg:py-16">
      <title>{`${activeTab === 'signup' ? 'Sign up' : 'Sign in'} · Semest`}</title>
      <section className="mx-auto w-full max-w-md lg:mx-0 lg:max-w-none lg:pt-4">
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          {activeTab === 'signup' ? 'Create your account' : 'Sign in'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {activeTab === 'signup' ? 'Free, and it takes under a minute.' : 'Welcome back. Your degrees are where you left them.'}
        </p>

        <div className="mt-6 inline-flex rounded-full bg-card p-1" role="tablist" aria-label="Account">
          {(['signin', 'signup'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => chooseTab(tab)}
              className={cn(
                'h-9 rounded-full px-5 text-sm transition-colors',
                activeTab === tab ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab === 'signin' ? 'Sign in' : 'Sign up'}
            </button>
          ))}
        </div>

        {activeTab === 'signin' ? (
          <form onSubmit={signInForm.handleSubmit(onSignIn)} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="signin-email">Email</Label>
              <Input
                id="signin-email"
                {...signInForm.register('email')}
                type="email"
                placeholder="you@university.edu"
                autoComplete="email"
                aria-invalid={!!signInForm.formState.errors.email}
                className="rounded-full bg-card"
              />
              {signInForm.formState.errors.email && (
                <p className="text-xs text-destructive">{signInForm.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="signin-password">Password</Label>
              <div className="relative">
                <Input
                  id="signin-password"
                  {...signInForm.register('password')}
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  aria-invalid={!!signInForm.formState.errors.password}
                  className="rounded-full bg-card pr-11"
                />
                <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />
              </div>
              {signInForm.formState.errors.password && (
                <p className="text-xs text-destructive">{signInForm.formState.errors.password.message}</p>
              )}
            </div>
            <button type="button" onClick={() => setMode('forgot')} className="text-sm text-muted-foreground hover:text-foreground">
              Forgot password?
            </button>
            <Button type="submit" disabled={signInForm.formState.isSubmitting} className="h-12 w-full">
              {signInForm.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
              {signInForm.formState.isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
            <OrDivider />
            <GoogleButton busy={busy} onClick={continueWithGoogle} />
          </form>
        ) : (
          <form onSubmit={signUpForm.handleSubmit(onSignUp)} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="signup-email">Email</Label>
              <Input
                id="signup-email"
                {...signUpForm.register('email')}
                type="email"
                placeholder="you@university.edu"
                autoComplete="email"
                aria-invalid={!!signUpForm.formState.errors.email}
                className="rounded-full bg-card"
              />
              {signUpForm.formState.errors.email && (
                <p className="text-xs text-destructive">{signUpForm.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-password">Password</Label>
              <div className="relative">
                <Input
                  id="signup-password"
                  {...signUpForm.register('password', {
                  onChange: (event) => setSignupPassword(event.target.value),
                })}
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  maxLength={LIMITS.passwordMax}
                  aria-invalid={!!signUpForm.formState.errors.password}
                  aria-describedby="signup-password-hint"
                  className="rounded-full bg-card pr-11"
                />
                <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />
              </div>
              <div className="flex items-center gap-3 pt-1" aria-hidden={strength.score === 0}>
                <div className="flex flex-1 gap-1">
                  {STRENGTH_COLORS.map((color, index) => (
                    <span
                      key={color}
                      className="h-1 flex-1 rounded-full bg-foreground/10"
                      style={index < strength.score ? { background: color } : undefined}
                    />
                  ))}
                </div>
                {strength.label && (
                  <span className="text-xs font-medium" style={{ color: STRENGTH_COLORS[strength.score - 1] }}>
                    {strength.label}
                  </span>
                )}
              </div>
              <p id="signup-password-hint" className="text-xs text-muted-foreground">
                {signUpForm.formState.errors.password?.message ?? 'Use 10 or more characters and mix letters and numbers.'}
              </p>
            </div>
            <label className="flex items-start gap-2.5 text-sm text-muted-foreground">
              <input
                type="checkbox"
                {...signUpForm.register('agreed')}
                className="mt-0.5 size-4 rounded border-foreground/30 accent-foreground"
              />
              <span>
                I agree to the <Link to="/terms" className="text-foreground underline underline-offset-2">Terms</Link> and <Link to="/privacy" className="text-foreground underline underline-offset-2">Privacy Policy</Link>.
              </span>
            </label>
            {signUpForm.formState.errors.agreed && (
              <p className="text-xs text-destructive">{signUpForm.formState.errors.agreed.message}</p>
            )}
            <Button type="submit" disabled={signUpForm.formState.isSubmitting} className="h-12 w-full">
              {signUpForm.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
              {signUpForm.formState.isSubmitting ? 'Creating account…' : 'Create account'}
            </Button>
            <OrDivider />
            <GoogleButton busy={busy} onClick={continueWithGoogle} />
          </form>
        )}

        <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          Your grades stay private. There are no ads in your dashboard.
        </p>
      </section>

      <aside className="rounded-[28px] bg-card px-6 py-8 sm:px-10 sm:py-10">
        <h2 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          Your degree in three steps.
        </h2>
        <ol className="mt-10">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-[#10132A]"
                  style={{ background: step.color }}
                >
                  {index + 1}
                </span>
                {index < STEPS.length - 1 && (
                  <span
                    className="my-1 w-0.5 flex-1 rounded-full"
                    style={{ background: `linear-gradient(${step.color}, ${STEPS[index + 1].color})`, minHeight: '2.25rem' }}
                  />
                )}
              </div>
              <div className={cn('pt-0.5', index < STEPS.length - 1 && 'pb-6')}>
                <p className="font-semibold">{step.title}</p>
                <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        {draft && (
          <div className="mt-8 flex items-start gap-3 rounded-2xl bg-background px-4 py-4">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[#16383C] text-[#38B6C9]">
              <Check className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold">Your draft semester is waiting</p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {draft.count} {draft.count === 1 ? 'module' : 'modules'}, {draft.credits} credits from the calculator. It is saved when you sign up.
              </p>
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={shown ? 'Hide password' : 'Show password'}
      onClick={onToggle}
      className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
    >
      {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  )
}

function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-foreground/15" />
      or
      <span className="h-px flex-1 bg-foreground/15" />
    </div>
  )
}

function GoogleButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" disabled={busy} onClick={onClick} className="h-12 w-full">
      {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <GoogleMark />}
      Continue with Google
    </Button>
  )
}
