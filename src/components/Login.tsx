import { lazy, Suspense, useState } from 'react'
import { useForm } from 'react-hook-form'
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth'

import {
  FiAlertCircle,
  FiArrowRight,
  FiCheckCircle,
  FiGitPullRequest,
  FiGrid,
  FiLink,
  FiLock,
  FiMail,
  FiTerminal,
} from 'react-icons/fi'

import Decorative from './Decorative'
import Field from './Field'
import Title from './Title'
import { auth } from '../firebase'
import { describeAuthError } from '../lib/authErrors'
import { linkButton, primaryButton } from '../lib/ui'

/** three.js is ~547 kB and this is a page two people visit. Lazy, like
 *  CatchupScene - the backdrop arrives after the form is already usable, and
 *  never at all if the chunk fails to load. */
const AgentField = lazy(() => import('./AgentField'))

/** 1024px is Tailwind's `lg`, matching `hidden lg:flex` on the brand column
 *  and the media query in auth.css - all three must agree.
 *
 *  The brand column is display:none below this width, so the canvas would
 *  mount into a zero-sized box and pull 530 kB of three.js onto a phone for
 *  nothing. Read once: this is a page you arrive at, not one that gets resized
 *  mid-session, and re-mounting a WebGL context on every drag of a window edge
 *  would be worse than not reacting. */
const WIDE = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches

const SUBMIT = `mt-[22px] inline-flex items-center justify-center gap-2 ${primaryButton}`
const LINK = `${linkButton} text-[13px] hover:underline`
const NOTE = 'mb-[14px] text-[12.5px] leading-[1.6] text-text-muted'
const MESSAGE =
  'mb-[14px] flex items-start gap-2 rounded-s border px-[11px] py-[9px] text-[12.5px] leading-[1.5]'

type Mode = 'signin' | 'reset' | 'request'

interface Fields {
  email: string
  password: string
}

/** What each mode calls itself and what its button does. Kept as data so the
 *  heading, the button and the busy label cannot drift out of step. */
const MODES: Record<Mode, { title: string; action: string; busy: string }> = {
  signin: { title: 'Sign in', action: 'Sign in', busy: 'Signing in…' },
  reset: { title: 'Reset your password', action: 'Send reset link', busy: 'Sending…' },
  request: { title: 'Request access', action: 'Copy request', busy: 'Copy request' },
}

const EMAIL_RULES = {
  required: 'Enter your email address.',
  pattern: { value: /^\S+@\S+\.\S+$/, message: 'That does not look like an email address.' },
}

/**
 * The door to the archive.
 *
 * Three modes on one panel, because they are the same conversation: prove who
 * you are, recover the means to, or ask to be let in at all.
 *
 * There is no self-registration. Sign-up is switched off in the Firebase
 * console and an admin creates each account with a role (`agentprobe member
 * add`), so "Request access" says that plainly instead of offering a form that
 * would fail with `auth/admin-restricted-operation`, and it sends nothing:
 * there is no backend to receive a request, and a button that silently does
 * nothing is worse than one that explains itself.
 *
 * This is also the first page anyone sees - nothing on the site is readable
 * signed out except a page someone shared by link - so it has to say what the
 * place is, not only ask for a password.
 */
