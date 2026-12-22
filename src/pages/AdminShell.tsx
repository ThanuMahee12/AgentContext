import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { signOut, type User } from 'firebase/auth'
import type { IconType } from 'react-icons'
import {
  FiCalendar,
  FiCheckSquare,
  FiDatabase,
  FiGlobe,
  FiGitPullRequest,
  FiLogOut,
} from 'react-icons/fi'

import { SearchButton } from '../components/CommandPalette'
import Shell from '../components/Shell'
import { auth } from '../firebase'
import { isAdmin, isCollaborator, useAuth, type Role } from '../lib/auth'
import { useEodFresh } from '../lib/queries'

/**
 * The signed-in shell: `/admin`, `/queue` and `/content`.
 *
 * It is `Shell` with its slots filled, so the drawer, the scrim, the Escape
 * handler and close-on-navigate are shared with the public half.
 *
 * The sidebar is navigation only. Filters used to live here too, which made a
 * column of search box, date pickers and three menus under four links - they
 * belong to the page they filter, and now sit in its toolbar.
 *
 * Grouped by what a link does: Workspace screens are where work happens, Site
 * leaves for the reading side. The active marker slides between entries, as on
 * the public nav, so you can see where you came from.
 */
export default function AdminShell({
  user,
  aside,
  panel,
  children,
}: {
  user: User | null
  /** Screen-specific controls under the nav. Most screens leave it empty. */
  aside?: ReactNode
  /** A panel beside the main column, not inside it. */
  panel?: ReactNode
  children: ReactNode
}) {
  const { role } = useAuth()
  const still = useReducedMotion()
  const eodFresh = useEodFresh()

  return (
    <Shell
      nav={
        <nav aria-label="Signed in" className="adminnav">
          {GROUPS.map((group) => {
            const items = group.items.filter((i) => allowed(i.need, role))
            if (!items.length) return null
            return (
              <div key={group.title} className="navgroup">
                <span className="navgrouptitle">{group.title}</span>
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end
                    className={({ isActive }) => 'navitem' + (isActive ? ' on' : '')}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            className="navmark"
                            layoutId="adminmark"
                            transition={
                              still
                                ? { duration: 0 }
                                : { type: 'spring', stiffness: 520, damping: 42 }
                            }
                          />
                        )}
                        <item.icon className="navicon" aria-hidden />
                        <span className="label">{item.label}</span>
                        {item.to === '/catchup' && eodFresh && (
                          <span className="newdot" title="New end-of-day note" />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
      }
      aside={aside ?? <SearchButton />}
      foot={user && <UserCard user={user} role={role} />}
      panel={panel}
    >
      {children}
    </Shell>
  )
}

/** Who is signed in, as what, and the way out - one block at the bottom
 *  rather than a bare "Sign out" button with the address in its tooltip. */
function UserCard({ user, role }: { user: User; role: Role }) {
  const email = user.email ?? ''
  return (
    <div className="usercard">
      <span className="avatar" aria-hidden>
        {(email[0] ?? '?').toUpperCase()}
      </span>
      <span className="who">
        <span className="email" title={email}>
          {email}
        </span>
        <span className="role" data-role={role}>
          {role || 'no role'}
        </span>
      </span>
      <button
        type="button"
        className="signout"
        onClick={() => signOut(auth)}
        aria-label="Sign out"
        title="Sign out"
      >
        <FiLogOut aria-hidden />
      </button>
    </div>
  )
}

type Need = 'admin' | 'collaborator' | 'member'

function allowed(need: Need, role: Role): boolean {
  if (need === 'admin') return isAdmin(role)
  if (need === 'collaborator') return isCollaborator(role)
  return role !== ''
}

const GROUPS: Array<{
  title: string
  items: Array<{ to: string; label: string; icon: IconType; need: Need }>
}> = [
  {
    title: 'Workspace',
    items: [
      { to: '/admin', label: 'Session archive', icon: FiDatabase, need: 'collaborator' },
      { to: '/queue', label: 'Review queue', icon: FiGitPullRequest, need: 'collaborator' },
      { to: '/content', label: 'Content', icon: FiCheckSquare, need: 'admin' },
    ],
  },
  {
    title: 'Site',
    items: [
      { to: '/', label: 'Documents', icon: FiGlobe, need: 'member' },
      { to: '/catchup', label: 'Daily Catchup', icon: FiCalendar, need: 'member' },
    ],
  },
]
