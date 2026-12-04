<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { siteList, buildingList, jobTypeList, areasOf, buildingsOf, master } from '../../stores/master.js'
import { saveItem, deleteItem, seedDefaults } from '../../services/master.js'
import { getPosition } from '../../services/geo.js'
import { ln } from '../../i18n/index.js'
import { toast, toastError } from '../../stores/toast.js'
import { inv, startInventory, assetTypeList, assetGroups } from '../../stores/inventory.js'
import MapPicker from '../../components/MapPicker.vue'

const { t } = useI18n()
const tab = ref('buildings')
const sSel = ref('') // site filter for buildings / areas
const bSel = ref('')
const editing = ref(null) // { coll, id, data }
startInventory()

const fields = {
  sites: ['code', 'nameTh', 'nameEn', 'order', 'active'],
  buildings: ['siteId', 'code', 'nameTh', 'nameEn', 'lat', 'lng', 'order', 'active'],
  areas: ['nameTh', 'nameEn', 'order', 'active'],
  jobTypes: ['nameTh', 'nameEn', 'icon', 'order', 'active'],
  // เครื่องจักร / วัสดุ categories: a group (ระบบงาน, no parent) → types
  assetTypes: ['parentId', 'code', 'nameTh', 'nameEn', 'order', 'active']
}
const label = (f) => ({ siteId: t('master.site'), code: t('master.code'), nameTh: t('common.nameTh'), nameEn: t('common.nameEn'), lat: t('master.lat'), lng: t('master.lng'), order: t('common.order'), active: t('common.active'), icon: t('master.icon'), parentId: t('asset.group') }[f])

const rows = computed(() => ({
  sites: () => siteList.value,
  buildings: () => buildingsOf(sSel.value),
  jobTypes: () => jobTypeList.value,
  // each group followed by its types
  assetTypes: () => assetGroups.value.flatMap((g) => [g, ...assetTypeList.value.filter((x) => x.parentId === g.id)])
    .concat(assetTypeList.value.filter((x) => x.parentId && !inv.assetTypes[x.parentId])),
  areas: () => (bSel.value ? areasOf(bSel.value) : [])
}[tab.value]()))
const cell = (r, f) => (f === 'siteId' ? ln(master.sites[r.siteId]) : f === 'parentId' ? ln(inv.assetTypes[r.parentId]) : r[f])

function edit(row) {
  const d = {}
  for (const f of fields[tab.value]) d[f] = row ? row[f] ?? (f === 'active' ? true : '') : (f === 'active' ? true : f === 'order' ? rows.value.length + 1 : f === 'siteId' ? sSel.value : '')
  editing.value = reactive({ coll: tab.value, id: row?.id || null, data: d })
}
async function save() {
  const e = editing.value
  const d = { ...e.data }
  for (const k of ['lat', 'lng', 'order']) if (k in d) d[k] = d[k] === '' || d[k] === null ? null : Number(d[k])
  if ('siteId' in d) d.siteId = d.siteId || null
  if ('parentId' in d) d.parentId = d.parentId || null
  if (e.coll === 'areas') d.buildingId = bSel.value
  if (!d.nameTh) return toast(t('err.required'), 'is-warning')
  try { await saveItem(e.coll, e.id, d); editing.value = null; toast(t('common.saved')) } catch (err) { toastError(err) }
}
function onKey(e) { if (e.key === 'Escape' && editing.value) editing.value = null }
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
async function del(row) {
  if (!confirm(`${t('common.delete')} "${ln(row)}"?`)) return
  try { await deleteItem(tab.value, row.id) } catch (err) { toastError(err) }
}
/* map picker for a building's position: the other buildings of its site are shown as small pins */
const showMap = ref(false)
const mapOthers = computed(() => {
  const e = editing.value
  if (!e || e.coll !== 'buildings') return []
  return buildingsOf(e.data.siteId).filter((b) => b.id !== e.id && b.lat && b.lng).map((b) => ({ lat: b.lat, lng: b.lng, name: ln(b) }))
})
const mapCenter = computed(() => {
  const o = mapOthers.value
  return o.length ? { lat: o.reduce((a, b) => a + Number(b.lat), 0) / o.length, lng: o.reduce((a, b) => a + Number(b.lng), 0) / o.length } : null
})
watch(editing, () => (showMap.value = false))

async function here() {
  try { const p = await getPosition(); editing.value.data.lat = p.lat; editing.value.data.lng = p.lng } catch (e) { toast(t('request.gpsDenied'), 'is-warning') }
}
async function seed() {
  if (!confirm(t('master.seedConfirm'))) return
  try { await seedDefaults(); toast(t('master.seeded')) } catch (e) { toastError(e) }
}
</script>

