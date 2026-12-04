<script setup>
// User guides: renders guide/{name}.md (the same files people read on GitHub) at /guide/{name}.
import { ref, computed, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Marked } from 'marked'

const GUIDES = [
  { name: 'user', icon: 'mdi-account' },
  { name: 'technician', icon: 'mdi-account-wrench' },
  { name: 'contractor', icon: 'mdi-account-hard-hat' },
  { name: 'admin', icon: 'mdi-shield-account' }
]
const sources = import.meta.glob('../../guide/*.md', { query: '?raw', import: 'default' })
const images = import.meta.glob('../../guide/images/*', { eager: true, query: '?url', import: 'default' })
const imageUrl = (href) => images['../../guide/' + href.replace(/^\.\//, '')] || href

/** GitHub-style heading id, so links like technician.md#9-ทำงานร่วมกับผู้รับเหมา work here and on GitHub. */
function slugger() {
  const seen = {}
  return (text) => {
    let s = text.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-')
    if (seen[s] != null) s += '-' + ++seen[s]
    else seen[s] = 0
    return s
  }
}
function render(md) {
  const slug = slugger()
  const m = new Marked({
    walkTokens(t) {
      if (t.type === 'image') t.href = imageUrl(t.href)
      if (t.type === 'link') {
        const g = t.href.match(/^(?:\.\/)?([a-z]+)\.md(#.*)?$/)
        if (g) t.href = `/guide/${g[1]}${g[2] || ''}`
      }
    },
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens)
        const id = slug(html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'))
        return `<h${depth} id="${id}">${html}</h${depth}>\n`
      }
    }
  })
  return m.parse(md)
    .replace(/<table>/g, '<div class="table-container"><table class="table is-narrow is-striped is-fullwidth">')
    .replace(/<\/table>/g, '</table></div>')
}

const route = useRoute()
const router = useRouter()
const html = ref('')
const missing = ref(false)
const name = computed(() => route.params.name)
const body = ref(null)

function scrollToHash() {
  if (!route.hash) return
  const el = document.getElementById(decodeURIComponent(route.hash.slice(1)))
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70 })
}
watch(name, async (n) => {
  missing.value = false
  const load = sources[`../../guide/${n}.md`]
  if (!load) { html.value = ''; missing.value = !!n; return }
  html.value = render(await load())
  await nextTick()
  if (route.hash) scrollToHash(); else window.scrollTo(0, 0)
}, { immediate: true })
watch(() => route.hash, scrollToHash)

// Internal links in the rendered Markdown go through the router (no full page reload).
function onClick(e) {
  const a = e.target.closest('a')
  const href = a?.getAttribute('href')
  if (!href || a.target || e.ctrlKey || e.metaKey || e.shiftKey) return
  if (href.startsWith('#')) { e.preventDefault(); router.replace({ hash: href }) }
  else if (href.startsWith('/guide/')) { e.preventDefault(); router.push(href) }
}
</script>

<template>
  <section class="section">
    <div class="container" style="max-width:900px">
      <div class="tabs is-toggle is-small mb-4" style="overflow-x:auto">
        <ul>
          <li v-for="g in GUIDES" :key="g.name" :class="{ 'is-active': name === g.name }">
            <router-link :to="'/guide/' + g.name"><span class="icon is-small"><i class="mdi" :class="g.icon"></i></span><span>{{ $t('guide.' + g.name) }}</span></router-link>
          </li>
        </ul>
      </div>

      <!-- /guide: choose a guide -->
      <div v-if="!name" class="columns is-multiline">
        <div v-for="g in GUIDES" :key="g.name" class="column is-6">
          <router-link :to="'/guide/' + g.name" class="box has-text-dark" style="height:100%">
            <p class="title is-5 mb-2"><span class="icon has-text-primary mr-2"><i class="mdi mdi-24px" :class="g.icon"></i></span>{{ $t('guide.' + g.name) }}</p>
            <p class="is-size-7 has-text-grey">{{ $t('guide.' + g.name + 'Hint') }}</p>
          </router-link>
        </div>
      </div>
      <div v-else-if="missing" class="notification is-warning is-light">{{ $t('common.noData') }}</div>
      <!-- eslint-disable-next-line vue/no-v-html — our own Markdown from the repo -->
      <article v-else ref="body" class="box content guide-body" v-html="html" @click="onClick"></article>
    </div>
  </section>
</template>
