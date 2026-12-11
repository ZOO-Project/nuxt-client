<template>
  <div class="process-preview">
    <q-banner v-if="detailError" dense rounded class="process-preview__notice">
      <template #avatar><q-icon name="warning" color="warning" /></template>
      {{ detailError }}
    </q-banner>

    <div class="row q-col-gutter-lg">
      <div v-if="hasPackage" class="col-12 col-md-7">
        <q-banner v-if="cwlError" dense rounded class="process-preview__notice">
          <template #avatar><q-icon name="info" color="warning" /></template>
          {{ cwlError }}
        </q-banner>
        <q-skeleton v-else-if="!cwlText" type="rect" height="300px" class="rounded-borders" />
        <CwlGraph v-else :key="process.id" :cwl="cwlText" :name="process.id" height="300px" />
      </div>

      <div :class="hasPackage ? 'col-12 col-md-5' : 'col-12'">
        <div class="process-preview__side">
          <p v-if="description" class="process-preview__description">{{ description }}</p>

          <div class="process-preview__actions">
            <q-btn unelevated no-caps color="primary" icon="play_arrow" :label="t('Execute')" :data-help="t('Open the page of this process to fill in its inputs and run it.')" @click="emit('execute')" />
            <q-btn outline no-caps color="primary" :label="t('Jobs')" :data-help="t('Show the jobs of this process.')" @click="emit('jobs')" />
            <q-btn v-if="process.mutable" outline no-caps color="primary" :label="t('CWL package')" :data-help="t('Show the application package (CWL) of this process, and download it.')" @click="emit('package')" />
            <q-btn v-if="process.mutable" flat round dense icon="more_vert" :aria-label="t('More actions')" :data-help="t('More actions on this deployed process: replace or delete it.')">
              <q-tooltip>{{ t('More actions') }}</q-tooltip>
              <q-menu anchor="bottom right" self="top right">
                <q-list dense style="min-width: 180px">
                  <q-item v-close-popup clickable :data-help="t('Replace this process with a new version of its package. Its identifier stays the same.')" @click="emit('replace')">
                    <q-item-section avatar><q-icon name="published_with_changes" /></q-item-section>
                    <q-item-section>{{ t('Replace') }}</q-item-section>
                  </q-item>
                  <q-separator />
                  <q-item v-close-popup clickable :data-help="t('Delete this deployed process from the server. You are asked to confirm.')" @click="emit('delete')">
                    <q-item-section avatar><q-icon name="delete" color="negative" /></q-item-section>
                    <q-item-section class="text-negative">{{ t('Delete') }}</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-btn>
          </div>

          <div v-if="chips.length" class="process-preview__chips" :data-help="t('Version, execution modes and keywords of the process.')">
            <q-chip v-for="chip in chips" :key="chip.label" dense square :outline="chip.outline" :icon="chip.icon" class="q-ml-none">
              {{ chip.label }}
            </q-chip>
          </div>

          <div v-if="loading && !detail" class="column q-gutter-sm">
            <q-skeleton type="text" width="40%" />
            <q-skeleton type="rect" height="120px" />
          </div>
          <div v-else class="process-preview__io" :data-help="t('Inputs the process expects and outputs it returns, with their type. Required inputs must be filled in to run it.')">
            <section v-for="group in ioGroups" :key="group.kind" :aria-label="group.title" class="process-preview__group">
              <h4 class="process-preview__heading">{{ group.title }} · {{ group.items.length }}</h4>
              <p v-if="!group.items.length" class="process-preview__empty">{{ group.empty }}</p>
              <ul v-else class="process-preview__list">
                <li v-for="item in group.items" :key="item.id" class="process-preview__item">
                  <div class="process-preview__item-head">
                    <span class="process-preview__mono">{{ item.id }}</span>
                    <span v-if="item.title" class="process-preview__item-title">{{ item.title }}</span>
                    <a
                      v-if="item.type.link"
                      :href="item.type.link"
                      target="_blank"
                      rel="noopener"
                      class="process-preview__type process-preview__type--link"
                    >{{ item.type.label }}</a>
                    <span v-else class="process-preview__type">{{ item.type.label }}</span>
                    <span v-if="item.required === true" class="process-preview__badge process-preview__badge--required">{{ t('required') }}</span>
                    <span v-else-if="item.required === false" class="process-preview__badge">{{ t('optional') }}</span>
                    <span v-if="item.multiple" class="process-preview__badge">
                      {{ item.multiple === 'unbounded' ? t('multiple values') : t('up to {n} values', { n: item.multiple }) }}
                    </span>
                  </div>
                  <div v-if="item.description" class="process-preview__item-desc">{{ item.description }}</div>
                  <div v-if="item.defaultValue || item.formats.length" class="process-preview__item-extra">
                    <span v-if="item.defaultValue">{{ t('default: {value}', { value: item.defaultValue }) }}</span>
                    <span v-if="item.formats.length">{{ item.formats.join(', ') }}</span>
                  </div>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    </div>

    <ProcessMetadataPanel :key="process.id" :source="source" :loading="loading && !detail" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CwlGraph from '~/components/common/CwlGraph.vue'
