<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { authState, isStaff, assigneeKeys } from '../stores/auth.js'
import { listenMyJobs, listenAssignedJobs } from '../services/jobs.js'
import { normalizeJobNo } from '../services/util.js'
import JobCard from '../components/JobCard.vue'

const router = useRouter()
const route = useRoute()
const code = ref('')
const track = () => {
  const c = normalizeJobNo(code.value)
  if (c) router.push('/t/' + c)
}

const reportedJobs = ref(null)
const assignedJobs = ref(null)
let unsubReported = null
let unsubAssigned = null

function cleanup() {
  unsubReported?.()
  unsubAssigned?.()
  unsubReported = null
  unsubAssigned = null
}

watch(
  () => [authState.user?.uid, assigneeKeys.value.join(',')],
  ([uid]) => {
    cleanup()
    if (!uid) {
      reportedJobs.value = null
      assignedJobs.value = null
      return
    }
    reportedJobs.value = null
    unsubReported = listenMyJobs(uid, (j) => (reportedJobs.value = j), () => (reportedJobs.value = []))
    if (assigneeKeys.value.length) {
      assignedJobs.value = null
      unsubAssigned = listenAssignedJobs(assigneeKeys.value, (j) => (assignedJobs.value = j), () => (assignedJobs.value = []))
    } else {
      assignedJobs.value = []
    }
  },
  { immediate: true }
)

onBeforeUnmount(cleanup)

const isActive = (j) => !['completed', 'cancelled'].includes(j.status)
const loadingJobs = computed(() => reportedJobs.value === null || assignedJobs.value === null)
const activeJobs = computed(() => {
  const map = new Map()
  for (const j of reportedJobs.value || []) {
    if (!isActive(j)) continue
    map.set(j.id, { job: j, reported: true, assigned: false })
  }
  for (const j of assignedJobs.value || []) {
    if (!isActive(j)) continue
    const prev = map.get(j.id)
    if (prev) prev.assigned = true
    else map.set(j.id, { job: j, reported: false, assigned: true })
  }
  return [...map.values()].sort((a, b) => (b.job.createdAt || 0) - (a.job.createdAt || 0))
})
const hasBothKinds = computed(() => activeJobs.value.some((x) => x.reported) && activeJobs.value.some((x) => x.assigned))
const visibleJobs = computed(() => activeJobs.value.slice(0, 5))
</script>

<template>
  <section class="section home-section">
    <div class="container" style="max-width:860px">
      <div v-if="route.query.denied" class="notification is-danger is-light mb-4">{{ $t('err.permission') }}</div>

      <div class="columns is-variable is-5 is-desktop-equal">
        <div class="column is-6">
          <router-link :to="authState.user ? '/request' : '/login?next=/request'" class="box report-card is-flex is-flex-direction-column is-justify-content-space-between">
            <div>
              <span class="icon is-large report-icon mb-3"><i class="mdi mdi-wrench mdi-36px"></i></span>
              <h1 class="title is-4 has-text-white mb-2">{{ $t('nav.request') }}</h1>
            </div>
            <div class="mt-4">
              <span class="button is-white is-medium has-text-primary has-text-weight-bold is-fullwidth">
                <span class="icon"><i class="mdi" :class="authState.user ? 'mdi-plus-circle' : 'mdi-login'"></i></span>
                <span>{{ authState.user ? $t('home.startRequest') : $t('home.signInToReport') }}</span>
              </span>
            </div>
          </router-link>
        </div>

        <div class="column is-6">
          <div class="box action-box track-card is-flex is-flex-direction-column is-justify-content-space-between">
            <div>
              <span class="icon is-large has-text-primary mb-3"><i class="mdi mdi-magnify mdi-36px"></i></span>
              <h2 class="title is-4 mb-3">{{ $t('home.trackTitle') }}</h2>
              <form @submit.prevent="track" class="field has-addons">
                <div class="control is-expanded">
                  <input
                    v-model="code"
                    class="input is-medium tracking-code"
                    style="font-size:1.05rem"
                    :placeholder="$t('home.trackPlaceholder')"
                    maxlength="14"
                    autocapitalize="characters"
                  />
                </div>
                <div class="control">
                  <button class="button is-primary is-medium">{{ $t('track.lookup') }}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      <div v-if="authState.user" class="box mt-5">
        <div class="is-flex is-justify-content-space-between is-align-items-center mb-3" style="gap:.5rem">
          <h2 class="title is-5 mb-0">
            <span class="icon has-text-primary mr-1"><i class="mdi mdi-clipboard-text-clock"></i></span>
            {{ $t('home.myActiveJobs') }}
          </h2>
          <router-link :to="isStaff ? '/jobs' : '/my'" class="button is-light is-primary is-small is-rounded">
            <span>{{ $t('home.viewAll') }}</span>
            <span class="icon is-small"><i class="mdi mdi-arrow-right"></i></span>
          </router-link>
        </div>

        <p v-if="loadingJobs" class="has-text-grey">
          <i class="mdi mdi-loading mdi-spin"></i> {{ $t('common.loading') }}
        </p>
        <p v-else-if="!activeJobs.length" class="has-text-grey">{{ $t('home.noJobs') }}</p>
        <template v-else>
          <router-link v-for="item in visibleJobs" :key="item.job.id" :to="isStaff ? '/jobs/' + item.job.id : '/t/' + item.job.jobNo" class="has-text-dark is-block">
            <div v-if="hasBothKinds" class="tags mb-1">
              <span v-if="item.reported" class="tag is-info is-light is-small">{{ $t('home.roleReported') }}</span>
              <span v-if="item.assigned" class="tag is-primary is-light is-small">{{ $t('home.roleAssigned') }}</span>
            </div>
            <JobCard :job="item.job" :show-reporter="item.assigned && !item.reported" />
          </router-link>
        </template>
      </div>

      <p class="has-text-centered mt-5">
        <router-link to="/guide" class="button is-light is-primary is-small is-rounded">
          <span class="icon"><i class="mdi mdi-book-open-variant"></i></span><span>{{ $t('guide.title') }}</span>
        </router-link>
      </p>
    </div>
  </section>
</template>
