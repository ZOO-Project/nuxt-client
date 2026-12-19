/**
 * Whether the help mode is on (the "?" button of the header): while it is,
 * hovering or focusing a control shows what it does (HelpModeLayer).
 */
export function useHelpMode() {
  const active = useState<boolean>('help-mode', () => false)
  const toggle = () => {
    active.value = !active.value
  }
  return { active, toggle }
}