<template>
  <section class="section">
    <div class="container" style="max-width:960px">
      <div class="is-flex is-justify-content-space-between is-align-items-center mb-3">
        <h1 class="title is-4 mb-0">{{ $t('master.title') }}</h1>
        <button v-if="!siteList.length && !buildingList.length && !jobTypeList.length" class="button is-small is-primary is-light" @click="seed">{{ $t('master.seed') }}</button>
      </div>
      <div class="tabs is-boxed">
        <ul>
          <li v-for="k in ['sites', 'buildings', 'areas', 'jobTypes', 'assetTypes']" :key="k" :class="{ 'is-active': tab === k }"><a @click="tab = k; editing = null">{{ $t('master.' + k) }}</a></li>
        </ul>
      </div>

      <div v-if="['buildings', 'areas'].includes(tab) && siteList.length" class="field is-grouped is-grouped-multiline">
        <div class="control"><div class="select"><select v-model="sSel">
          <option value="">{{ $t('master.site') }}: {{ $t('common.all') }}</option>
          <option v-for="s in siteList" :key="s.id" :value="s.id">{{ ln(s) }}</option>
        </select></div></div>
      </div>
      <div v-if="tab === 'areas'" class="field">
        <div class="select"><select v-model="bSel">
          <option value="">{{ $t('master.chooseBuilding') }}</option>
          <option v-for="b in buildingsOf(sSel)" :key="b.id" :value="b.id">{{ ln(b) }}</option>
        </select></div>
      </div>

      <div v-if="tab !== 'areas' || bSel">
        <button class="button is-primary is-small mb-3" @click="edit(null)"><span class="icon"><i class="mdi mdi-plus"></i></span><span>{{ $t('common.add') }}</span></button>

        <div v-if="editing" class="modal is-active">
          <div class="modal-background"></div>
          <form class="modal-card" @submit.prevent="save">
            <header class="modal-card-head">
              <p class="modal-card-title is-size-6 has-text-weight-semibold">{{ editing.id ? $t('common.edit') : $t('common.add') }}</p>
              <button type="button" class="delete" :aria-label="$t('common.close')" @click="editing = null"></button>
            </header>
            <section class="modal-card-body">
              <div class="columns is-multiline is-mobile">
                <div v-for="f in fields[editing.coll]" :key="f" class="column" :class="['nameTh', 'nameEn'].includes(f) ? 'is-12-mobile is-6-tablet' : 'is-6-mobile is-3-tablet'">
                  <label class="label is-small">{{ label(f) }}</label>
                  <div v-if="f === 'siteId'" class="select is-small is-fullwidth"><select v-model="editing.data.siteId">
                    <option value="">-</option>
                    <option v-for="s in siteList" :key="s.id" :value="s.id">{{ ln(s) }}</option>
                  </select></div>
                  <div v-else-if="f === 'parentId'" class="select is-small is-fullwidth"><select v-model="editing.data.parentId">
                    <option value="">- ({{ $t('master.isGroup') }})</option>
                    <option v-for="g in assetGroups.filter((g) => g.id !== editing.id)" :key="g.id" :value="g.id">{{ ln(g) }}</option>
                  </select></div>
                  <label v-else-if="f === 'active'" class="checkbox"><input type="checkbox" v-model="editing.data.active" /> {{ $t('common.active') }}</label>
                  <input v-else class="input is-small" v-model="editing.data[f]" :type="['lat', 'lng', 'order'].includes(f) ? 'number' : 'text'" step="any" />
                </div>
              </div>
              <MapPicker v-if="showMap && editing.coll === 'buildings'" v-model:lat="editing.data.lat" v-model:lng="editing.data.lng" :center="mapCenter" :others="mapOthers" class="mb-3" />
              <div v-if="editing.coll === 'buildings'" class="buttons">
                <button type="button" class="button is-small is-light" @click="here"><span class="icon"><i class="mdi mdi-crosshairs-gps"></i></span><span>{{ $t('master.useMyLocation') }}</span></button>
                <button type="button" class="button is-small is-light" :class="{ 'is-primary': showMap }" @click="showMap = !showMap"><span class="icon"><i class="mdi mdi-map-search"></i></span><span>{{ $t('master.pickOnMap') }}</span></button>
              </div>
            </section>
            <footer class="modal-card-foot">
              <div class="buttons">
                <button class="button is-primary is-small">{{ $t('common.save') }}</button>
                <button type="button" class="button is-small is-text" @click="editing = null">{{ $t('common.cancel') }}</button>
              </div>
            </footer>
          </form>
        </div>

        <div class="table-container">
          <table class="table is-fullwidth is-hoverable is-size-7">
            <thead><tr>
              <th v-for="f in fields[tab]" :key="f">{{ label(f) }}</th><th></th>
            </tr></thead>
            <tbody>
              <tr v-for="r in rows" :key="r.id" :class="{ 'has-text-grey-light': r.active === false }">
                <td v-for="f in fields[tab]" :key="f">
                  <template v-if="f === 'active'"><i class="mdi" :class="r.active !== false ? 'mdi-check has-text-success' : 'mdi-close'"></i></template>
                  <template v-else-if="f === 'icon'"><i class="mdi" :class="r.icon"></i> {{ r.icon }}</template>
                  <template v-else>{{ cell(r, f) }}</template>
                </td>
                <td class="has-text-right" style="white-space:nowrap">
                  <button class="button is-small is-text" @click="edit(r)"><i class="mdi mdi-pencil"></i></button>
                  <button class="button is-small is-text has-text-danger" @click="del(r)"><i class="mdi mdi-delete"></i></button>
                </td>
              </tr>
              <tr v-if="!rows.length"><td :colspan="fields[tab].length + 1" class="has-text-grey">{{ $t('common.noData') }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>
