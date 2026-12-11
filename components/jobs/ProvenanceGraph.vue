<template>
  <div class="prov-graph" :style="{ width: `${layout.width}px`, height: `${layout.height}px` }">
    <svg class="prov-graph__edges" :width="layout.width" :height="layout.height" :viewBox="`0 0 ${layout.width} ${layout.height}`" aria-hidden="true">
      <defs>
        <marker :id="`${uid}-arrow`" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" class="prov-graph__head" />
        </marker>
        <marker :id="`${uid}-arrow-active`" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" class="prov-graph__head prov-graph__head--active" />
        </marker>
      </defs>
      <path
        v-for="edge in orderedEdges"
        :key="edge.key"
        :d="edge.path"
        class="prov-graph__edge"
        :class="{ 'prov-graph__edge--active': isActive(edge) }"
        :marker-end="`url(#${uid}-arrow${isActive(edge) ? '-active' : ''})`"
      />
    </svg>

    <div v-for="column in layout.columns" :key="column.kind" class="prov-graph__column" :style="{ left: `${column.x}px` }">
      {{ columnLabel(column.kind) }}
    </div>

    <button
      v-for="node in layout.nodes"
      :key="node.key"
      type="button"
      class="prov-node"
      :class="nodeClasses(node)"
      :style="{ left: `${node.x}px`, top: `${node.y}px`, width: `${node.width}px`, height: `${node.height}px` }"
      :aria-pressed="selected === node.key"
      :title="labels[node.key]?.tooltip || labels[node.key]?.title"
      :data-help="t('Show the details of this element below the graph: its times, the files it used or produced, its log.')"
      @click="emit('select', node.key)"
      @dblclick="labels[node.key]?.nested && emit('open', node.key)"
    >
      <span class="prov-node__title">{{ labels[node.key]?.title || node.key }}</span>
      <span v-if="labels[node.key]?.caption" class="prov-node__caption">{{ labels[node.key]?.caption }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GraphLayout, LayoutEdge, LayoutNode, NodeLabel } from '~/composables/utils/provenance'

const props = defineProps<{ layout: GraphLayout; labels: Record<string, NodeLabel>; selected?: string | null }>()
const emit = defineEmits<{ (e: 'select', key: string): void; (e: 'open', key: string): void }>()
const { t } = useI18n()
const uid = `prov-${useId()}`.replace(/[^a-zA-Z0-9_-]/g, '')

const isActive = (edge: LayoutEdge) => !!props.selected && (edge.from === props.selected || edge.to === props.selected)
// The links of the selected node are drawn last, over the others.
const orderedEdges = computed(() => [...props.layout.edges].sort((a, b) => Number(isActive(a)) - Number(isActive(b))))

const columnLabel = (kind: string) =>
  kind === 'inputs' ? t('Inputs') : kind === 'steps' ? t('Workflow steps') : t('Results')

const nodeClasses = (node: LayoutNode) => {
  const label = props.labels[node.key]
  return [
    `prov-node--${label?.kind || node.kind}`,
    {
      'prov-node--selected': props.selected === node.key,
      'prov-node--failed': label?.status === 'failed',
      'prov-node--skipped': label?.status === 'skipped',
      'prov-node--platform': label?.platform,
      'prov-node--nested': label?.nested,
      'prov-node--compact': label?.compact
    }
  ]
}
</script>

