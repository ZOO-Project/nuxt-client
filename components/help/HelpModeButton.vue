<template>
  <q-btn
    round
    dense
    size="sm"
    :outline="!active"
    :unelevated="active"
    :color="color"
    :text-color="active ? activeTextColor : undefined"
    label="?"
    class="help-mode-button"
    :aria-pressed="active ? 'true' : 'false'"
    :aria-label="active ? t('Leave help mode') : t('Help mode')"
    :data-help="t('Help mode: once it is on, hover over a button or a field to see what it does. Click again or press Esc to leave it.')"
    @click="toggle"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** The "?" button of the header that turns the help mode on and off. */
withDefaults(defineProps<{ color?: string; activeTextColor?: string }>(), {
  color: 'primary',
  activeTextColor: 'white'
})

const { t } = useI18n()
const { active, toggle } = useHelpMode()
</script>

<style scoped>
.help-mode-button {
  font-weight: 700;
  font-size: 15px;
}
</style>
