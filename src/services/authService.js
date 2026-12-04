import {
  OAuthProvider, GoogleAuthProvider, signInWithPopup, signInWithRedirect, linkWithPopup, unlink,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification,
  sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink, updateProfile, signOut,
  EmailAuthProvider, linkWithCredential, reauthenticateWithCredential, updatePassword, verifyBeforeUpdateEmail
} from 'firebase/auth'
import { auth, MS_TENANT, ASSUME_ACCOUNT_DOMAINS } from '../firebase.js'

export function microsoftProvider() {
  const p = new OAuthProvider('microsoft.com')
  p.setCustomParameters({ prompt: 'select_account', ...(MS_TENANT ? { tenant: MS_TENANT } : {}) })
  p.addScope('email'); p.addScope('profile')
  return p
}
export function googleProvider() {
  const p = new GoogleAuthProvider()
  p.setCustomParameters({ prompt: 'select_account' })
  return p
}
export const providerFor = (id) => (id === 'microsoft.com' ? microsoftProvider() : googleProvider())

/** Popup first; fall back to redirect when popups are blocked (some in-app mobile browsers). */
export async function signInWith(id) {
  const p = providerFor(id)
  try {
    return await signInWithPopup(auth, p)
  } catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) {
      return signInWithRedirect(auth, p)
    }
    throw e
  }
}

export async function registerEmail(email, password, displayName) {
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  if (displayName) await updateProfile(cred.user, { displayName })
  await sendEmailVerification(cred.user, { url: location.origin + '/' })
  return cred
}
/**
 * Sign in with email/password. If `email` has no "@", treat it as an account name
 * and try each domain in `ASSUME_ACCOUNT_DOMAINS` in order (e.g. @myapp.local, @vistec.ac.th).
 */
export async function loginEmail(email, password) {
  const input = String(email || '').trim()
  if (input.includes('@') || !ASSUME_ACCOUNT_DOMAINS.length) {
    return signInWithEmailAndPassword(auth, input, password)
  }
  let lastErr
  for (const domain of ASSUME_ACCOUNT_DOMAINS) {
    try {
      return await signInWithEmailAndPassword(auth, `${input}@${domain}`, password)
    } catch (e) {
      lastErr = e
      if (!['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'].includes(e?.code)) {
        throw e
      }
    }
  }
  throw lastErr
}
export const resetPassword = (email) => sendPasswordResetEmail(auth, email)

export async function sendLoginLink(email) {
  await sendSignInLinkToEmail(auth, email, { url: location.origin + '/finish-signin', handleCodeInApp: true })
  try { localStorage.setItem('emailForSignIn', email) } catch {}
}
export const isLoginLink = (url) => isSignInWithEmailLink(auth, url)
export async function completeLoginLink(email, url) {
  const cred = await signInWithEmailLink(auth, email, url)
  try { localStorage.removeItem('emailForSignIn') } catch {}
  return cred
}

export const linkProvider = (id) => linkWithPopup(auth.currentUser, providerFor(id))
export const linkPassword = (password) =>
  linkWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password))
export const unlinkProvider = (id) => unlink(auth.currentUser, id)

// Changing the password or e-mail needs a recent sign-in, so both ask for the current password first.
const reauth = (current) => reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, current))
export async function changePassword(current, next) {
  await reauth(current)
  await updatePassword(auth.currentUser, next)
}
/** Sends a confirmation link to the new address; the e-mail changes only when it is clicked (then sign in again). */
export async function changeEmail(current, newEmail) {
  await reauth(current)
  await verifyBeforeUpdateEmail(auth.currentUser, newEmail, { url: location.origin + '/profile' })
}
export const logout = () => signOut(auth)

/** The server's reason, e.g. "Invalid IdP response/credential: … AADSTS7000222 …" from "Firebase: <reason> (auth/x)." */
const errorDetail = (e) => String(e?.message || '').replace(/^Firebase:\s*/, '').replace(/\s*\(auth\/[^)]*\)\.?$/, '').trim()

/**
 * Turn Firebase auth errors into a friendly message key / text.
 * `oauth` = the error came from Microsoft / Google (sign-in or linking). There, auth/invalid-credential
 * means the provider rejected the response (often the Microsoft client secret in Firebase Console),
 * not a wrong password, so show the provider's reason instead.
 */
export function authErrorMessage(e, t, { oauth = false } = {}) {
  if (e?.code === 'auth/account-exists-with-different-credential' || e?.code === 'auth/credential-already-in-use') {
    return t('auth.accountExists', { methods: e.customData?.email || '' })
  }
  if (oauth && e?.code === 'auth/invalid-credential') {
    console.warn('OAuth sign-in failed', e)
    const detail = errorDetail(e)
    return t('auth.providerFailed', { detail: detail && detail !== 'Error' ? detail : e.code })
  }
  const map = {
    'auth/invalid-credential': 'auth.badCredential',
    'auth/wrong-password': 'auth.badCredential',
    'auth/user-not-found': 'auth.badCredential',
    'auth/email-already-in-use': 'auth.emailInUse',
    'auth/weak-password': 'auth.weakPassword',
    'auth/missing-password': 'auth.badCredential',
    'auth/invalid-email': 'auth.invalidEmail',
    'auth/too-many-requests': 'auth.tooMany',
    'auth/requires-recent-login': 'auth.recentLogin',
    // Project-side setup problems. These mean the Firebase console is not configured for
    // this project — not that the user typed something wrong — so say what to fix.
    'auth/configuration-not-found': 'auth.notConfigured',
    'auth/operation-not-allowed': 'auth.providerDisabled',
    'auth/invalid-api-key': 'auth.apiKeyInvalid',
    'auth/api-key-not-valid-please-pass-a-valid-api-key': 'auth.apiKeyInvalid',
    'auth/unauthorized-domain': 'auth.unauthorizedDomain',
    'auth/popup-closed-by-user': null
  }
  if (e?.code in map) { const key = map[e.code]; return key ? t(key) : null }
  return e?.message || String(e)
}
