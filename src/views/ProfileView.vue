<script setup>
import { reactive, ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ref as dbRef, update } from 'firebase/database'
import { updateProfile } from 'firebase/auth'
import { auth, db, AUTH_METHODS } from '../firebase.js'
import { authState, role } from '../stores/auth.js'
import { setLocale } from '../i18n/index.js'
import { linkProvider, linkPassword, unlinkProvider, changePassword, changeEmail, resetPassword, authErrorMessage } from '../services/authService.js'
import { toast, toastError } from '../stores/toast.js'

const { t, locale } = useI18n()
const form = reactive({ displayName: '', phone: '', department: '', lang: 'th' })
const busy = ref('')
const pw = ref('')
const tick = ref(0) // re-evaluate providerData after linking

watch(() => authState.profile, (p) => {
  if (!p) return
  Object.assign(form, { displayName: p.displayName || '', phone: p.phone || '', department: p.department || '', lang: p.lang || locale.value })
}, { immediate: true })

const providers = computed(() => { tick.value; return (auth.currentUser?.providerData || []).map((p) => p.providerId) })
const all = [
  { id: 'microsoft.com', icon: 'mdi-microsoft', label: 'Microsoft', on: AUTH_METHODS.microsoft },
  { id: 'google.com', icon: 'mdi-google', label: 'Google', on: AUTH_METHODS.google },
  { id: 'password', icon: 'mdi-email-lock', label: 'E-mail / password', on: AUTH_METHODS.password }
]
// Offer a method only when it is enabled, but always show one the account already linked
// so that it can still be unlinked after an admin turns the provider off.
const linkable = computed(() => all.filter((p) => p.on || providers.value.includes(p.id)))

async function save() {
  busy.value = 'save'
  try {
    await update(dbRef(db, `users/${authState.user.uid}`), { ...form })
    if (form.displayName && auth.currentUser.displayName !== form.displayName) await updateProfile(auth.currentUser, { displayName: form.displayName })
    setLocale(form.lang)
    toast(t('common.saved'))
  } catch (e) { toastError(e) } finally { busy.value = '' }
}

async function syncProviders() {
  tick.value++
  const p = Object.fromEntries((auth.currentUser?.providerData || []).map((x) => [x.providerId.replace(/\./g, '_'), true]))
  await update(dbRef(db, `users/${authState.user.uid}`), { providers: p })
}
async function link(id) {
  busy.value = id
  try {
    if (id === 'password') { if (pw.value.length < 6) return; await linkPassword(pw.value); pw.value = '' }
    else await linkProvider(id)
    await syncProviders(); toast(t('profile.linkedOk'))
  } catch (e) { const m = authErrorMessage(e, t, { oauth: id !== 'password' }); if (m) toast(m, 'is-danger', 15000) } finally { busy.value = '' }
}
/* e-mail / password account: change the password or the e-mail (both re-check the current password) */
const panel = ref('') // '' | 'password' | 'email'
const chg = reactive({ current: '', next: '', confirm: '', email: '' })
function openPanel(p) { panel.value = panel.value === p ? '' : p; Object.assign(chg, { current: '', next: '', confirm: '', email: '' }) }
const authError = (e) => { const m = authErrorMessage(e, t); if (m) toast(m, 'is-danger', 8000) }
async function savePassword() {
  if (chg.next !== chg.confirm) return toast(t('profile.passwordMismatch'), 'is-warning')
  busy.value = 'chgPassword'
  try { await changePassword(chg.current, chg.next); panel.value = ''; toast(t('profile.passwordChanged')) } catch (e) { authError(e) } finally { busy.value = '' }
}
async function saveEmail() {
  const email = chg.email.trim().toLowerCase()
  if (email === (auth.currentUser.email || '').toLowerCase()) return toast(t('profile.sameEmail'), 'is-warning')
  busy.value = 'chgEmail'
  try { await changeEmail(chg.current, email); panel.value = ''; toast(t('profile.emailSent', { email }), 'is-success', 10000) } catch (e) { authError(e) } finally { busy.value = '' }
}
async function sendReset() {
  busy.value = 'reset'
  try { await resetPassword(auth.currentUser.email); toast(t('auth.resetSent')) } catch (e) { authError(e) } finally { busy.value = '' }
}

async function unlink(id) {
  if (providers.value.length < 2) return
  busy.value = id
  try { await unlinkProvider(id); await syncProviders() } catch (e) { toastError(e) } finally { busy.value = '' }
}
</script>

