<template>
  <q-card
    v-if="state !== 'absent'"
    ref="cardRef"
    flat
    bordered
    class="q-mb-md job-provenance"
    :class="{ 'job-provenance--fullscreen': isFullscreen }"
  >
    <q-card-section class="row items-center q-py-sm job-provenance__header">
      <q-icon name="account_tree" size="sm" class="q-mr-sm text-primary" />
      <div class="col" style="min-width: 220px">
        <div class="text-subtitle1 text-weight-bold">{{ t('Provenance') }}</div>
        <div v-if="prov" class="text-caption text-grey-7">
          {{ t('Built from the files of the job:') }}
          <a :href="prov.reportHref" target="_blank" rel="noopener" class="text-primary" :data-help="t('Open report.json, the usage report of the workflow engine: the steps, their times and their resources.')">report.json</a>
          ·
          <a :href="prov.outputsHref" target="_blank" rel="noopener" class="text-primary" :data-help="t('Open output.json, the outputs of the workflow.')">output.json</a>
          · {{ t('logs of the steps') }}
        </div>
      </div>
      <div class="row items-center no-wrap q-gutter-x-md text-caption job-provenance__legend" :data-help="t('Colours of the graph: data (inputs and results), steps of the workflow, agents.')">
        <span class="row items-center no-wrap"><i class="job-provenance__swatch job-provenance__swatch--data" />{{ t('Data') }}</span>
        <span class="row items-center no-wrap"><i class="job-provenance__swatch job-provenance__swatch--step" />{{ t('Step') }}</span>
        <span class="row items-center no-wrap"><i class="job-provenance__swatch job-provenance__swatch--agent" />{{ t('Agent') }}</span>
      </div>
      <div class="row items-center no-wrap q-ml-sm">
        <q-btn
          outline
          dense
          no-caps
          color="primary"
          icon="download"
          label="PROV-JSON"
          class="q-px-sm"
          :disable="!prov"
          :data-help="t('Download this provenance as a W3C PROV-JSON document.')"
          @click="downloadProvJson"
        />
        <q-btn
          flat
          dense
          round
          class="q-ml-xs"
          :icon="isFullscreen ? 'fullscreen_exit' : 'fullscreen'"
          :aria-label="isFullscreen ? t('Exit fullscreen') : t('Fullscreen')"
          :data-help="t('Show the graph in full screen, or leave the full screen.')"
          @click="toggleFullscreen"
        >
          <q-tooltip>{{ isFullscreen ? t('Exit fullscreen') : t('Fullscreen') }}</q-tooltip>
        </q-btn>
      </div>
    </q-card-section>
    <q-separator />

    <q-card-section v-if="state === 'loading'">
      <q-skeleton type="text" width="50%" />
      <q-skeleton type="rect" height="220px" class="q-mt-sm" />
    </q-card-section>

    <q-card-section v-else-if="state === 'error'">
      <q-banner dense rounded class="bg-red-1 text-negative">
        <template #avatar><q-icon name="error" color="negative" /></template>
        {{ error }}
      </q-banner>
    </q-card-section>

    <template v-else-if="prov">
      <div class="row items-center q-gutter-sm q-px-md q-py-sm job-provenance__agents" :data-help="t('Who and what took part in this job: the user who launched it, the process, the authors of its package and the workflow engine.')">
        <span class="job-provenance__eyebrow">{{ t('Agents') }}</span>
        <span v-for="(agent, index) in prov.agents" :key="index" class="job-provenance__agent">
          {{ agentLabel(agent.kind) }} <b>{{ agentName(agent) }}</b>
        </span>
      </div>
      <div class="row items-center no-wrap q-px-md q-pb-xs text-caption text-grey-7">
        <q-icon :name="prov.wiring === 'package' ? 'check_circle_outline' : 'info_outline'" size="14px" class="q-mr-xs" />
        <span v-if="prov.wiring === 'package'">{{ t('The links between the steps come from the application package of the process.') }}</span>
        <span v-else>{{ t('The links between the steps are deduced from their start and finish times: the server does not give the application package of this process.') }}</span>
      </div>

      <q-banner v-if="!prov.steps.length" dense rounded class="q-mx-md q-mb-sm bg-grey-2 text-grey-9">
        {{ t('No step of the workflow ran.') }}
      </q-banner>

      <div class="job-provenance__canvas">
        <ProvenanceGraph :layout="layout" :labels="labels" :selected="selected" @select="select" />
      </div>

      <q-separator />
      <q-card-section v-if="detail" class="job-provenance__detail" :data-help="t('Details of the element selected in the graph.')">
        <div class="row items-center q-gutter-sm">
          <span class="job-provenance__kind" :class="`job-provenance__kind--${detail.tone}`">{{ detail.kindLabel }}</span>
          <span class="text-h6 text-weight-bold break-all">{{ detail.title }}</span>
          <span v-if="detail.pod" class="mono text-caption text-grey-7">pod {{ detail.pod }}</span>
          <q-space />
          <q-btn
            v-if="detail.logHref"
            flat
            dense
            no-caps
            color="primary"
            icon="description"
            :label="basename(detail.logHref)"
            :href="detail.logHref"
            target="_blank"
            rel="noopener"
            :data-help="t('Open the whole log of this step in a new tab.')"
          />
        </div>
        <div v-if="detail.description" class="text-body2 text-grey-8 q-mt-xs">{{ detail.description }}</div>
        <div v-if="detail.image" class="text-caption q-mt-xs break-all">
          <span class="text-grey-7 q-mr-xs">{{ t('Image') }}</span><span class="mono">{{ detail.image }}</span>
        </div>
        <div v-if="detail.href" class="row items-center no-wrap q-mt-xs">
          <a v-if="/^https?:/i.test(detail.href)" :href="detail.href" target="_blank" rel="noopener" class="text-primary break-all" :data-help="t('Open or download this result in a new tab.')">{{ detail.href }}</a>
          <span v-else class="mono text-caption break-all">{{ detail.href }}</span>
          <CopyButton :text="detail.href" :label="t('Copy link')" />
        </div>

        <div v-if="detail.facts.length" class="row q-col-gutter-md q-mt-xs">
          <div v-for="fact in detail.facts" :key="fact.label" class="col-6 col-sm-4 col-md-2">
            <div class="text-caption text-grey-7">{{ fact.label }}</div>
            <div class="text-body2" :class="fact.tone ? `text-${fact.tone}` : ''" :title="fact.tooltip">{{ fact.value }}</div>
          </div>
        </div>

        <div v-for="relation in detail.relations" :key="relation.label" class="row items-center q-mt-sm">
          <span class="text-caption text-grey-7 q-mr-sm" style="min-width: 80px">{{ relation.label }}</span>
          <q-chip
            v-for="key in relation.keys"
            :key="key"
            dense
            clickable
            outline
            color="primary"
            class="mono"
            :data-help="t('Select this element in the graph.')"
            @click="select(graphKey(key))"
          >{{ labelOf(key) }}</q-chip>
        </div>

        <div v-if="detail.note" class="text-caption text-grey-7 q-mt-sm">{{ detail.note }}</div>

        <q-list v-if="detail.files?.length" dense bordered separator class="rounded-borders q-mt-sm">
          <q-item v-for="file in detail.files" :key="file.key">
            <q-item-section>
              <q-item-label>{{ file.label }}<span v-if="file.mediaType" class="text-grey-7"> · {{ shortType(file.mediaType) }}</span></q-item-label>
              <q-item-label caption class="break-all">{{ file.href }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>

        <template v-if="detail.logHref">
          <div class="text-caption text-grey-7 q-mt-md q-mb-xs">{{ t('Last lines of the log') }}</div>
          <q-skeleton v-if="logs[detail.key]?.loading" type="rect" height="60px" />
          <div v-else-if="logs[detail.key]?.error" class="text-caption text-negative">{{ logs[detail.key]?.error }}</div>
          <pre v-else-if="logs[detail.key]?.lines.length" class="job-provenance__log">{{ logs[detail.key]?.lines.join('\n') }}</pre>
        </template>
      </q-card-section>
      <q-card-section v-else class="text-grey-7">{{ t('Select an element of the graph to see its details.') }}</q-card-section>
    </template>
  </q-card>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CopyButton from '~/components/common/CopyButton.vue'
import ProvenanceGraph from '~/components/jobs/ProvenanceGraph.vue'
import { formatDateTime, formatDurationMs, parseMultipartResults, resultsHref } from '~/composables/utils/jobs'
import { errorSummary } from '~/composables/utils/ogcError'
import {
  MORE_RESULTS_KEY,
  basename,
  buildJobProvenance,
  inputKey,
  jobRunFolder,
  layoutProvenance,
  logExcerpt,
  stepKey,
  toProvJson,
  visibleResults,
  type JobProvenance,
  type NodeLabel,
  type ProvAgent,
  type ProvResult,
  type ProvStep
} from '~/composables/utils/provenance'

/**
 * Provenance of a CWL job: the inputs, the steps that ran and the results, linked as a graph
 * (W3C PROV), with the agents that took part. Built from the files the server keeps in the run
 * folder of the job (report.json, output.json, the logs of the steps), the description of the
 * process and its application package when the server gives it. Hidden for jobs without them.
 */
const props = defineProps<{ job: any }>()
const { t, locale } = useI18n()
const { getJobResults, fetchLink } = useJobsApi()
const { apiFetch, buildOgcApiUrl } = useOgcApiServer()

const MAX_FILES = 6

const state = ref<'loading' | 'ready' | 'error' | 'absent'>('loading')
const error = ref('')
const prov = ref<JobProvenance | null>(null)
const selected = ref<string | null>(null)
const cardRef = ref<any>(null)
const isFullscreen = ref(false)
const logs = reactive<Record<string, { loading: boolean; lines: string[]; pod?: string; error?: string }>>({})

const folder = computed(() => jobRunFolder(props.job?.links))

const readJson = async (href: string) => {
  const body = await fetchLink(href, true)
  return typeof body === 'string' ? JSON.parse(body) : body
}

let loadToken = 0
const load = async () => {
  const token = ++loadToken
  const current = () => token === loadToken
  const run = folder.value
  if (!run) {
    state.value = 'absent'
    return
  }
  state.value = 'loading'
  error.value = ''
  let report: any
  try {
    report = await readJson(`${run.folderUrl}/report.json`)
  } catch (err: any) {
    if (!current()) return
    // No usage report (not a CWL job of the DRU, or it failed before the workflow started).
    if (err?.status === 404 || err instanceof SyntaxError) state.value = 'absent'
    else {
      error.value = errorSummary(err, t('The files of the job could not be read.'))
      state.value = 'error'
    }
    return
  }
  const processId = props.job?.processID ? encodeURIComponent(props.job.processID) : ''
  const settled = await Promise.allSettled([
    readJson(`${run.folderUrl}/output.json`),
    resultsHref(props.job) ? getJobResults(String(props.job.jobID)) : Promise.resolve(undefined),
    processId ? apiFetch<any>(`/processes/${processId}`, { acceptLanguage: locale.value }) : Promise.resolve(undefined),
    processId
      ? apiFetch<string>(`/processes/${processId}/package`, { responseType: 'text', accept: 'application/cwl+yaml', acceptLanguage: locale.value })
      : Promise.resolve(undefined)
  ])
  if (!current()) return
  const [outputs, results, process, cwl] = settled.map((entry) => (entry.status === 'fulfilled' ? entry.value : undefined))
  const built = buildJobProvenance({
    job: props.job,
    report,
    outputs,
    results: typeof results === 'string' ? parseMultipartResults(results) ?? undefined : results,
    process,
    cwl: typeof cwl === 'string' && cwl.trim() ? cwl : undefined
  })
  if (!built) {
    state.value = 'absent'
    return
  }
  prov.value = built
  selected.value = defaultSelection(built)
  state.value = 'ready'
}

/** A failed step first, else the first step that ran. */
const defaultSelection = (value: JobProvenance) => {
  const step =
    value.steps.find((item) => item.status === 'failed') ??
    value.steps.find((item) => item.status === 'succeeded' && !item.platform) ??
    value.steps[0]
  return step ? stepKey(step.id) : null
}

const layout = computed(() =>
  prov.value ? layoutProvenance(prov.value, MAX_FILES) : { width: 0, height: 0, nodes: [], edges: [], columns: [] }
)
const visible = computed(() => (prov.value ? visibleResults(prov.value.results, MAX_FILES) : { shown: [], hidden: [] }))

const clock = (iso?: string) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(date)
  } catch {
    return date.toISOString().slice(11, 19)
  }
}
const stepSeconds = (step: ProvStep) => {
  if (step.seconds !== undefined) return step.seconds
  const start = step.start ? new Date(step.start).getTime() : NaN
  const finish = step.finish ? new Date(step.finish).getTime() : NaN
  return Number.isNaN(start) || Number.isNaN(finish) ? undefined : Math.max(0, (finish - start) / 1000)
}
const duration = (step: ProvStep) => {
  const seconds = stepSeconds(step)
  return seconds === undefined ? '' : formatDurationMs(seconds * 1000)
}
const shortType = (type?: string) => {
  if (!type) return ''
  if (/cloud-optimized/i.test(type)) return 'COG'
  if (/geotiff/i.test(type)) return 'GeoTIFF'
  return type.split(';')[0].trim()
}
const isStacCatalog = (label: string) => /(catalog|collection)\.json$/i.test(label)

