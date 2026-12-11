/**
 * Help mode: once the "?" button of the header is on, hovering (or focusing) a
 * control shows what it does.
 *
 * Our own controls carry their explanation in a `data-help` attribute (already
 * translated). Controls drawn by libraries (Quasar table internals, Leaflet,
 * Leaflet-Geoman, Swagger UI) cannot carry it: HELP_RULES match them with a CSS
 * selector. The texts of the rules are i18n keys (English text, as everywhere
 * in this application).
 */

export type HelpRule = { selector: string; text: string }

export type HelpTarget = {
  element: Element
  text: string
  /** attribute: data-help; rule: HELP_RULES; label: aria-label/title of a control without help; none: no text. */
  source: 'attribute' | 'rule' | 'label' | 'none'
}

/** Ordered from the most specific to the most general: the first rule that matches an element wins. */
export const HELP_RULES: HelpRule[] = [
  // Tables (Quasar)
  { selector: '.jobs-table thead .q-checkbox', text: 'Select or clear every job of this page.' },
  { selector: '.jobs-table .q-checkbox', text: 'Select this job, to delete several jobs at once.' },
  { selector: '.jobs-table tbody tr', text: 'Click the row to open the page of this job.' },
  { selector: '.processes-table .process-row', text: 'Click the row to show or hide the preview of this process.' },
  { selector: '.processes-table .process-preview-row', text: 'Preview of this process: graph of its package, inputs, outputs and metadata. Click its row again to close it.' },
  { selector: 'th.sortable', text: 'Sort the list by this column. Click again to reverse the order.' },
  { selector: '.q-table__bottom .q-select', text: 'Choose how many rows each page shows.' },
  { selector: '.q-table__bottom .q-btn', text: 'Go to the previous or the next page of the list.' },
  // Fields and chips (Quasar)
  { selector: '.q-field__focusable-action', text: 'Clear this field.' },
  { selector: '.q-chip__icon--remove', text: 'Remove this value.' },
  { selector: '.q-tabs__arrow', text: 'Show the tabs that do not fit on the screen.' },
  // Workflow graph
  { selector: '.cwl-graph__canvas', text: 'Workflow graph: scroll to zoom, drag the background to move it, drag a node to place it, click a node or a link to see its details.' },
  // Maps (Leaflet, Leaflet-Geoman)
  { selector: '.leaflet-control-zoom-in', text: 'Zoom in on the map.' },
  { selector: '.leaflet-control-zoom-out', text: 'Zoom out of the map.' },
  { selector: '.button-container:has(.leaflet-pm-icon-rectangle)', text: 'Draw the bounding box: click one corner on the map, then the opposite corner.' },
  { selector: '.button-container:has(.leaflet-pm-icon-edit)', text: 'Change the bounding box: drag the corners of the rectangle.' },
  { selector: '.button-container:has(.leaflet-pm-icon-delete)', text: 'Remove the bounding box: choose this tool, then click the rectangle.' },
  { selector: '.leaflet-pm-action.action-cancel', text: 'Stop drawing without keeping the rectangle.' },
  { selector: '.leaflet-pm-action.action-finish', text: 'Stop editing and keep the rectangle.' },
  { selector: '.leaflet-control-attribution a', text: 'Open the website of the map data provider.' },
  { selector: '.geo-preview', text: 'Map of this result: scroll to zoom, drag to move the map.' },
  { selector: '#bbox-map', text: 'Map of the bounding box: draw a rectangle with the tool on the left, scroll to zoom, drag to move the map.' },
  // Swagger UI
  { selector: '.swagger-ui .btn.authorize', text: 'Give your credentials or your token for the requests sent from this page.' },
  { selector: '.swagger-ui .authorization__btn', text: 'This operation needs credentials: click to give them.' },
  { selector: '.swagger-ui .servers select', text: 'Choose the server the requests are sent to.' },
  { selector: '.swagger-ui .try-out__btn', text: 'Fill in the parameters and send this request from the page (Try it out), or stop (Cancel).' },
  { selector: '.swagger-ui .btn.execute', text: 'Send the request to the server and show its answer below.' },
  { selector: '.swagger-ui .btn-clear', text: 'Clear the request and the answer shown below.' },
  { selector: '.swagger-ui .copy-to-clipboard', text: 'Copy to the clipboard.' },
  { selector: '.swagger-ui .download-contents', text: 'Download the answer as a file.' },
  { selector: '.swagger-ui .tablinks', text: 'Switch between an example and the schema.' },
  { selector: '.swagger-ui .parameters select, .swagger-ui .parameters input, .swagger-ui .parameters textarea, .swagger-ui textarea.body-param__text', text: 'Value of this parameter for the request.' },
  { selector: '.swagger-ui select.content-type, .swagger-ui .content-type-wrapper select', text: 'Media type of the request body or of the expected answer.' },
  { selector: '.swagger-ui .opblock-tag', text: 'Show or hide the operations of this group.' },
  { selector: '.swagger-ui .opblock-summary', text: 'Show or hide the details of this operation: parameters, request body and answers.' },
  { selector: '.swagger-ui .models-control, .swagger-ui section.models h4', text: 'Show or hide the data schemas of the API.' },
  { selector: '.swagger-ui .model-box-control, .swagger-ui .model-toggle', text: 'Show or hide the fields of this schema.' },
  { selector: '.swagger-ui .info a', text: 'Open this link.' },
  { selector: '.swagger-ui a.nostyle, .swagger-ui .opblock-summary-path a', text: 'Link to this operation in the page.' },
  // Metadata of a process (schema.org terms and types are links to their definition)
  { selector: '.process-metadata__dl dt a, .metadata-value__type', text: 'Open the definition of this schema.org term in a new tab.' },
  { selector: '.metadata-value__object a, .process-metadata__dl dd > a, .process-metadata__dl dd .metadata-value__break', text: 'Open this link in a new tab.' }
]

