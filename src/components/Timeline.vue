<script setup>
import { useI18n } from 'vue-i18n'
import { fmtDate } from '../i18n/index.js'
defineProps({ events: Array, staff: Boolean, undoable: { type: Set, default: null }, deletable: { type: Set, default: null } })
defineEmits(['undo', 'delete'])
const { t } = useI18n()
function title(e) {
  switch (e.type) {
    case 'created': return t('event.created')
    case 'status': return t('event.status', { to: t('status.' + e.to) })
    case 'assign': return t('event.assign', { to: e.to })
    case 'unassign': return t('event.unassign', { from: e.from })
    case 'hold': return t('event.hold', { to: t('hold.' + (e.to || 'other')) })
    case 'expected': return t('event.expected') + (e.to ? ': ' + fmtDate(Number(e.to), false) : ' -')
    case 'photo': return t('event.photo')
    default: return t('event.comment')
  }
}
</script>
<template>
  <ul class="timeline-list">
    <li v-for="e in events" :key="e.id" :class="{ 'is-problem': e.type === 'hold' || e.to === 'cancelled', 'is-internal': staff && !e.public }" :style="e.undone ? 'opacity:.55' : ''">
      <p class="is-size-7 has-text-grey">
        {{ fmtDate(e.at) }}
        <template v-if="staff"> · {{ e.byName }} <span v-if="!e.public" class="tag is-light is-small">{{ $t('jobs.internal') }}</span></template>
      </p>
      <p class="has-text-weight-semibold" :style="e.undone ? 'text-decoration:line-through' : ''">{{ title(e) }}</p>
      <p v-if="e.note && e.type !== 'photo'" style="white-space:pre-line" :style="e.undone ? 'text-decoration:line-through' : ''">{{ e.note }}</p>
      <p v-if="staff && e.undone" class="is-size-7 has-text-danger"><i class="mdi mdi-undo"></i> {{ $t('undo.done', { name: e.undone.byName || '-', at: fmtDate(e.undone.at) }) }}</p>
      <button v-if="undoable?.has(e.id)" class="button is-small is-text has-text-danger px-0" @click="$emit('undo', e)"><span class="icon"><i class="mdi mdi-undo"></i></span><span>{{ $t('undo.button') }}</span></button>
      <button v-if="deletable?.has(e.id)" class="button is-small is-text has-text-danger px-0" @click="$emit('delete', e)"><span class="icon"><i class="mdi mdi-delete-outline"></i></span><span>{{ $t('undo.deleteComment') }}</span></button>
    </li>
  </ul>
</template>