<style>
/* Colours of the W3C PROV kinds: data (entities), steps (activities), agents. Dark variants below. */
.prov-graph,
.job-provenance {
  --prov-data-bg: #fff4d1;
  --prov-data-border: #b8901a;
  --prov-input-bg: #fffaea;
  --prov-step-bg: #eaeefe;
  --prov-step-border: #4a5fc1;
  --prov-agent-bg: #ffeedd;
  --prov-agent-border: #e3a868;
  --prov-failed: #c10015;
  --prov-failed-bg: #fdecee;
  --prov-text: #1d1d1d;
  --prov-muted: #5f5f5f;
  --prov-edge: #a39a8a;
  --prov-active: #663e05;
  --prov-ring: rgba(102, 62, 5, 0.18);
}
body.body--dark .prov-graph,
body.body--dark .job-provenance {
  --prov-data-bg: #3a3220;
  --prov-data-border: #c9a43c;
  --prov-input-bg: #2e2a1f;
  --prov-step-bg: #252b45;
  --prov-step-border: #8c9cf0;
  --prov-agent-bg: #3b2c1c;
  --prov-agent-border: #b9773a;
  --prov-failed: #ff8a8a;
  --prov-failed-bg: #3d2224;
  --prov-text: #f1ecdf;
  --prov-muted: #b9b2a3;
  --prov-edge: #6f6655;
  --prov-active: #f2c037;
  --prov-ring: rgba(242, 192, 55, 0.25);
}
.prov-graph {
  position: relative;
  margin: 0 auto;
  font-size: 14px;
}
.prov-graph__edges {
  position: absolute;
  inset: 0;
  overflow: visible;
}
.prov-graph__edge {
  fill: none;
  stroke: var(--prov-edge);
  stroke-width: 2;
  stroke-linejoin: round;
}
.prov-graph__edge--active {
  stroke: var(--prov-active);
  stroke-width: 2.5;
}
.prov-graph__head {
  fill: var(--prov-edge);
}
.prov-graph__head--active {
  fill: var(--prov-active);
}
.prov-graph__column {
  position: absolute;
  top: 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--prov-muted);
  white-space: nowrap;
}
.prov-node {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 6px 12px;
  text-align: left;
  font: inherit;
  color: var(--prov-text);
  background: var(--prov-step-bg);
  border: 1px solid var(--prov-step-border);
  border-radius: 6px;
  cursor: pointer;
  transition: box-shadow 0.15s;
}
.prov-node:hover {
  box-shadow: 0 0 0 3px var(--prov-ring);
}
.prov-node:focus-visible {
  outline: 2px solid var(--prov-active);
  outline-offset: 2px;
}
.prov-node--input,
.prov-node--output,
.prov-node--file,
.prov-node--more {
  padding: 6px 18px;
  border-radius: 30px;
  background: var(--prov-data-bg);
  border-color: var(--prov-data-border);
}
.prov-node--input {
  background: var(--prov-input-bg);
  border-style: dashed;
}
.prov-node--more {
  border-style: dashed;
}
.prov-node--platform {
  border-style: dashed;
}
.prov-node--failed {
  background: var(--prov-failed-bg);
  border: 2px solid var(--prov-failed);
}
.prov-node--skipped {
  opacity: 0.6;
  border-style: dotted;
}
.prov-node--selected {
  border: 2px solid var(--prov-active);
  box-shadow: 0 0 0 4px var(--prov-ring);
}
/* A sub-workflow: a stack of steps that can be opened. */
.prov-node--nested {
  box-shadow: 4px 4px 0 -1px var(--prov-step-bg), 4px 4px 0 0 var(--prov-step-border);
}
.prov-node--nested:hover {
  box-shadow: 4px 4px 0 -1px var(--prov-step-bg), 4px 4px 0 0 var(--prov-step-border), 0 0 0 3px var(--prov-ring);
}
.prov-node--nested.prov-node--selected {
  box-shadow: 4px 4px 0 -1px var(--prov-step-bg), 4px 4px 0 0 var(--prov-active), 0 0 0 4px var(--prov-ring);
}
.prov-node__title {
  font-weight: 700;
  line-height: 18px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.prov-node--compact .prov-node__title {
  font-size: 12px;
}
.prov-node__caption {
  font-size: 12px;
  line-height: 16px;
  color: var(--prov-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.prov-node--failed .prov-node__caption {
  color: var(--prov-failed);
}
</style>