const exitText = (step: ProvStep) => {
  if (step.status === 'skipped') return t('Did not run')
  if (step.exitCode === null || step.exitCode === undefined) return ''
  return step.status === 'failed' ? t('{code} · failed', { code: step.exitCode }) : t('{code} · succeeded', { code: step.exitCode })
}

const labels = computed<Record<string, NodeLabel>>(() => {
  const value = prov.value
  const map: Record<string, NodeLabel> = {}
  if (!value) return map
  for (const input of value.inputs) {
    map[inputKey(input.id)] = { kind: 'input', title: input.id, caption: t('Input · value not kept'), tooltip: input.title || input.description || input.id }
  }
  for (const step of value.steps) {
    const caption =
      step.status === 'skipped'
        ? t('Did not run')
        : step.status === 'failed'
          ? [duration(step), t('failed, code {code}', { code: step.exitCode })].filter(Boolean).join(' · ')
          : [clock(step.start), duration(step)].filter(Boolean).join(' · ')
    map[stepKey(step.id)] = { kind: 'step', title: step.id, caption, status: step.status, platform: step.platform, tooltip: step.image ? `${step.id} · ${step.image}` : step.id }
  }
  for (const result of visible.value.shown) {
    const caption =
      result.kind === 'output'
        ? [result.outputId, isStacCatalog(result.label) ? 'STAC' : ''].filter(Boolean).join(' · ')
        : [shortType(result.mediaType), result.itemId].filter(Boolean).join(' · ')
    map[result.key] = { kind: result.kind, title: result.label, caption, tooltip: result.href || result.label }
  }
  if (visible.value.hidden.length) {
    map[MORE_RESULTS_KEY] = { kind: 'more', title: t('{n} more files', { n: visible.value.hidden.length }), caption: t('Results') }
  }
  return map
})

