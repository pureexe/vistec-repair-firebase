<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ref as dbRef, get } from 'firebase/database'
import { db } from '../firebase.js'
import { listenTracking, addComment, actorOf } from '../services/jobs.js'
import { normalizeJobNo, toArray } from '../services/util.js'
import { master, placeName } from '../stores/master.js'
import { authState, isStaff } from '../stores/auth.js'
import { ln, fmtDate } from '../i18n/index.js'
import { toastError } from '../stores/toast.js'
import StatusTag from '../components/StatusTag.vue'
import StatusSteps from '../components/StatusSteps.vue'
import HoldBanner from '../components/HoldBanner.vue'
import Timeline from '../components/Timeline.vue'
import PhotoGrid from '../components/PhotoGrid.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const input = ref('')
const data = ref(null)
const loading = ref(false)
const notFound = ref(false)
const ownJob = ref(null) // full job when the viewer is the reporter or staff
const comment = ref('')
const sending = ref(false)
const copied = ref(false)
const RECENT_KEY = 'recentTracks'
function loadRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((x) => typeof x === 'string') } catch { return [] }
}
const recent = ref(loadRecent())
function saveRecent(jobNo) {
  const next = [jobNo, ...recent.value.filter((x) => x !== jobNo)].slice(0, 5)
  recent.value = next
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch {}
}
function clearRecent() {
  recent.value = []
  try { localStorage.removeItem(RECENT_KEY) } catch {}
}
let unsub = null

const code = computed(() => normalizeJobNo(route.params.code))
const timeline = computed(() => toArray(data.value?.timeline).sort((a, b) => (b.at || 0) - (a.at || 0)))

watch([code, () => authState.user], ([c]) => {
  if (unsub) { unsub(); unsub = null }
  data.value = null; notFound.value = false; ownJob.value = null
  if (!c) { notFound.value = !!route.params.code; return }
  input.value = c
  loading.value = true
  unsub = listenTracking(c, async (v) => {
    loading.value = false
    data.value = v; notFound.value = !v
    if (v?.jobNo) saveRecent(v.jobNo)
    if (v && authState.user && !ownJob.value) {
      try { const s = await get(dbRef(db, `jobs/${v.jobId}`)); if (s.exists()) ownJob.value = { id: v.jobId, ...s.val() } } catch { /* not owner */ }
    }
  }, () => { loading.value = false; notFound.value = true })
}, { immediate: true })
onBeforeUnmount(() => unsub && unsub())

const lookup = () => { const c = normalizeJobNo(input.value); if (c) router.push('/t/' + c); else notFound.value = true }
async function send() {
  if (!comment.value.trim()) return
  sending.value = true
  try { await addComment(ownJob.value, comment.value.trim(), true, actorOf(authState)); comment.value = '' }
  catch (e) { toastError(e) } finally { sending.value = false }
}
async function share() {
  const url = location.origin + '/t/' + code.value
  try { if (navigator.share) await navigator.share({ title: data.value?.jobNo, url }); else { await navigator.clipboard.writeText(url); copied.value = true } } catch {}
}
</script>