/** Controls that can be clicked, focused or typed in. */
export const INTERACTIVE_SELECTOR = [
  'a[href]', 'button', 'input', 'select', 'textarea', 'summary',
  '[role="button"]', '[role="tab"]', '[role="checkbox"]', '[role="switch"]', '[role="radio"]', '[role="combobox"]',
  '.q-btn', '.q-field', '.q-toggle', '.q-checkbox', '.q-radio', '.q-item--clickable', '.q-chip--clickable'
].join(', ')

/** The inner control of a Quasar field that receives the data-help attribute. */
const FIELD_CONTROL_WITH_HELP = 'input[data-help], textarea[data-help], select[data-help], .q-field__native[data-help], .q-field__input[data-help]'

/** True when `target` is in the content of the expansion item `item` (its header keeps the help, its content does not). */
function inExpansionContent(item: Element, target: Element): boolean {
  if (!item.classList.contains('q-expansion-item')) return false
  for (let el: Element | null = target; el && el !== item; el = el.parentElement) {
    if (el.classList.contains('q-expansion-item__content') && el.closest('.q-expansion-item') === item) return true
  }
  return false
}

function closestSafe(target: Element, selector: string): Element | null {
  try {
    return target.closest(selector)
  } catch {
    // A selector the browser does not support (for example :has in an old browser).
    return null
  }
}

/**
 * The explanation for the control under the pointer (or focused): the closest
 * element with a data-help attribute or matching a rule, the innermost one
 * when there are several, else the aria-label or title of the control.
 */
export function resolveHelp(
  target: Element | null | undefined,
  translate: (key: string) => string = (key) => key,
  rules: HelpRule[] = HELP_RULES
): HelpTarget | null {
  if (!target || typeof (target as Element).closest !== 'function') return null
  if (target.closest('[data-help-ignore]')) return null

  const candidates: HelpTarget[] = []

  let owner = target.closest('[data-help]')
  while (owner && inExpansionContent(owner, target)) owner = owner.parentElement?.closest('[data-help]') ?? null
  const ownText = owner?.getAttribute('data-help')?.trim()
  if (owner && ownText) candidates.push({ element: owner, text: ownText, source: 'attribute' })

  // Quasar fields (q-input, q-select, q-file) put the attributes on their inner
  // control: the whole field (label, border, icons) takes the help of that control.
  const field = target.closest('.q-field')
  const fieldControl = field?.querySelector(FIELD_CONTROL_WITH_HELP)
  const fieldText = fieldControl?.getAttribute('data-help')?.trim()
  if (field && fieldText) candidates.push({ element: field, text: fieldText, source: 'attribute' })

  for (const rule of rules) {
    const match = closestSafe(target, rule.selector)
    if (match) candidates.push({ element: match, text: translate(rule.text), source: 'rule' })
  }

  if (candidates.length) {
    // All candidates are ancestors of the target: keep the innermost, the first one on a tie.
    const best = candidates.reduce((kept, c) => (c.element !== kept.element && kept.element.contains(c.element) ? c : kept))
    // The inner control of a field explains the whole field: outline the field.
    if (field && best.element !== field && field.contains(best.element) && best.element.matches(FIELD_CONTROL_WITH_HELP)) {
      return { ...best, element: field }
    }
    return best
  }

  const control = closestSafe(target, INTERACTIVE_SELECTOR)
  if (!control) return null
  const label = (control.getAttribute('aria-label') || control.getAttribute('title') || '').trim()
  return { element: control, text: label, source: label ? 'label' : 'none' }
}

export type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number }
export type Size = { width: number; height: number }

/** Position of the help bubble: under the control, or above it when there is no room, kept inside the window. */
export function placeBubble(box: Box, bubble: Size, viewport: Size, gap = 8, margin = 8): { top: number; left: number; placement: 'below' | 'above' } {
  const below = box.bottom + gap
  const above = box.top - gap - bubble.height
  const placement = below + bubble.height <= viewport.height - margin || above < margin ? 'below' : 'above'
  const top = placement === 'below' ? below : above
  const centered = box.left + box.width / 2 - bubble.width / 2
  const left = Math.max(margin, Math.min(centered, viewport.width - bubble.width - margin))
  return { top: Math.max(margin, top), left, placement }
}

/** Help of a navigation tab, from its path (the tabs come from the links of the landing page). */
export function navHelpText(path: string): string {
  const page = String(path || '').replace(/\/+$/, '').split('/').pop() || ''
  switch (page) {
    case '':
      return 'Go to the home page: description of the server, capabilities and links.'
    case 'swagger':
      return 'Open the interactive documentation (OpenAPI) of the server API.'
    case 'conformance':
      return 'List the OGC conformance classes this server declares.'
    case 'processes':
      return 'List the processes: run one, see its description or deploy a new one.'
    case 'jobs':
      return 'List your jobs: follow their status and open their results.'
    default:
      return 'Open this page of the server.'
  }
}
