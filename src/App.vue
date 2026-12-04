<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { authState, role, isStaff, isTech, isAdmin } from './stores/auth.js'
import { toasts } from './stores/toast.js'
import { setLocale } from './i18n/index.js'
import { logout } from './services/authService.js'
import { isConfigured } from './firebase.js'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const manageOpen = ref(false)
const manageRef = ref(null)

watch(() => route.fullPath, () => (manageOpen.value = false))

function onDocClick(e) {
  if (manageOpen.value && manageRef.value && !manageRef.value.contains(e.target)) {
    manageOpen.value = false
  }
}
onMounted(() => document.addEventListener('click', onDocClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))

function toggleLang() { setLocale(locale.value === 'th' ? 'en' : 'th') }
async function doLogout() { await logout(); router.push('/') }
const userName = computed(() => authState.profile?.displayName || authState.user?.displayName || authState.user?.email || '')
</script>

<template>
  <nav class="navbar is-vistec" role="navigation">
    <div class="container topbar-inner">
      <router-link to="/" class="navbar-item topbar-brand">
        <span class="icon is-medium mr-2"><i class="mdi mdi-wrench-cog mdi-24px"></i></span>
        <span>
          <div class="brand-title">{{ t('app.name') }}</div>
          <div class="brand-sub is-hidden-mobile">{{ t('app.sub') }}</div>
        </span>
      </router-link>

      <div class="topbar-actions">
        <div v-if="isTech" ref="manageRef" class="dropdown is-right" :class="{ 'is-active': manageOpen }">
          <div class="dropdown-trigger">
            <button type="button" class="button is-small is-vistec-ghost" @click.stop="manageOpen = !manageOpen" :aria-expanded="manageOpen">
              <span class="icon"><i class="mdi mdi-view-grid-outline"></i></span>
              <span class="is-hidden-mobile">{{ t('nav.manage') }}</span>
              <span class="icon is-small"><i class="mdi mdi-chevron-down"></i></span>
            </button>
          </div>
          <div class="dropdown-menu" role="menu">
            <div class="dropdown-content">
              <router-link class="dropdown-item" to="/dashboard">{{ t('nav.dashboard') }}</router-link>
              <hr class="dropdown-divider" />
              <router-link class="dropdown-item" to="/pm">{{ t('nav.pmList') }}</router-link>
              <router-link class="dropdown-item" to="/pm/calendar">{{ t('nav.pmCalendar') }}</router-link>
              <hr class="dropdown-divider" />
              <router-link class="dropdown-item" to="/assets">{{ t('nav.assetList') }}</router-link>
              <router-link class="dropdown-item" to="/materials">{{ t('nav.materials') }}</router-link>
              <hr class="dropdown-divider" />
              <router-link v-if="isAdmin" class="dropdown-item" to="/admin/master">{{ t('nav.master') }}</router-link>
              <router-link v-if="isAdmin" class="dropdown-item" to="/admin/users">{{ t('nav.users') }}</router-link>
              <router-link class="dropdown-item" to="/admin/qr">{{ t('nav.qr') }}</router-link>
            </div>
          </div>
        </div>

        <a class="navbar-item topbar-link" @click="toggleLang" :title="t('profile.language')">
          <span class="icon"><i class="mdi mdi-translate"></i></span>
          <span class="is-hidden-mobile">{{ locale === 'th' ? 'English' : 'ภาษาไทย' }}</span>
          <strong class="is-hidden-tablet">{{ locale === 'th' ? 'EN' : 'TH' }}</strong>
        </a>

        <template v-if="authState.user">
          <router-link class="navbar-item topbar-link" to="/profile">
            <span class="icon"><i class="mdi mdi-account-circle"></i></span>
            <span class="is-hidden-mobile">{{ userName }} <span class="tag is-light ml-1" v-if="role && role !== 'user'">{{ t('roles.' + role) }}</span></span>
          </router-link>
          <a class="navbar-item topbar-link" @click="doLogout" :title="t('nav.logout')">
            <span class="icon"><i class="mdi mdi-logout"></i></span>
            <span class="is-hidden-mobile">{{ t('nav.logout') }}</span>
          </a>
        </template>
        <router-link v-else class="navbar-item topbar-link" to="/login">
          <span class="icon"><i class="mdi mdi-login"></i></span>
          <span class="is-hidden-mobile">{{ t('nav.login') }}</span>
        </router-link>
      </div>
    </div>
  </nav>

  <div v-if="!isConfigured" class="notification is-warning is-light mb-0 has-text-centered">{{ t('common.notConfigured') }}</div>

  <main class="app-main">
    <router-view />
  </main>

  <!-- Docked bottom tab bar on mobile and desktop -->
  <nav class="bottom-tabbar no-print" aria-label="Primary navigation">
    <div class="bottom-tabbar-inner">
      <router-link to="/" exact-active-class="is-tab-active"><span class="icon"><i class="mdi mdi-home"></i></span><span>{{ t('nav.home') }}</span></router-link>
      <router-link to="/request" active-class="is-tab-active"><span class="icon"><i class="mdi mdi-plus-circle"></i></span><span>{{ t('nav.request') }}</span></router-link>
      <router-link v-if="isStaff" to="/jobs" active-class="is-tab-active"><span class="icon"><i class="mdi mdi-clipboard-list"></i></span><span>{{ t('nav.jobs') }}</span></router-link>
      <router-link v-else-if="authState.user" to="/my" active-class="is-tab-active"><span class="icon"><i class="mdi mdi-clipboard-text-clock"></i></span><span>{{ t('nav.myJobs') }}</span></router-link>
      <router-link to="/t" active-class="is-tab-active"><span class="icon"><i class="mdi mdi-magnify"></i></span><span>{{ t('nav.track') }}</span></router-link>
      <router-link v-if="authState.user" to="/profile" active-class="is-tab-active"><span class="icon"><i class="mdi mdi-account"></i></span><span>{{ t('nav.profile') }}</span></router-link>
      <router-link v-else to="/login" active-class="is-tab-active"><span class="icon"><i class="mdi mdi-login"></i></span><span>{{ t('nav.login') }}</span></router-link>
    </div>
  </nav>

  <div style="position:fixed;top:4.5rem;right:1rem;left:1rem;z-index:100;pointer-events:none" class="no-print">
    <div v-for="m in toasts" :key="m.id" class="notification is-light" :class="m.type" style="max-width:420px;margin:0 0 .5rem auto;pointer-events:auto">
      {{ m.message }}
    </div>
  </div>
</template>