<template>
  <section class="section">
    <div class="container" style="max-width:720px">
      <div class="box action-box mb-4">
        <h2 class="title is-5 mb-3"><span class="icon has-text-primary mr-1"><i class="mdi mdi-magnify"></i></span>{{ $t('home.trackTitle') }}</h2>
        <form @submit.prevent="lookup" class="field has-addons">
          <div class="control is-expanded"><input class="input is-medium tracking-code" style="font-size:1.05rem" v-model="input" :placeholder="$t('home.trackPlaceholder')" autocapitalize="characters" maxlength="14" /></div>
          <div class="control"><button class="button is-primary is-medium">{{ $t('track.lookup') }}</button></div>
        </form>
      </div>

      <p v-if="loading" class="has-text-centered"><i class="mdi mdi-loading mdi-spin"></i> {{ $t('common.loading') }}</p>
      <div v-else-if="notFound" class="notification is-warning is-light">{{ $t('track.notFound') }}</div>

      <div v-if="!data && !loading && (recent.length || authState.user)" class="box">
        <template v-if="recent.length">
          <div class="is-flex is-justify-content-space-between is-align-items-center mb-2">
            <span class="is-size-7 has-text-grey has-text-weight-semibold"><i class="mdi mdi-history"></i> {{ $t('track.recent') }}</span>
            <a class="is-size-7 has-text-grey" @click="clearRecent">{{ $t('common.clear') }}</a>
          </div>
          <div class="buttons are-small mb-0">
            <router-link v-for="r in recent" :key="r" :to="'/t/' + r" class="button is-light is-primary is-rounded">{{ r }}</router-link>
          </div>
        </template>
        <div v-if="authState.user" :class="{ 'mt-4 pt-3': recent.length }" :style="recent.length ? 'border-top:1px solid #f0edf6' : ''">
          <router-link :to="isStaff ? '/jobs' : '/my'" class="button is-light is-primary is-small is-rounded">
            <span class="icon"><i class="mdi" :class="isStaff ? 'mdi-clipboard-list' : 'mdi-clipboard-text-clock'"></i></span>
            <span>{{ isStaff ? $t('nav.jobs') : $t('nav.myJobs') }}</span>
          </router-link>
        </div>
      </div>

      <template v-if="data">
        <div class="box">
          <div class="is-flex is-justify-content-space-between is-align-items-start" style="gap:.5rem">
            <div>
              <p class="is-size-7 has-text-grey">{{ $t('request.jobNo') }}</p>
              <h1 class="title is-4 mb-1">{{ data.jobNo }}</h1>
            </div>
            <StatusTag :status="data.status" size="is-medium" />
          </div>
          <StatusSteps :status="data.status" />
          <HoldBanner :status="data.status" :hold="data.hold" :expected-date="data.expectedDate" :expected-note="data.expectedNote" />

          <table class="table is-fullwidth is-narrow is-size-7 mb-2">
            <tbody>
              <tr><th>{{ $t('request.jobType') }}</th><td>{{ ln(master.jobTypes[data.jobTypeId]) }}</td></tr>
              <tr><th>{{ $t('jobs.location') }}</th><td>{{ placeName(data) }}</td></tr>
              <tr><th>{{ $t('track.reported') }}</th><td>{{ fmtDate(data.createdAt) }}</td></tr>
              <tr><th>{{ $t('track.updated') }}</th><td>{{ fmtDate(data.updatedAt) }}</td></tr>
            </tbody>
          </table>
          <div class="buttons">
            <button class="button is-small is-light" @click="share"><span class="icon"><i class="mdi mdi-share-variant"></i></span><span>{{ copied ? $t('common.copied') : $t('track.share') }}</span></button>
            <router-link v-if="isStaff" :to="'/jobs/' + data.jobId" class="button is-small is-primary is-light"><span class="icon"><i class="mdi mdi-open-in-app"></i></span><span>{{ $t('common.view') }}</span></router-link>
          </div>
        </div>

        <div class="box" v-if="ownJob">
          <h2 class="title is-6">{{ $t('jobs.detail') }}</h2>
          <p style="white-space:pre-line" class="mb-3">{{ ownJob.description }}</p>
          <PhotoGrid :job-id="ownJob.id" :photos="ownJob.photos" />
        </div>

        <div class="box">
          <h2 class="title is-6">{{ $t('track.timeline') }}</h2>
          <Timeline :events="timeline" />
          <form v-if="ownJob && !['completed','cancelled'].includes(data.status)" @submit.prevent="send" class="mt-3">
            <div class="field has-addons">
              <div class="control is-expanded"><input class="input" v-model="comment" :placeholder="$t('jobs.commentPh')" maxlength="1000" /></div>
              <div class="control"><button class="button is-primary" :class="{ 'is-loading': sending }"><i class="mdi mdi-send"></i></button></div>
            </div>
          </form>
        </div>
      </template>
    </div>
  </section>
</template>
