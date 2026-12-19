<template>
  <div v-if="active" class="help-mode-layer" data-help-ignore>
    <div v-if="current" class="help-mode-layer__outline" :style="outlineStyle" />
    <div
      v-if="current"
      id="help-mode-bubble"
      ref="bubbleEl"
      class="help-mode-layer__bubble"
      role="tooltip"
      :style="bubbleStyle"
    >
      {{ current.text }}
    </div>
    <div class="help-mode-layer__banner" role="status">
      <q-icon name="help" size="20px" />
      <span>{{ t('Help mode: hover over a button or a field to see what it does.') }}</span>
      <q-btn flat dense no-caps icon="close" :label="t('Leave help mode')" @click="active = false" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { placeBubble, resolveHelp, type HelpTarget } from '~/composables/utils/helpMode'

/**
 * Shows the explanation of the control under the pointer (or focused) while the
 * help mode is on, with an outline around that control and a banner to leave
 * the mode. Mounted once in app.vue, so it works with both layouts and in dialogs.
 */
const { t } = useI18n()
const { active } = useHelpMode()
const route = useRoute()

const current = shallowRef<HelpTarget | null>(null)
const box = ref<DOMRect | null>(null)
const bubbleEl = ref<HTMLElement | null>(null)
const position = ref({ top: -9999, left: -9999 })

const outlineStyle = computed(() => {
  const b = box.value
  if (!b) return { display: 'none' }
  return { top: `${b.top - 3}px`, left: `${b.left - 3}px`, width: `${b.width + 6}px`, height: `${b.height + 6}px` }
})
const bubbleStyle = computed(() => ({ top: `${position.value.top}px`, left: `${position.value.left}px` }))

function hide() {
  current.value = null
  box.value = null
}

function place() {
  const found = current.value
  if (!found) return
  if (!found.element.isConnected) {
    hide()
    return
  }
  box.value = found.element.getBoundingClientRect()
  nextTick(() => {
    const bubble = bubbleEl.value
    if (!bubble || !box.value) return
    position.value = placeBubble(
      box.value,
      { width: bubble.offsetWidth, height: bubble.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight }
    )
  })
}

function show(target: EventTarget | null) {
  const found = resolveHelp(target as Element | null, t)
  if (!found || !found.text) {
    hide()
    return
  }
  if (current.value && current.value.element === found.element && current.value.text === found.text) return
  current.value = found
  position.value = { top: -9999, left: -9999 }
  place()
}

// pointermove rather than pointerover: the help also shows for the control that is
// already under the pointer when the mode is turned on. One update per frame.
let pending: EventTarget | null = null
let frame = 0
const onPointerMove = (event: Event) => {
  pending = event.target
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    show(pending)
  })
}
const onFocusIn = (event: Event) => show(event.target)
const onMove = () => place()
const onKeyDown = (event: KeyboardEvent) => {
  // Esc closes an open dialog or menu first; it leaves the help mode only when none is open.
  if (event.key === 'Escape' && !document.querySelector('.q-dialog, .q-menu')) active.value = false
}
const onLeaveWindow = (event: PointerEvent) => {
  if (!event.relatedTarget) hide()
}

function listen(on: boolean) {
  if (!on && frame) {
    cancelAnimationFrame(frame)
    frame = 0
  }
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('pointermove', onPointerMove, true)
  document[method]('focusin', onFocusIn, true)
  document[method]('keydown', onKeyDown as EventListener, true)
  document[method]('pointerout', onLeaveWindow as EventListener, true)
  window[method]('scroll', onMove, true)
  window[method]('resize', onMove)
}

watch(
  active,
  (on) => {
    if (!import.meta.client) return
    document.body.classList.toggle('help-mode', on)
    listen(on)
    if (!on) hide()
  },
  { immediate: true }
)

watch(() => route.fullPath, hide)

onBeforeUnmount(() => {
  if (!import.meta.client) return
  listen(false)
  document.body.classList.remove('help-mode')
})

// Development only: lets the browser tests check that every control has a help text.
if (import.meta.client && import.meta.dev) {
  ;(window as any).__zooHelp = {
    resolve: (element: Element) => {
      const found = resolveHelp(element, t)
      return found ? { text: found.text, source: found.source } : null
    }
  }
}
</script>

<style>
body.help-mode [data-help] {
  outline: 1px dashed rgba(128, 128, 128, 0.55);
  outline-offset: 2px;
  cursor: help;
}
/* The help bubble replaces the short tooltips while the help mode is on. */
body.help-mode .q-tooltip {
  display: none !important;
}
.help-mode-layer__outline {
  position: fixed;
  z-index: 9998;
  border: 2px solid var(--q-primary);
  border-radius: 6px;
  pointer-events: none;
}
.help-mode-layer__bubble {
  position: fixed;
  z-index: 9999;
  max-width: min(340px, calc(100vw - 16px));
  padding: 8px 12px;
  border-radius: 8px;
  background: #1f2328;
  color: #fff;
  font-size: 13px;
  line-height: 1.45;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
  pointer-events: none;
}
.body--dark .help-mode-layer__bubble {
  background: #f3f4f6;
  color: #1f2328;
}
.help-mode-layer__banner {
  position: fixed;
  z-index: 9997;
  left: 50%;
  bottom: max(16px, env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100vw - 32px);
  padding: 6px 8px 6px 14px;
  border-radius: 999px;
  background: var(--q-primary);
  color: #fff;
  font-size: 13px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
}
@media (prefers-reduced-motion: no-preference) {
  .help-mode-layer__outline {
    transition: top 0.08s ease, left 0.08s ease, width 0.08s ease, height 0.08s ease;
  }
}
</style>