const resultOf = (key: string) => prov.value?.results.find((result) => result.key === key)
const labelOf = (key: string) => labels.value[key]?.title || resultOf(key)?.label || key.replace(/^[a-z]+:/, '')
/** The node of the graph that shows an element (files past the limit are grouped). */
const graphKey = (key: string) => (labels.value[key] ? key : resultOf(key) ? MORE_RESULTS_KEY : key)
const sourcesOf = (key: string) => prov.value?.edges.filter((edge) => edge.to === key).map((edge) => edge.from) ?? []
const targetsOf = (key: string) => prov.value?.edges.filter((edge) => edge.from === key).map((edge) => edge.to) ?? []

type Fact = { label: string; value: string; tooltip?: string; tone?: string }
type Detail = {
  key: string
  tone: 'data' | 'step' | 'failed'
  kindLabel: string
  title: string
  description?: string
  image?: string
  href?: string
  logHref?: string
  pod?: string
  facts: Fact[]
  relations: Array<{ label: string; keys: string[] }>
  note?: string
  files?: ProvResult[]
}

const relations = (entries: Array<[string, string[]]>) =>
  entries.filter(([, keys]) => keys.length).map(([label, keys]) => ({ label, keys: [...new Set(keys)] }))

const detail = computed<Detail | null>(() => {
  const value = prov.value
  const key = selected.value
  if (!value || !key) return null
  if (key.startsWith('step:')) {
    const step = value.steps.find((item) => stepKey(item.id) === key)
    if (!step) return null
    const sources = sourcesOf(key)
    const targets = targetsOf(key)
    const facts: Fact[] = [
      { label: t('Start'), value: clock(step.start) || '—', tooltip: formatDateTime(step.start, locale.value) },
      { label: t('Finish'), value: clock(step.finish) || '—', tooltip: formatDateTime(step.finish, locale.value) },
      { label: t('Duration'), value: duration(step) || '—' },
      { label: 'CPU', value: step.cpus !== undefined ? String(step.cpus) : '—' },
      { label: t('Memory'), value: step.ramMegabytes !== undefined ? t('{n} MB', { n: Math.round(step.ramMegabytes) }) : '—' },
      {
        label: t('Exit code'),
        value: exitText(step) || '—',
        tone: step.status === 'failed' ? 'negative' : step.status === 'succeeded' ? 'positive' : undefined
      }
    ]
    return {
      key,
      tone: step.status === 'failed' ? 'failed' : 'step',
      kindLabel: step.platform ? t('Platform step') : t('CWL step'),
      title: step.id,
      image: step.image,
      logHref: step.logHref,
      pod: logs[key]?.pod,
      facts,
      relations: relations([
        [t('Uses'), sources.filter((item) => item.startsWith('input:'))],
        [t('After'), sources.filter((item) => item.startsWith('step:'))],
        [t('Before'), targets.filter((item) => item.startsWith('step:'))],
        [t('Produces'), targets.filter((item) => item.startsWith('result:'))]
      ])
    }
  }
  if (key.startsWith('input:')) {
    const input = value.inputs.find((item) => inputKey(item.id) === key)
    if (!input) return null
    return {
      key,
      tone: 'data',
      kindLabel: t('Input'),
      title: input.id,
      description: [input.title, input.description].filter(Boolean).join(' · ') || undefined,
      facts: input.type ? [{ label: t('Type'), value: input.type }] : [],
      relations: relations([[t('Used by'), targetsOf(key)]]),
      note: t('The server does not keep the value of the inputs of a job.')
    }
  }
  if (key === MORE_RESULTS_KEY) {
    const hidden = visible.value.hidden
    return {
      key,
      tone: 'data',
      kindLabel: t('Files'),
      title: t('{n} more files', { n: hidden.length }),
      facts: [],
      relations: relations([[t('Produced by'), hidden.flatMap((result) => sourcesOf(result.key))]]),
      files: hidden
    }
  }
  const result = resultOf(key)
  if (!result) return null
  const facts: Fact[] = []
  if (result.outputId) facts.push({ label: t('Output'), value: result.outputId })
  if (result.mediaType) facts.push({ label: t('Media type'), value: shortType(result.mediaType), tooltip: result.mediaType })
  if (result.itemId) facts.push({ label: t('STAC item'), value: result.itemId })
  return {
    key,
    tone: 'data',
    kindLabel: result.kind === 'output' ? t('Workflow output') : t('File'),
    title: result.label,
    href: result.href,
    facts,
    relations: relations([[t('Produced by'), sourcesOf(key)]])
  }
})

