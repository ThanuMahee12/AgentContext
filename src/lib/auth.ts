/** Who is signed in, and as what.
 *
 *  Roles come from the Firebase custom claim `app_role`, which only
 *  `agentprobe member add` (service account) can set. The same claim is read by
 *  firestore.rules and the Supabase policies, so the UI here only decides what
 *  to *offer* - the database decides what is actually readable.
 *
 *  One subscription for the whole app, shared through useSyncExternalStore,
 *  rather than a listener per component: the role needs a token read, and every
 *  page and shell asking separately meant several of those per navigation.
 */

import { useSyncExternalStore } from 'react'
import { onIdTokenChanged, type User } from 'firebase/auth'

import { auth } from '../firebase'

export type Role = 'admin' | 'collaborator' | 'guest' | ''

/** Kept in step with isOwner() in firestore.rules: the owner is admin by
 *  address, so a missing claim never locks them out of their own site. */
const OWNER = 'bthanujan.mahendran@codewilling.com'

export interface AuthState {
  user: User | null
  role: Role
  /** False until Firebase has answered, so a page does not flash its
   *  signed-out form at someone who is signed in. */
  ready: boolean
}

const ROLES: Role[] = ['admin', 'collaborator', 'guest']

let state: AuthState = { user: null, role: '', ready: false }
const listeners = new Set<() => void>()

// onIdTokenChanged rather than onAuthStateChanged: a refreshed token can carry
// a new role, and this is the event that sees it.
onIdTokenChanged(auth, async (user) => {
  let role: Role = ''
  if (user) {
    const claim = (await user.getIdTokenResult()).claims.app_role
    role = user.email === OWNER ? 'admin' : ROLES.includes(claim as Role) ? (claim as Role) : ''
  }
  state = { user, role, ready: true }
  listeners.forEach((l) => l())
})

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, () => state)
}

/** Reads documents, drafts included. */
export const isMember = (r: Role) => r !== ''
/** Reads sessions, transcripts, context and the review queue. */
export const isCollaborator = (r: Role) => r === 'admin' || r === 'collaborator'
/** Publishes, unpublishes, manages members. */
export const isAdmin = (r: Role) => r === 'admin'