export default function Login() {
  const [mode, setMode] = useState<Mode>('signin')
  const [failure, setFailure] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [copied, setCopied] = useState(false)

  const { register, handleSubmit, formState, setFocus } = useForm<Fields>({
    defaultValues: { email: '', password: '' },
    mode: 'onSubmit',
  })
  const { errors, isSubmitting } = formState

  const go = (next: Mode) => {
    setMode(next)
    setFailure('')
    setSentTo('')
    setCopied(false)
    // The heading changes but the fields look similar, so move focus to prove
    // the mode actually changed for anyone not watching the heading.
    setTimeout(() => setFocus('email'), 0)
  }

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFailure('')
    const address = email.trim()
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, address, password)
        return // the auth listener in App swaps this whole view out
      }
      await sendPasswordResetEmail(auth, address)
      setSentTo(address)
    } catch (err) {
      setFailure(describeAuthError(err, mode === 'reset' ? 'reset' : 'signin'))
    }
  })

  /* Through handleSubmit, so the address is validated before it is copied.
   * Reading the field directly would copy whatever is there - an empty field
   * produced "Please add  to the Agentix viewer list.", a broken sentence
   * with a blank in it, and copied it happily. This also gives the field its
   * error message, since nothing else in this mode ever ran validation. */
  const copyRequest = handleSubmit(async ({ email }) => {
    setFailure('')
    try {
      await navigator.clipboard.writeText(
        `Please add ${email.trim()} to Agentix as a guest (or collaborator, if I need the sessions).`,
      )
      setCopied(true)
    } catch {
      setFailure('Could not reach the clipboard. Select the address and copy it by hand.')
    }
  })

  const copy = MODES[mode]

  return (
    /* The whole page is utilities: no stylesheet of its own. Two columns once
       there is room for the brand panel to say something without squeezing the
       form; below that a short header says the same in a line, so a phone
       never lands on a bare form with no idea where it is. `lg` is 1024px and
       WIDE must agree with it. */
    <div className="tw-scope grid min-h-dvh grid-cols-1 bg-ground lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
      <Title>Sign in</Title>

      <aside className="relative hidden overflow-hidden border-r border-line bg-navy p-12 lg:flex lg:flex-col">
        {WIDE && (
          <Decorative>
            <Suspense fallback={null}>
              <AgentField />
            </Suspense>
          </Decorative>
        )}

        <Wordmark />

        <div className="relative z-[1] mt-auto max-w-[520px]">
          <p className="m-0 text-[30px] leading-[1.25] font-semibold tracking-[-0.025em] text-text">
            Every session your agents run, kept where you can read it back.
          </p>

          <ul className="mt-9 grid list-none gap-5 p-0">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-10 flex-none place-items-center rounded-[10px] border border-line-lit bg-ground/60 text-hue">
                  <Icon size={18} aria-hidden />
                </span>
                <span>
                  <span className="block text-[14.5px] font-semibold text-text">{title}</span>
                  <span className="mt-1 block text-[13.5px] leading-[1.55] text-text-2">
                    {text}
                  </span>
                </span>
              </li>
            ))}
          </ul>

          <p className="mt-10 flex items-center gap-2 border-t border-line pt-5 text-[12.5px] text-text-muted">
            <FiLink size={13} aria-hidden className="flex-none" />
            Someone shared a page with you? Its link opens without signing in.
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* The brand panel in one band, for screens too narrow for two columns. */}
        <header className="relative overflow-hidden border-b border-line bg-navy px-5 pt-7 pb-6 lg:hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-hue/20 blur-3xl"
          />
          <Wordmark />
          <p className="relative mt-4 mb-0 max-w-[30ch] text-[17px] leading-[1.4] font-semibold tracking-[-0.015em] text-text">
            Every session your agents run, kept where you can read it back.
          </p>
          <ul className="relative mt-4 flex list-none flex-wrap gap-2 p-0">
            {FEATURES.map(({ icon: Icon, title }) => (
              <li
                key={title}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-lit bg-ground/50 px-3 py-1 text-[12px] text-text-2"
              >
                <Icon size={12} aria-hidden className="text-hue" />
                {title}
              </li>
            ))}
          </ul>
        </header>

        <main className="grid flex-1 place-items-center px-5 py-10 lg:px-12">
          <div className="w-full max-w-[400px] lg:rounded-[14px] lg:border lg:border-line lg:bg-surface lg:p-9 lg:shadow-[0_24px_60px_-30px_rgba(0,0,0,0.6)]">
            <section aria-labelledby="auth-heading">
              <span
                aria-hidden
                className="mb-5 grid size-11 place-items-center rounded-[12px] border border-line-lit bg-raised text-hue"
              >
                <FiLock size={18} />
              </span>
              <h1
                className="m-0 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-text"
                id="auth-heading"
              >
                {copy.title}
              </h1>
              {mode === 'signin' && (
                <p className="mt-[7px] text-[13.5px] leading-[1.55] text-text-muted">
                  Members only. An admin creates each account.
                </p>
              )}

              {mode === 'request' ? (
                <>
                  <p className={NOTE + ' mt-6'}>
                    Accounts are not created here. An admin adds your address as a guest
                    (documents), collaborator (documents and sessions) or admin, and sends you a
                    link to set a password.
                  </p>

                  <Field
                    label="Your email"
                    icon={FiMail}
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    registration={register('email', {
                      ...EMAIL_RULES,
                      required: 'Enter the address you want added.',
                    })}
                    error={errors.email?.message}
                  />

                  {failure && (
                    <p className={MESSAGE + ' border-err/30 bg-err-soft text-err'} role="alert">
                      <FiAlertCircle aria-hidden className="mt-[2px] flex-none" />
                      <span>{failure}</span>
                    </p>
                  )}

                  <button className={SUBMIT} type="button" onClick={copyRequest}>
                    {copied ? 'Copied' : copy.action}
                  </button>

                  <p className={NOTE + ' mt-3 mb-0'}>
                    Nothing is sent from this page. Copying puts one line on your clipboard to pass
                    to an admin.
                  </p>
                </>
              ) : (
                <form onSubmit={onSubmit} noValidate className="mt-6">
                  <Field
                    label="Email"
                    icon={FiMail}
                    type="email"
                    autoComplete="username"
                    autoFocus
                    registration={register('email', EMAIL_RULES)}
                    error={errors.email?.message}
                  />

                  {mode === 'signin' && (
                    <Field
                      label="Password"
                      icon={FiLock}
                      type="password"
                      autoComplete="current-password"
                      registration={register('password', { required: 'Enter your password.' })}
                      error={errors.password?.message}
                      action={
                        <button type="button" className={LINK} onClick={() => go('reset')}>
                          Forgot it?
                        </button>
                      }
                    />
                  )}

                  {mode === 'reset' && !sentTo && (
                    <p className={NOTE}>
                      We send a link to this address if an account uses it. The link expires in an
                      hour.
                    </p>
                  )}

                  {sentTo && (
                    <p className={MESSAGE + ' border-ok/30 bg-ok-soft text-ok'} role="status">
                      <FiCheckCircle aria-hidden className="mt-[2px] flex-none" />
                      <span>Check {sentTo} for the reset link. It expires in an hour.</span>
                    </p>
                  )}

                  {failure && (
                    <p className={MESSAGE + ' border-err/30 bg-err-soft text-err'} role="alert">
                      <FiAlertCircle aria-hidden className="mt-[2px] flex-none" />
                      <span>{failure}</span>
                    </p>
                  )}

                  <button className={SUBMIT} type="submit" disabled={isSubmitting}>
                    {isSubmitting ? (
                      <>
                        <span
                          aria-hidden
                          className="size-4 animate-spin rounded-full border-2 border-ground/30 border-t-ground"
                        />
                        {copy.busy}
                      </>
                    ) : (
                      <>
                        {copy.action}
                        <FiArrowRight aria-hidden />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* An only child pushes itself right, so a single link never sits
              off-centre under the divider. */}
              <nav className="mt-[22px] flex justify-between gap-3 border-t border-line pt-[18px] [&>*:only-child]:ml-auto">
                {mode !== 'signin' && (
                  <button type="button" className={LINK} onClick={() => go('signin')}>
                    Back to sign in
                  </button>
                )}
                {mode !== 'request' && (
                  <button type="button" className={LINK} onClick={() => go('request')}>
                    No account?
                  </button>
                )}
              </nav>
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}

function Wordmark() {
  return (
    <div className="relative z-[1] flex items-center gap-[9px] text-[15px] font-semibold tracking-[-0.012em] text-text">
      <span className="size-[9px] rounded-full bg-hue" aria-hidden />
      Agentix
    </div>
  )
}

/** What a member finds inside, said once and shown twice: as rows beside the
 *  form on a wide screen, as chips above it on a phone. */
const FEATURES = [
  {
    icon: FiGrid,
    title: 'Topics',
    text: 'One page per subject, with the plans, decisions and reviews that point at it.',
  },
  {
    icon: FiGitPullRequest,
    title: 'Reviews',
    text: 'Merge request reviews with what is still open, ranked by what blocks a merge.',
  },
  {
    icon: FiTerminal,
    title: 'Sessions',
    text: 'Every Claude Code, Gemini CLI and Antigravity run: commands, files, transcript.',
  },
]
