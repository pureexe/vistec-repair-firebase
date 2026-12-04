<script setup>
// Click (or drag the pin) to choose a position. Leaflet + OpenStreetMap tiles: free, no API key.
// OSM asks for light use and visible attribution (https://operations.osmfoundation.org/policies/tiles/).
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const lat = defineModel('lat')
const lng = defineModel('lng')
// where to look when there is no position yet (e.g. the site's other buildings); VISTEC Wangchan by default
const props = defineProps({ center: { type: Object, default: null }, others: { type: Array, default: () => [] } })

const el = ref(null)
let map = null
let pin = null
const DEFAULT = { lat: 12.8862, lng: 101.4239 }
const valid = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v))
const icon = L.divIcon({ className: 'map-pin', html: '<i class="mdi mdi-map-marker"></i>', iconSize: [36, 36], iconAnchor: [18, 34] })
const otherIcon = L.divIcon({ className: 'map-pin is-other', html: '<i class="mdi mdi-map-marker"></i>', iconSize: [24, 24], iconAnchor: [12, 22] })

function place(p, pan = false) {
  if (!pin) {
    pin = L.marker(p, { icon, draggable: true, autoPan: true }).addTo(map)
    pin.on('dragend', () => set(pin.getLatLng()))
  } else pin.setLatLng(p)
  if (pan) map.setView(p, Math.max(map.getZoom(), 17))
}
function set(p) {
  // 6 decimals ≈ 10 cm — plenty for a building
  lat.value = Number(p.lat.toFixed(6))
  lng.value = Number(p.lng.toFixed(6))
}

onMounted(() => {
  const has = valid(lat.value) && valid(lng.value)
  const start = has ? { lat: Number(lat.value), lng: Number(lng.value) } : props.center || DEFAULT
  map = L.map(el.value, { scrollWheelZoom: false }).setView(start, has ? 18 : 17)
  const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: 'Tiles &copy; Esri'
  })
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  })
  satellite.addTo(map)
  L.control.layers({ Satellite: satellite, Map: osm }, null, { position: 'topright' }).addTo(map)
  for (const o of props.others) if (valid(o.lat) && valid(o.lng)) L.marker([o.lat, o.lng], { icon: otherIcon, interactive: true }).bindTooltip(o.name).addTo(map)
  if (has) place(start)
  map.on('click', (e) => { place(e.latlng); set(e.latlng) })
  setTimeout(() => map?.invalidateSize(), 50)
})
// typed in the boxes or "use my location" → move the pin there
watch([lat, lng], ([a, b]) => {
  if (!map || !valid(a) || !valid(b)) return
  const p = L.latLng(Number(a), Number(b))
  if (!pin || !pin.getLatLng().equals(p, 1e-7)) place(p, true)
})
onBeforeUnmount(() => { map?.remove(); map = null; pin = null })
</script>

<template>
  <div>
    <div ref="el" class="map-picker"></div>
    <p class="help">{{ $t('master.mapHelp') }}</p>
  </div>
</template>

<style>
.map-picker { height: 320px; border-radius: .5rem; z-index: 0; }
.map-pin { color: var(--vistec-red); font-size: 36px; line-height: 36px; text-shadow: 0 1px 3px rgba(0, 0, 0, .4); }
.map-pin.is-other { color: var(--vistec-purple); font-size: 24px; line-height: 24px; opacity: .7; }
</style>