const select = (key: string) => {
  selected.value = key
}

// Last lines of the log of the selected step, read once.
watch(
  () => (detail.value?.logHref ? [detail.value.key, detail.value.logHref] : null),
  async (entry) => {
    if (!entry) return
    const [key, href] = entry
    if (logs[key]) return
    logs[key] = { loading: true, lines: [] }
    try {
      const body = await fetchLink(href, true)
      const excerpt = logExcerpt(typeof body === 'string' ? body : JSON.stringify(body, null, 2))
      logs[key] = { loading: false, lines: excerpt.lines, pod: excerpt.pod }
    } catch (err) {
      logs[key] = { loading: false, lines: [], error: errorSummary(err, t('The log could not be read.')) }
    }
  },
  { immediate: true }
)

const agentLabel = (kind: ProvAgent['kind']) =>
  kind === 'user' ? t('Launched by') : kind === 'process' ? t('Process') : kind === 'author' ? t('Package author') : t('Run by')
const agentName = (agent: ProvAgent) =>
  agent.kind === 'process'
    ? [agent.name, agent.detail].filter(Boolean).join(' ')
    : agent.detail
      ? `${agent.name} (${agent.detail})`
      : agent.name

const downloadProvJson = async () => {
  if (!prov.value) return
  let apiRoot: string | undefined
  try {
    apiRoot = await buildOgcApiUrl('')
  } catch {
    apiRoot = undefined
  }
  const doc = toProvJson(prov.value, apiRoot)
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${prov.value.jobId || 'job'}.prov.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const cardEl = () => (cardRef.value?.$el ?? cardRef.value) as HTMLElement | null
const toggleFullscreen = () => {
  const el = cardEl()
  if (!el) return
  if (document.fullscreenElement) document.exitFullscreen?.()
  else el.requestFullscreen?.()
}
const onFullscreenChange = () => {
  isFullscreen.value = !!document.fullscreenElement && document.fullscreenElement === cardEl()
}

watch(() => folder.value?.folderUrl, (url, previous) => {
  if (url !== previous) load()
})
onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  load()
})
onBeforeUnmount(() => {
  loadToken++
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})
</script>

