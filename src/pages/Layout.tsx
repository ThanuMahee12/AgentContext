import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'

import Login from '../components/Login'
import Shell from '../components/Shell'
import { FIRESTORE_HINT, Failure, Loading } from '../components/State'
import { isCollaborator, isMember, useAuth } from '../lib/auth'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase'
import SharedDoc from './SharedDoc'
import { describeError } from '../lib/queries'
import { kinds, sections, type KindId } from '../lib/sections'
import { useAppDispatch, useAppSelector } from '../store'
import { useContent } from '../lib/useContent'
import { setQuery } from '../store/uiSlice'

/** The public shell.
 *
 *  One vertical sidebar: wordmark, sections, then the dashboard, kept below a
 *  rule because it leaves the public site for an authenticated one and should
 *  not read as a sixth section.
 *
 *  The active marker is a single shared element that slides between entries
 *  rather than one marker per link fading in. That is the one thing worth
 *  spending motion on here - it shows which section you came from, which a
 *  static highlight cannot.
 */
export default function PublicLayout() {
  const dispatch = useAppDispatch()
  const { query } = useAppSelector((s) => s.ui)
  const { content, ready, error } = useContent()
  const location = useLocation()
  const still = useReducedMotion()
  const { user, role, ready: authReady } = useAuth()

  // Everything is behind sign-in. The one exception is a document an admin
  // made public, opened by its own URL - the rules allow exactly that `get`
  // and no listing, so a visitor gets the page and nothing around it.
  if (!authReady) return <Loading page />
  if (!isMember(role)) {
    if (user) return <NoRole email={user.email ?? ''} />
    const kind = kinds.find((k) => location.pathname.startsWith(k.path + '/'))
    if (kind) {
      const path = decodeURIComponent(location.pathname.slice(kind.path.length + 1)).replace(
        /\/+$/,
        '',
      )
      return <SharedDoc kind={kind.id} path={path} />
    }
    return <Login />
  }

  return (
    <Shell
      nav={
        <nav aria-label="Sections">
          {/* Every section is listed, empty ones included, with its count beside
              it. Hiding a section until it had content made the nav describe
              what is *published* rather than what the site holds - so a reader
              waiting on a document saw no Discussions entry at all, with
              nothing to say whether the section was empty or the read had
              failed. The section page answers that itself: "Nothing here
              yet." */}
          {sections.map((s) => (
            <NavLink
              key={s.id}
              to={s.path}
              end={s.path === '/'}
              className={({ isActive }) => 'navitem' + (isActive ? ' on' : '')}
              data-section={s.id}
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      className="navmark"
                      layoutId="navmark"
                      transition={
                        still ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }
                      }
                    />
                  )}
                  <span className="label">{s.label}</span>
                  {s.id !== 'home' && (
                    // A dash until the read lands: "0" before it does claims every
                    // section is empty, which is exactly what a failed read looks like.
                    <span className="n">{ready ? content[s.id as KindId].length : '–'}</span>
                  )}
                </>
              )}
            </NavLink>
          ))}

          {/* Not a content section - it reads the activity archive rather than
              markdown - but it belongs beside them in the nav, because to a
              reader it is simply another thing the site has. */}
          <NavLink
            to="/catchup"
            className={({ isActive }) => 'navitem' + (isActive ? ' on' : '')}
            data-section="catchup"
          >
            <span className="label">Daily Catchup</span>
          </NavLink>
        </nav>
      }
      aside={
        <label className="find">
          <span className="sr">Search</span>
          <input
            type="search"
            value={query}
            placeholder="Search"
            onChange={(e) => dispatch(setQuery(e.target.value))}
          />
        </label>
      }
      foot={
        <a
          className="src"
          href="https://github.com/ThanuMahee12/AgentContext"
          target="_blank"
          rel="noreferrer noopener"
        >
          Source
        </a>
      }
    >
      {/* Top right, out of the sidebar: who you are and the way out, or for a
          collaborator the way into the archive. Only members see this shell. */}
      <div className="mb-7 flex flex-wrap items-center justify-end gap-2">
        <span className="text-[12px] text-text-3">
          {user?.email} · {role}
        </span>
        {isCollaborator(role) && (
          <Link
            to="/admin"
            className="inline-flex items-center rounded-s border border-field-line px-3 py-1.5 text-[12.5px] font-medium text-text-2 no-underline hover:border-hue hover:text-text"
          >
            Dashboard
          </Link>
        )}
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="inline-flex items-center rounded-s border border-field-line px-3 py-1.5 text-[12.5px] font-medium text-text-2 hover:border-hue hover:text-text"
        >
          Sign out
        </button>
      </div>

      {/* Every public page is this one query. It used to fail into an empty
          site with no message at all - a denied read, a missing index and
          "nothing published yet" were indistinguishable. Shown once here
          rather than per page, because they all depend on it. */}
      {error && (
        <div className="mb-8">
          <Failure
            title="Could not load documents."
            detail={describeError(error)}
            hint={FIRESTORE_HINT}
          />
        </div>
      )}

      {/* Enter only, no exit. `mode="wait"` held every navigation until the
          outgoing page had finished animating away, so each click paid ~220ms
          before the next page could even start to render. */}
      <motion.div
        key={location.pathname}
        initial={still ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: still ? 0 : 0.18, ease: [0.2, 0.7, 0.3, 1] }}
      >
        <Outlet />
      </motion.div>
    </Shell>
  )
}

/** Signed in, but no role: the account exists and nobody has given it access.
 *  Saying so beats an empty site, which looks like a broken one. */
function NoRole({ email }: { email: string }) {
  return (
    <main className="sheet tw-scope">
      <div className="page">
        <h1 className="pagetitle">No access yet</h1>
        <p className="standfirst">
          {email} is signed in but has not been given a role. Ask an admin to run{' '}
          <code>agentprobe member add {email} guest</code>, then sign in again.
        </p>
        <button type="button" className="share" onClick={() => signOut(auth)}>
          Sign out
        </button>
      </div>
    </main>
  )
}
