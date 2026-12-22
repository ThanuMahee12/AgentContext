/** Firebase initialisation.
 *
 *  These values are not secrets. A Firebase web config identifies the project
 *  to the client; it grants nothing on its own. Access is decided entirely by
 *  firestore.rules, which is why those rules are the thing to get right rather
 *  than trying to hide this block.
 */

import { initializeApp } from 'firebase/app'
import { getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

export const firebaseConfig = {
  apiKey: 'AIzaSyDDhxKPNI-8fUptD7-fFojUfjRwZPIuB9I',
  authDomain: 'agent-probe-8f5dc.firebaseapp.com',
  projectId: 'agent-probe-8f5dc',
  storageBucket: 'agent-probe-8f5dc.firebasestorage.app',
  messagingSenderId: '965073026731',
  appId: '1:965073026731:web:6de196898f3ea16a8401ee',
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)

// Survive a reload without re-authenticating. Failure here is not fatal - a
// private window or blocked site data just means the session lasts one tab.
setPersistence(auth, browserLocalPersistence).catch(() => {})