import ProcessMetadataPanel from '~/components/processes/ProcessMetadataPanel.vue'
import { ioEntries, processChips, processDescription } from '~/composables/utils/processMetadata'

/**
 * Preview of a process unfolded under its row in the processes list: workflow
 * graph of its application package, actions, inputs and outputs, and its
 * metadata (ProcessMetadataPanel).
 */
const props = defineProps<{
  process: Record<string, any>
  detail?: Record<string, any> | null
  detailError?: string | null
  cwlText?: string | null
  cwlError?: string | null
  loading?: boolean
}>()

const emit = defineEmits<{
  (e: 'execute'): void
  (e: 'jobs'): void
  (e: 'package'): void
  (e: 'replace'): void
  (e: 'delete'): void
}>()

const { t } = useI18n()

// The full description once loaded, the list entry until then.
const source = computed<Record<string, any>>(() => props.detail || props.process || {})
const hasPackage = computed(() => Boolean(props.process?.mutable))
const description = computed(() => processDescription(source.value))
const chips = computed(() => processChips(source.value, t))

const ioGroups = computed(() => [
  { kind: 'input', title: t('Inputs'), empty: t('No inputs'), items: ioEntries(source.value.inputs, 'input') },
  { kind: 'output', title: t('Outputs'), empty: t('No outputs'), items: ioEntries(source.value.outputs, 'output') }
])
</script>

<style scoped>
.process-preview {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 8px 4px 4px;
  cursor: default;
}
.process-preview__side {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.process-preview__description {
  margin: 0;
  font-size: 15px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.process-preview__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.process-preview__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.process-preview__io {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}
.process-preview__group {
  min-width: 0;
}
.process-preview__heading {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.75;
}
.process-preview__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.process-preview__item {
  min-width: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-alt, #f2f2f2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.process-preview__item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}
.process-preview__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.process-preview__item-title {
  font-size: 13px;
  opacity: 0.8;
}
.process-preview__type {
  font-size: 11px;
  line-height: 1.6;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.18);
}
.process-preview__type--link {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.process-preview__badge {
  font-size: 11px;
  line-height: 1.6;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(128, 128, 128, 0.45);
}
.process-preview__badge--required {
  border-color: transparent;
  background: rgba(242, 192, 55, 0.25);
}
.process-preview__item-desc {
  font-size: 13px;
  opacity: 0.85;
  overflow-wrap: anywhere;
}
.process-preview__item-extra {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  font-size: 12px;
  opacity: 0.75;
  overflow-wrap: anywhere;
}
.process-preview__empty {
  margin: 0;
  font-size: 13px;
  opacity: 0.7;
}
.process-preview__notice {
  background: var(--surface-alt, #f2f2f2);
}
</style>