<style scoped>
.job-provenance__legend {
  color: var(--prov-muted);
}
.job-provenance__swatch {
  display: inline-block;
  width: 14px;
  height: 10px;
  margin-right: 6px;
  border-radius: 2px;
  border: 1px solid;
}
.job-provenance__swatch--data {
  border-radius: 6px;
  background: var(--prov-data-bg);
  border-color: var(--prov-data-border);
}
.job-provenance__swatch--step {
  background: var(--prov-step-bg);
  border-color: var(--prov-step-border);
}
.job-provenance__swatch--agent {
  background: var(--prov-agent-bg);
  border-color: var(--prov-agent-border);
}
.job-provenance__eyebrow {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--prov-muted);
}
.job-provenance__agent {
  padding: 2px 12px;
  border-radius: 16px;
  font-size: 13px;
  background: var(--prov-agent-bg);
  border: 1px solid var(--prov-agent-border);
  color: var(--prov-text);
}
.job-provenance__canvas {
  overflow-x: auto;
  padding: 0 12px 8px;
}
.job-provenance__kind {
  padding: 1px 8px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid;
  color: var(--prov-text);
}
.job-provenance__kind--step {
  background: var(--prov-step-bg);
  border-color: var(--prov-step-border);
}
.job-provenance__kind--data {
  background: var(--prov-data-bg);
  border-color: var(--prov-data-border);
}
.job-provenance__kind--failed {
  background: var(--prov-failed-bg);
  border-color: var(--prov-failed);
}
.job-provenance__log {
  margin: 0;
  padding: 10px 12px;
  max-height: 220px;
  overflow: auto;
  border-radius: 6px;
  background: var(--surface-code, #f4f4f4);
  font-size: 12px;
  line-height: 18px;
  white-space: pre-wrap;
  word-break: break-word;
}
.job-provenance--fullscreen {
  height: 100vh;
  overflow: auto;
  border-radius: 0;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.break-all {
  word-break: break-all;
}
</style>
