<template>
  <div class="process-metadata">
    <div class="process-metadata__summary" :data-help="t('Authors and organizations of the process, from its schema.org metadata.')">
      <span class="process-metadata__label">{{ summaryParts.length ? t('Provenance') : t('Metadata') }}</span>
      <span v-for="(part, index) in summaryParts" :key="index" class="process-metadata__part">{{ part }}</span>
      <q-space />
      <q-btn
        flat
        dense
        no-caps
        color="primary"
        :icon-right="detailsOpen ? 'expand_less' : 'expand_more'"
        :label="detailsOpen ? t('Hide metadata') : t('All metadata')"
        :aria-expanded="detailsOpen ? 'true' : 'false'"
        :disable="loading"
        :data-help="t('Show or hide every field the server gives for this process: description, links and schema.org metadata.')"
        @click="detailsOpen = !detailsOpen"
      />
    </div>

    <div v-if="detailsOpen" class="process-metadata__details">
      <section :aria-label="t('Process')" class="process-metadata__section">
        <h4 class="process-metadata__heading">{{ t('Process') }}</h4>
        <dl class="process-metadata__dl">
          <dt>{{ t('Identifier') }}</dt>
          <dd class="process-metadata__identifier">
            <code>{{ source.id }}</code>
            <CopyButton :text="String(source.id || '')" :label="t('Copy the identifier')" size="sm" />
          </dd>
          <dt>{{ t('Title') }}</dt>
          <dd>{{ cleanDescription(source.title) || '—' }}</dd>
          <dt>{{ t('Description') }}</dt>
          <dd class="process-metadata__pre">{{ description || '—' }}</dd>
          <dt>{{ t('Version') }}</dt>
          <dd>{{ source.version || '—' }}</dd>
          <dt>{{ t('Keywords') }}</dt>
          <dd>{{ (source.keywords || []).join(', ') || '—' }}</dd>
          <dt>{{ t('Kind') }}</dt>
          <dd>{{ source.mutable ? t('Deployed') : t('Built-in') }}</dd>
          <dt>{{ t('Execution modes') }}</dt>
          <dd><code>{{ (source.jobControlOptions || []).join(', ') || '—' }}</code></dd>
          <dt>{{ t('Output transmission') }}</dt>
          <dd><code>{{ (source.outputTransmission || []).join(', ') || '—' }}</code></dd>
          <template v-if="(source.links || []).length">
            <dt>{{ t('Links') }}</dt>
            <dd>
              <div v-for="(link, index) in source.links" :key="index" class="process-metadata__link">
                <span class="process-metadata__muted">{{ termOf(link.rel || '') }}</span>
                <a :href="link.href" target="_blank" rel="noopener" class="text-primary" :data-help="t('Open this link of the process description in a new tab.')">{{ link.title || link.href }}</a>
                <span v-if="link.type" class="process-metadata__muted">{{ link.type }}</span>
              </div>
            </dd>
          </template>
        </dl>
      </section>

      <section :aria-label="t('schema.org metadata')" class="process-metadata__section">
        <h4 class="process-metadata__heading">{{ t('schema.org metadata') }} · {{ metadataEntries.length }}</h4>
        <p v-if="!metadataEntries.length" class="process-metadata__empty">{{ t('No metadata') }}</p>
        <dl v-else class="process-metadata__dl">
          <template v-for="(entry, index) in metadataEntries" :key="index">
            <dt>
              <a v-if="entry.roleUrl" :href="entry.roleUrl" target="_blank" rel="noopener" class="text-primary">{{ entry.label }}</a>
              <span v-else>{{ entry.label }}</span>
            </dt>
            <dd>
              <div v-if="entry.caption" class="process-metadata__muted">{{ entry.caption }}</div>
              <MetadataValue v-if="entry.hasValue" :value="entry.value" :field="entry.label" />
              <a v-if="entry.href" :href="entry.href" target="_blank" rel="noopener" class="text-primary process-metadata__break">{{ entry.href }}</a>
            </dd>
          </template>
        </dl>
      </section>

      <q-expansion-item dense dense-toggle icon="data_object" :label="t('Full JSON document')" class="process-metadata__json" :data-help="t('Show the full description of the process as the server returns it (JSON).')">
        <JsonBlock :value="source" max-height="420px" />
      </q-expansion-item>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CopyButton from '~/components/common/CopyButton.vue'
