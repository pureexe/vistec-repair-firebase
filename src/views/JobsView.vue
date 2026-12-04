<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { isTech, assigneeKeys } from '../stores/auth.js'
import { listenJobsPage, getJobsPage, listenAssignedJobs, findJobs, JOBS_PAGE } from '../services/jobs.js'
import { activeSites, activeBuildings, buildingsOf, master, placeName } from '../stores/master.js'
import { ln, fmtDate } from '../i18n/index.js'
import { STATUSES, OPEN_STATUSES, normalizeJobNo } from '../services/util.js'
import { toastError } from '../stores/toast.js'
import JobCard from '../components/JobCard.vue'
import StatusTag from '../components/StatusTag.vue'

const router = useRouter()
const route = useRoute()

const VALID_STATUSES = ['open', 'all', ...STATUSES]
function readHash(hash = route.hash) {
  const sp = new URLSearchParams((hash || '').replace(/^#/, ''))
  const st = sp.get('status') || sp.get('type') || 'open'
  const p = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1)
  return {
    status: VALID_STATUSES.includes(st) ? st : 'open',
    site: sp.get('site') || '',
    building: sp.get('building') || '',
    q: sp.get('search') || '',
    mine: sp.get('mine') === '1' || sp.get('mine') === 'true',
    page: p
  }
}

const init = readHash()
const status = ref(init.status) // 'open' | 'all' | a status
const site = ref(init.site)
const building = ref(init.building)
const buildings = computed(() => buildingsOf(site.value, activeBuildings.value))
const q = ref(init.q)
const mine = ref(init.mine)
const found = ref(null) // result of a job-number / tracking-code search, null = not searching

// Staff browse every job page by page (the database does the filtering). Contractors and
// "assigned to me" load their own — short — list in one go and filter here.
const paged = computed(() => isTech.value && !mine.value)

/* ---------- paged mode ---------- */
const page = ref(null) // { jobs, next }
const cursors = ref([null]) // cursor of every page visited, so "previous" works
let unsubPage = () => {}
let loadToken = 0
function loadPage() {
  unsubPage()
  page.value = null
  if (!paged.value) return
  unsubPage = listenJobsPage({ site: site.value, building: building.value, status: status.value }, cursors.value.at(-1),
    (p) => (page.value = p), (e) => { toastError(e); page.value = { jobs: [], next: null } })
}
async function jumpToPage(targetPage) {
  const token = ++loadToken
  unsubPage()
  page.value = null
  cursors.value = [null]
  found.value = null
  if (!paged.value) return
  const filter = { site: site.value, building: building.value, status: status.value }
  try {
    for (let i = 1; i < targetPage; i++) {
      const res = await getJobsPage(filter, cursors.value.at(-1))
      if (token !== loadToken) return
      if (!res.next) break
      cursors.value.push(res.next)
    }
  } catch (e) { toastError(e) }
  if (token === loadToken) loadPage()
}

let skipInitialRestart = init.page > 1
function restart() {
  if (skipInitialRestart) { skipInitialRestart = false; jumpToPage(init.page); return }
  loadToken++
  cursors.value = [null]
  found.value = null
  loadPage()
}
watch([status, site, building, paged], restart, { immediate: true })
const nextPage = () => { cursors.value.push(page.value.next); loadPage(); window.scrollTo(0, 0) }
const prevPage = () => { cursors.value.pop(); loadPage(); window.scrollTo(0, 0) }

/* ---------- URL hash sync ---------- */
const pageNo = computed(() => cursors.value.length)
function buildHash() {
  const sp = new URLSearchParams()
  if (status.value !== 'open') sp.set('status', status.value)
  if (site.value) sp.set('site', site.value)
  if (building.value) sp.set('building', building.value)
  if (q.value.trim()) sp.set('search', q.value.trim())
  if (mine.value) sp.set('mine', '1')
  if (paged.value && pageNo.value > 1) sp.set('page', String(pageNo.value))
  const s = sp.toString()
  return s ? '#' + s : ''
}
watch([status, site, building, q, mine, pageNo, paged], () => {
  const next = buildHash()
  if (route.hash !== next) router.replace({ hash: next })
})
watch(() => route.hash, (h) => {
  if (h === buildHash()) return
  const parsed = readHash(h)
  status.value = parsed.status
  site.value = parsed.site
  building.value = parsed.building
  q.value = parsed.q
  mine.value = parsed.mine
  if (parsed.page !== pageNo.value) jumpToPage(parsed.page)
})

/* ---------- full-list mode ---------- */
const own = ref(null)
let unsubOwn = () => {}
watch(paged, (p) => {
  unsubOwn()
  if (p) return
  own.value = null
  unsubOwn = listenAssignedJobs(assigneeKeys.value, (j) => (own.value = j), (e) => { toastError(e); own.value = [] })
}, { immediate: true })
onBeforeUnmount(() => { unsubPage(); unsubOwn() })

const ownCounts = computed(() => {
  const c = { open: 0, all: 0 }
  for (const j of own.value || []) { c.all++; c[j.status] = (c[j.status] || 0) + 1; if (OPEN_STATUSES.includes(j.status)) c.open++ }
  return c
})
const ownFiltered = computed(() => (own.value || []).filter((j) => {
  if (status.value === 'open' && !OPEN_STATUSES.includes(j.status)) return false
  if (!['open', 'all'].includes(status.value) && j.status !== status.value) return false
  if (site.value && (j.siteId || master.buildings[j.buildingId]?.siteId) !== site.value) return false
  if (building.value && j.buildingId !== building.value) return false
  return true
}))

/* ---------- search ---------- */
// Enter: exact job number over all jobs. Typing: narrows the jobs on screen.
async function search() {
  if (!q.value.trim()) { found.value = null; return }
  try { found.value = await findJobs(q.value) } catch (e) { toastError(e) }
}
const textMatch = (j) => {
  const s = q.value.trim().toLowerCase()
  if (!s) return true
  const hay = [j.jobNo, j.description, j.reporter?.name, j.reporter?.email, j.assigneeName, j.locationDetail, ln(master.jobTypes[j.jobTypeId])].join(' ').toLowerCase()
  return hay.includes(s)
}

const loading = computed(() => (found.value ? false : paged.value ? page.value === null : own.value === null))
const shown = computed(() => {
  if (found.value) return found.value
  return (paged.value ? page.value?.jobs || [] : ownFiltered.value).filter(textMatch)
})
const isOverdue = (j) => j.expectedDate && j.expectedDate < Date.now() && !['completed', 'cancelled'].includes(j.status)
if (normalizeJobNo(q.value)) search()
</script>

<template>
  <section class="section">
    <div class="container">
      <div class="is-flex is-justify-content-space-between is-align-items-center mb-3" style="gap:.5rem">
        <h1 class="title is-4 mb-0">{{ isTech ? $t('jobs.title') : $t('jobs.assignedToMe') }}</h1>
        <span v-if="!paged" class="tag is-light">{{ $t('jobs.count', { n: shown.length }) }}</span>
      </div>

      <div class="tabs is-small is-toggle mb-3" style="overflow-x:auto">
        <ul>
          <li :class="{ 'is-active': status === 'open' }"><a @click="status = 'open'">{{ $t('jobs.openOnly') }}<template v-if="!paged"> ({{ ownCounts.open }})</template></a></li>
          <li v-for="s in STATUSES" :key="s" :class="{ 'is-active': status === s }"><a @click="status = s">{{ $t('status.' + s) }}<template v-if="!paged"> ({{ ownCounts[s] || 0 }})</template></a></li>
          <li :class="{ 'is-active': status === 'all' }"><a @click="status = 'all'">{{ $t('common.all') }}<template v-if="!paged"> ({{ ownCounts.all }})</template></a></li>
        </ul>
      </div>

      <div class="columns is-mobile is-multiline mb-1">
        <div class="column is-12-mobile is-4-tablet">
          <form @submit.prevent="search">
            <p class="control has-icons-left"><input class="input" v-model="q" :placeholder="$t('jobs.searchPh')" @input="!q && (found = null)" /><span class="icon is-left"><i class="mdi mdi-magnify"></i></span></p>
            <p class="help">{{ $t('jobs.searchHelp') }}</p>
          </form>
        </div>
        <div class="column is-6-mobile is-3-tablet" v-if="activeSites.length > 1">
          <div class="select is-fullwidth"><select v-model="site" @change="building = ''">
            <option value="">{{ $t('request.site') }}: {{ $t('common.all') }}</option>
            <option v-for="s in activeSites" :key="s.id" :value="s.id">{{ ln(s) }}</option>
          </select></div>
        </div>
        <div class="column is-6-mobile is-3-tablet">
          <div class="select is-fullwidth"><select v-model="building">
            <option value="">{{ $t('request.building') }}: {{ $t('common.all') }}</option>
            <option v-for="b in buildings" :key="b.id" :value="b.id">{{ ln(b) }}</option>
          </select></div>
        </div>
        <div class="column is-12-mobile is-2-tablet is-flex is-align-items-center" v-if="isTech">
          <label class="checkbox is-size-7"><input type="checkbox" v-model="mine" /> {{ $t('jobs.assignedToMe') }}</label>
        </div>
      </div>

      <div v-if="found" class="notification is-primary is-light py-2">
        {{ $t('jobs.searchResult', { n: found.length }) }} <a @click="found = null; q = ''">{{ $t('common.clear') }}</a>
      </div>

      <p v-if="loading"><i class="mdi mdi-loading mdi-spin"></i> {{ $t('common.loading') }}</p>
      <p v-else-if="!shown.length" class="has-text-grey">{{ $t('jobs.empty') }}</p>
      <template v-else>
        <!-- Desktop / tablet: scannable table -->
        <div class="box p-0 is-hidden-mobile" style="overflow-x:auto">
          <table class="table is-fullwidth is-hoverable is-size-7 mb-0">
            <thead>
              <tr>
                <th>{{ $t('request.jobNo') }}</th>
                <th class="has-text-centered">{{ $t('asset.type') }}</th>
                <th>{{ $t('jobs.detail') }}</th>
                <th>{{ $t('request.building') }}</th>
                <th>{{ $t('jobs.reporter') }} / {{ $t('jobs.assignee') }}</th>
                <th>{{ $t('asset.status') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="j in shown" :key="j.id" style="cursor:pointer" @click="router.push('/jobs/' + j.id)">
                <td style="white-space:nowrap">
                  <router-link :to="'/jobs/' + j.id" class="has-text-weight-bold has-text-primary" @click.stop>{{ j.jobNo }}</router-link>
                  <span v-if="j.priority === 'urgent'" class="tag is-danger is-small ml-1">{{ $t('priority.urgent') }}</span>
                  <div class="has-text-grey">{{ fmtDate(j.createdAt) }}</div>
                </td>
                <td class="has-text-centered" style="width:3rem" :title="ln(master.jobTypes[j.jobTypeId])">
                  <span class="icon is-medium has-text-primary">
                    <i class="mdi mdi-24px" :class="master.jobTypes[j.jobTypeId]?.icon || 'mdi-wrench'"></i>
                  </span>
                </td>
                <td style="max-width:340px">
                  <div style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{{ j.description }}</div>
                </td>
                <td :title="placeName(j)">
                  <div>{{ ln(master.buildings[j.buildingId]) || '-' }}</div>
                  <div v-if="j.locationDetail" class="has-text-grey">{{ j.locationDetail }}</div>
                </td>
                <td>
                  <div><i class="mdi mdi-account has-text-grey"></i> {{ j.reporter?.name || '-' }}</div>
                  <div class="has-text-grey"><i class="mdi mdi-account-hard-hat"></i> {{ j.assigneeName || $t('jobs.unassigned') }}</div>
                </td>
                <td style="white-space:nowrap">
                  <StatusTag :status="j.status" />
                  <div v-if="j.expectedDate" class="mt-1" :class="isOverdue(j) ? 'has-text-danger has-text-weight-bold' : 'has-text-grey'">
                    <i class="mdi mdi-calendar-check"></i> {{ fmtDate(j.expectedDate, false) }}
                    <template v-if="isOverdue(j)"> ({{ $t('jobs.overdue') }})</template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Mobile: stacked cards -->
        <div class="is-hidden-tablet">
          <router-link v-for="j in shown" :key="j.id" :to="'/jobs/' + j.id" class="has-text-dark is-block">
            <JobCard :job="j" show-reporter />
          </router-link>
        </div>
      </template>

      <nav v-if="paged && !found && page && (pageNo > 1 || page.next)" class="is-flex is-justify-content-center is-align-items-center mt-3" style="gap:.75rem">
        <button class="button" :disabled="pageNo <= 1" @click="prevPage"><span class="icon"><i class="mdi mdi-chevron-left"></i></span><span>{{ $t('common.prev') }}</span></button>
        <span class="is-size-7 has-text-grey">{{ $t('jobs.page', { n: pageNo, size: JOBS_PAGE }) }}</span>
        <button class="button" :disabled="!page.next" @click="nextPage"><span>{{ $t('common.next') }}</span><span class="icon"><i class="mdi mdi-chevron-right"></i></span></button>
      </nav>
    </div>
  </section>
</template>