<template>
  <section class="section">
    <div class="container" style="max-width:640px">
      <h1 class="title is-4">{{ $t('profile.title') }}</h1>
      <form class="box" @submit.prevent="save">
        <p class="mb-3"><i class="mdi mdi-email"></i> {{ authState.user?.email }} · <span class="tag is-primary is-light">{{ $t('roles.' + (role || 'user')) }}</span>
          <span v-if="authState.profile?.company" class="tag is-light ml-1">{{ authState.profile.company }}</span></p>
        <div class="field"><label class="label">{{ $t('auth.displayName') }}</label><input class="input" v-model="form.displayName" maxlength="120" /></div>
        <div class="field"><label class="label">{{ $t('profile.phone') }}</label><input class="input" type="tel" v-model="form.phone" maxlength="40" /></div>
        <div class="field"><label class="label">{{ $t('profile.department') }}</label><input class="input" v-model="form.department" maxlength="120" /></div>
        <div class="field"><label class="label">{{ $t('profile.language') }}</label>
          <div class="buttons has-addons">
            <button type="button" class="button" :class="{ 'is-primary is-selected': form.lang === 'th' }" @click="form.lang = 'th'">ไทย</button>
            <button type="button" class="button" :class="{ 'is-primary is-selected': form.lang === 'en' }" @click="form.lang = 'en'">English</button>
          </div>
        </div>
        <button class="button is-primary" :class="{ 'is-loading': busy === 'save' }">{{ $t('common.save') }}</button>
      </form>

      <div class="box">
        <h2 class="title is-6 mb-1">{{ $t('profile.linked') }}</h2>
        <p class="is-size-7 has-text-grey mb-3">{{ $t('profile.linkHint') }}</p>
        <div v-for="p in linkable" :key="p.id" class="is-flex is-align-items-center is-justify-content-space-between py-2" style="border-bottom:1px solid #f0f0f0;gap:.5rem">
          <span><span class="icon"><i class="mdi" :class="p.icon"></i></span> {{ p.label }}</span>
          <template v-if="providers.includes(p.id)">
            <span>
              <span class="tag is-success is-light"><i class="mdi mdi-check mr-1"></i>OK</span>
              <button v-if="providers.length > 1" class="button is-small is-text" :class="{ 'is-loading': busy === p.id }" @click="unlink(p.id)">{{ $t('profile.unlink') }}</button>
            </span>
          </template>
          <template v-else-if="p.id === 'password'">
            <div class="field has-addons mb-0">
              <div class="control"><input class="input is-small" type="password" v-model="pw" :placeholder="$t('profile.setPassword')" minlength="6" :disabled="!authState.user?.email" /></div>
              <div class="control"><button class="button is-small is-primary" :class="{ 'is-loading': busy === p.id }" :disabled="pw.length < 6" @click="link(p.id)">{{ $t('profile.link') }}</button></div>
            </div>
          </template>
          <button v-else class="button is-small is-primary is-light" :class="{ 'is-loading': busy === p.id }" @click="link(p.id)">{{ $t('profile.link') }}</button>
        </div>

        <!-- e-mail / password account: change password, change e-mail -->
        <template v-if="providers.includes('password')">
          <div class="buttons mt-3 mb-0">
            <button type="button" class="button is-small is-light" :class="{ 'is-primary': panel === 'password' }" @click="openPanel('password')"><span class="icon"><i class="mdi mdi-lock-reset"></i></span><span>{{ $t('profile.changePassword') }}</span></button>
            <button type="button" class="button is-small is-light" :class="{ 'is-primary': panel === 'email' }" @click="openPanel('email')"><span class="icon"><i class="mdi mdi-email-edit"></i></span><span>{{ $t('profile.changeEmail') }}</span></button>
          </div>
          <form v-if="panel" class="mt-3 p-3 has-background-vistec-soft" style="border-radius:.5rem" @submit.prevent="panel === 'password' ? savePassword() : saveEmail()">
            <div v-if="panel === 'email'" class="field">
              <label class="label is-small">{{ $t('profile.newEmail') }}</label>
              <input class="input is-small" type="email" v-model="chg.email" required maxlength="200" autocomplete="email" />
              <p class="help">{{ $t('profile.emailHint') }}</p>
            </div>
            <div class="field">
              <label class="label is-small">{{ $t('profile.currentPassword') }}</label>
              <input class="input is-small" type="password" v-model="chg.current" required autocomplete="current-password" />
            </div>
            <template v-if="panel === 'password'">
              <div class="field"><label class="label is-small">{{ $t('profile.newPassword') }}</label><input class="input is-small" type="password" v-model="chg.next" required minlength="6" autocomplete="new-password" /></div>
              <div class="field"><label class="label is-small">{{ $t('profile.confirmPassword') }}</label><input class="input is-small" type="password" v-model="chg.confirm" required minlength="6" autocomplete="new-password" /></div>
            </template>
            <div class="buttons mb-1">
              <button class="button is-primary is-small" :class="{ 'is-loading': busy === 'chgPassword' || busy === 'chgEmail' }">{{ $t('common.save') }}</button>
              <button type="button" class="button is-small is-text" @click="panel = ''">{{ $t('common.cancel') }}</button>
            </div>
            <a class="is-size-7" :class="{ 'has-text-grey': busy === 'reset' }" @click="busy !== 'reset' && sendReset()"><i class="mdi mdi-email-fast"></i> {{ $t('profile.noPassword') }}</a>
          </form>
        </template>
      </div>
    </div>
  </section>
</template>