import JsonBlock from '~/components/common/JsonBlock.vue'
import MetadataValue from '~/components/processes/MetadataValue.vue'
import {
  cleanDescription,
  formatDate,
  metadataRole,
  processDescription,
  summarizeProvenance,
  termOf
} from '~/composables/utils/processMetadata'

/**
 * Metadata of a process: provenance on one line, and on demand every piece of
 * information the server gives (the process fields, each schema.org metadata
 * entry with all its fields, and the full JSON document). Used by the preview
 * in the processes list and by the process page.
 */
const props = defineProps<{
  source: Record<string, any>
  loading?: boolean
}>()

const { t, locale } = useI18n()

const detailsOpen = ref(false)
const description = computed(() => processDescription(props.source))
const provenance = computed(() => summarizeProvenance(props.source?.metadata))

const summaryParts = computed(() => {
  const p = provenance.value
  const parts: string[] = []
  if (p.authors.length) parts.push(p.authors.map((person) => person.name).join(', '))
  for (const org of p.organizations) parts.push(org.country ? `${org.name} · ${org.country}` : org.name)
  const date = formatDate(p.datePublished, locale.value)
  if (date && p.publisher) parts.push(t('published on {date} on {publisher}', { date, publisher: p.publisher.name }))
  else if (date) parts.push(t('published on {date}', { date }))
  else if (p.publisher) parts.push(t('by {publisher}', { publisher: p.publisher.name }))
  return parts
})

// Every metadata entry as the server sends it, in its order.
const metadataEntries = computed(() =>
  (Array.isArray(props.source?.metadata) ? props.source.metadata : []).map((entry: any) => {
    const role = typeof entry?.role === 'string' ? entry.role : ''
    const label = metadataRole(entry) || cleanDescription(entry?.title) || t('Metadata')
    const hasValue = entry?.value !== undefined && entry?.value !== null
    return {
      label,
      roleUrl: /^https?:\/\//i.test(role) ? role : '',
      caption: role && entry?.title ? String(entry.title) : '',
      hasValue,
      value: entry?.value,
      href: typeof entry?.href === 'string' ? entry.href : ''
    }
  })
)
</script>

<style scoped>
.process-metadata {
  padding: 4px 12px;
  border-radius: 8px;
  background: var(--surface-alt, #f2f2f2);
}
.process-metadata__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  font-size: 13px;
}
.process-metadata__label {
  font-size: 12px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  opacity: 0.7;
}
.process-metadata__details {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 10px 0 8px;
}
.process-metadata__section {
  min-width: 0;
}
.process-metadata__heading {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.75;
}
.process-metadata__empty {
  margin: 0;
  font-size: 13px;
  opacity: 0.7;
}
.process-metadata__dl {
  display: grid;
  grid-template-columns: minmax(0, 180px) minmax(0, 1fr);
  gap: 8px 16px;
  margin: 0;
  font-size: 14px;
}
.process-metadata__dl > dt {
  opacity: 0.75;
  overflow-wrap: anywhere;
}
.process-metadata__dl > dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}
.process-metadata__pre {
  white-space: pre-line;
}
.process-metadata__identifier {
  display: flex;
  align-items: flex-start;
  gap: 4px;
}
.process-metadata__identifier code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.process-metadata__link {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}
.process-metadata__muted {
  font-size: 12px;
  opacity: 0.7;
}
.process-metadata__break {
  overflow-wrap: anywhere;
}
.process-metadata__json {
  border-radius: 6px;
}
@media (max-width: 599px) {
  .process-metadata__dl {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px 0;
  }
  .process-metadata__dl > dd {
    margin-bottom: 8px;
  }
}
</style>
