/**
 * Provenance of a job, built from the files the ZOO-Project DRU keeps next to the logs of a
 * CWL job (pure helpers, no Nuxt imports, so that they can be unit tested).
 *
 * The run folder of a job (`<server>/<namespace>/temp/<process>-<jobId>/`) holds:
 * - `report.json`: the usage report of Calrissian, one entry per step that ran (start, finish,
 *   CPU, memory, exit code);
 * - `output.json`: the outputs of the CWL workflow (the STAC catalog sent to S3...);
 * - `<step>.log`: the log of each step, published as the "Tool log" links of the job.
 *
 * With the description of the process, its application package (CWL) and the results of the
 * job, they give a W3C PROV view: data (inputs, results), activities (the steps) and agents
 * (who launched the job, the process, its authors, the workflow engine).
 *
 * When the server serves the provenance of the job itself (OGC API - Processes - Part 5), the
 * same view is built from its documents instead: see provPart5.ts.
 */
import { parseCwl, toArray } from './cwlGraph'
import { summarizeProvenance } from './processMetadata'

export type StepStatus = 'succeeded' | 'failed' | 'skipped' | 'unknown'

export interface ProvStep {
  /** Name of the step in report.json (the CWL step identifier) */
  id: string
  start?: string
  finish?: string
  seconds?: number
  cpus?: number
  ramMegabytes?: number
  exitCode?: number | null
  status: StepStatus
  logHref?: string
  /** Identifier of the CWL process the step runs, when the package is known */
  run?: string
  /** Container image of that process (DockerRequirement) */
  image?: string
  /** Step added around the workflow by the platform (stage-in, stage-out) */
  platform: boolean
  /** Times the step ran (scattered steps), when more than once */
  runs?: number
  /** Activity of a sub-workflow whose steps can be shown (Part 5 provenance) */
  subworkflow?: string
}

export interface ProvInput {
  id: string
  title?: string
  description?: string
  type?: string
  /** Value the job received (Part 5 provenance): a literal, or the members of an array */
  value?: string
  values?: string[]
  /** A secret (key, password, token): its value is never kept */
  secret?: boolean
  /** Parameter of the platform (stage-in, stage-out), hidden by default */
  platform?: boolean
  /** Not recorded as an input of the run: deduced from what its steps used */
  inferred?: boolean
}

export interface ProvResult {
  /** Node key: `result:<...>` */
  key: string
  kind: 'output' | 'file'
  label: string
  /** Identifier of the workflow output (output.json) */
  outputId?: string
  href?: string
  mediaType?: string
  /** STAC item holding the file */
  itemId?: string
  /** Literal value of an output that is not a link */
  value?: string
  /** SHA-1 of the content (Part 5 provenance) */
  sha1?: string
}

export interface ProvAgent {
  kind: 'user' | 'process' | 'author' | 'platform' | 'engine'
  name: string
  detail?: string
}

export interface ProvEdge {
  from: string
  to: string
}

export interface UsageTotals {
  start?: string
  finish?: string
  seconds?: number
  tasks?: number
  cpuHours?: number
  maxParallelCpus?: number
  maxParallelRamMegabytes?: number
}

export interface JobProvenance {
  jobId: string
  processId: string
  processVersion?: string
  status?: string
  created?: string
  started?: string
  finished?: string
  /** Namespace (user) of the run folder, e.g. `anonymous` */
  namespace?: string
  /** `files`: the run folder of the job; `part5`: the provenance served by the server */
  source: 'files' | 'part5'
  folderUrl?: string
  reportHref?: string
  outputsHref?: string
  agents: ProvAgent[]
  inputs: ProvInput[]
  steps: ProvStep[]
  results: ProvResult[]
  edges: ProvEdge[]
  totals: UsageTotals
  /**
   * Where the links between the steps come from: observed in the provenance served by the
   * server, the CWL package, or the times of the steps
   */
  wiring: 'observed' | 'package' | 'times'
}

export const inputKey = (id: string) => `input:${id}`
export const stepKey = (id: string) => `step:${id}`
export const MORE_RESULTS_KEY = 'result:more'

const stripHash = (id: unknown): string => (typeof id === 'string' ? id.replace(/^#/, '').trim() : '')
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined
const time = (iso?: string): number => {
  const ms = iso ? new Date(iso).getTime() : NaN
  return Number.isNaN(ms) ? NaN : ms
}

/** Last segment of a path or URL, without its query. */
export function basename(href: string): string {
  const path = String(href || '').split(/[?#]/)[0].replace(/\/+$/, '')
  return path.slice(path.lastIndexOf('/') + 1)
}

/** Steps added by the platform around the user's workflow (eoap-cwlwrap). */
export function isPlatformStep(id: string): boolean {
  return /^(node_)?stage_(in|out)(_\d+)?$/i.test(id)
}

/**
 * The "Tool log" links of a job: one per CWL step, in its run folder. Other `.log` links of
 * relation `related` are used when the server does not title them.
 */
export function toolLogs(links: any[] | undefined): Array<{ step: string; href: string }> {
  const related = (links || []).filter(
    (link) => link?.href && String(link.rel || '').toLowerCase() === 'related' && /\.log$/i.test(String(link.href).split(/[?#]/)[0])
  )
  const titled = related.filter((link) => /^tool log/i.test(String(link.title || '')))
  return (titled.length ? titled : related).map((link) => ({
    step: basename(link.href).replace(/\.log$/i, ''),
    href: String(link.href)
  }))
}

/** Run folder of a job, from its tool logs; null when the job has none (not a CWL job). */
export function jobRunFolder(links: any[] | undefined): { folderUrl: string; namespace?: string } | null {
  const logs = toolLogs(links)
  if (!logs.length) return null
  const href = logs[0].href.split(/[?#]/)[0]
  const folderUrl = href.slice(0, href.lastIndexOf('/'))
  if (!folderUrl) return null
  let namespace: string | undefined
  try {
    const segments = new URL(folderUrl).pathname.split('/').filter(Boolean)
    const index = segments.lastIndexOf('temp')
    if (index > 0) namespace = decodeURIComponent(segments[index - 1])
  } catch {
    /* relative or invalid URL: no namespace */
  }
  return { folderUrl, namespace }
}

/** Steps and totals of a Calrissian usage report (report.json); null when it is not one. */
export function parseUsageReport(doc: any): { steps: ProvStep[]; totals: UsageTotals } | null {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.children)) return null
  const steps: ProvStep[] = []
  const visit = (children: any[]) => {
    for (const child of children) {
      if (!child || typeof child !== 'object') continue
      if (Array.isArray(child.children) && child.children.length) {
        visit(child.children)
        continue
      }
      const id = text(child.name)
      if (!id) continue
      const exitCode = num(child.exit_code) ?? null
      steps.push({
        id,
        start: text(child.start_time),
        finish: text(child.finish_time),
        seconds: num(child.elapsed_seconds),
        cpus: num(child.cpus),
        ramMegabytes: num(child.ram_megabytes),
        exitCode,
        status: exitCode === null ? 'unknown' : exitCode === 0 ? 'succeeded' : 'failed',
        platform: isPlatformStep(id)
      })
    }
  }
  visit(doc.children)
  return {
    steps,
    totals: {
      start: text(doc.start_time),
      finish: text(doc.finish_time),
      seconds: num(doc.elapsed_seconds),
      tasks: num(doc.total_tasks),
      cpuHours: num(doc.total_cpu_hours),
      maxParallelCpus: num(doc.max_parallel_cpus),
      maxParallelRamMegabytes: num(doc.max_parallel_ram_megabytes)
    }
  }
}

/**
 * Outputs of the CWL workflow (output.json): `{ id: { value, type } }` as written by the
 * ZOO-Project runners, or CWL File / Directory objects.
 */
export function parseCwlOutputs(doc: any): Array<{ id: string; href?: string; value?: string }> {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return []
  const outputs: Array<{ id: string; href?: string; value?: string }> = []
  const add = (id: string, value: any) => {
    if (value === null || value === undefined) return
    if (Array.isArray(value)) {
      value.forEach((item, index) => add(value.length > 1 ? `${id}[${index}]` : id, item))
      return
    }
    if (typeof value === 'object') {
      if (value.class === 'File' || value.class === 'Directory') {
        const href = text(value.location) ?? text(value.path)
        outputs.push({ id, href })
        return
      }
      if ('value' in value) return add(id, value.value)
      return
    }
    const raw = String(value).trim()
    if (!raw) return
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) outputs.push({ id, href: raw })
    else outputs.push({ id, value: raw })
  }
  for (const [id, value] of Object.entries(doc)) add(id, value)
  return outputs
}

/** Files of the results of a job: the assets of its STAC items, or the references of an OGC results document. */
export function resultFiles(doc: any): Array<{ href: string; title: string; mediaType?: string; itemId?: string }> {
  const files: Array<{ href: string; title: string; mediaType?: string; itemId?: string }> = []
  const seen = new Set<string>()
  const push = (file: { href: string; title: string; mediaType?: string; itemId?: string }) => {
    if (seen.has(file.href)) return
    seen.add(file.href)
    files.push(file)
  }
  const visit = (node: any, key: string, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 8) return
    if (Array.isArray(node)) {
      node.forEach((item) => visit(item, key, depth + 1))
      return
    }
    if (node.type === 'FeatureCollection' && Array.isArray(node.features)) {
      node.features.forEach((feature: any) => visit(feature, key, depth + 1))
      return
    }
    if (node.assets && typeof node.assets === 'object') {
      for (const [assetKey, asset] of Object.entries<any>(node.assets)) {
        const href = text(asset?.href)
        if (href) push({ href, title: text(asset.title) || assetKey, mediaType: text(asset.type), itemId: text(node.id) })
      }
      return
    }
    const href = text(node.href)
    if (href && depth > 0) {
      push({ href, title: key || basename(href), mediaType: text(node.type) })
      return
    }
    for (const [childKey, value] of Object.entries(node)) {
      if (childKey !== 'links') visit(value, childKey, depth + 1)
    }
  }
  visit(doc, '', 0)
  return files
}

export interface CwlWiring {
  workflowId: string
  inputs: string[]
  /** Sources of each step: node keys (`input:<id>` or `step:<id>`) */
  steps: Array<{ id: string; run?: string; image?: string; sources: string[] }>
  /** Steps that produce each output of the workflow */
  outputs: Array<{ id: string; steps: string[] }>
}

const dockerImage = (tool: any): string | undefined => {
  for (const list of [tool?.requirements, tool?.hints]) {
    for (const item of toArray(list, 'class')) {
      if (item.class === 'DockerRequirement' || item.id === 'DockerRequirement') {
        const image = text(item.dockerPull) ?? text(item.dockerImageId)
        if (image) return image
      }
    }
  }
  return undefined
}

/**
 * Links between the inputs, the steps and the outputs of the workflow of an application
 * package (the Workflow named like the process, or the first one). Null when the package
 * has no Workflow.
 */
export function cwlWiring(input: unknown, processId?: string): CwlWiring | null {
  const doc = parseCwl(input)
  if (!doc) return null
  const graph: any[] = Array.isArray(doc.$graph) ? doc.$graph : [doc]
  const workflows = graph.filter((node) => node?.class === 'Workflow')
  const workflow = workflows.find((node) => stripHash(node.id) === processId) ?? workflows[0]
  if (!workflow) return null
  const workflowId = stripHash(workflow.id)
  const tools = new Map(graph.map((node) => [stripHash(node?.id), node]))
  const local = (ref: unknown) => {
    let value = stripHash(ref)
    if (workflowId && value.startsWith(`${workflowId}/`)) value = value.slice(workflowId.length + 1)
    return value
  }
  const inputs = toArray(workflow.inputs).map((item) => local(item.id).split('/').pop() || '').filter(Boolean)
  const rawSteps = toArray(workflow.steps, 'run')
  const stepIds = new Set(rawSteps.map((step) => local(step.id).split('/').pop() || ''))
  const refKey = (ref: unknown): string | null => {
    const value = local(ref)
    if (!value) return null
    const [head, ...rest] = value.split('/')
    if (rest.length && stepIds.has(head)) return stepKey(head)
    const last = value.split('/').pop() || ''
    return inputs.includes(last) ? inputKey(last) : null
  }
  const refs = (value: unknown): string[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).map(String)

  const steps = rawSteps.map((step) => {
    const id = local(step.id).split('/').pop() || ''
    const tool = typeof step.run === 'string' ? tools.get(stripHash(step.run)) : step.run
    const sources = new Set<string>()
    for (const entry of toArray(step.in, 'source')) {
      for (const ref of refs(entry.source)) {
        const key = refKey(ref)
        if (key && key !== stepKey(id)) sources.add(key)
      }
    }
    return {
      id,
      run: typeof step.run === 'string' ? stripHash(step.run) : text(step.run?.id),
      image: dockerImage(tool),
      sources: [...sources]
    }
  })
  const outputs = toArray(workflow.outputs).map((output) => ({
    id: local(output.id).split('/').pop() || '',
    steps: [
      ...new Set(
        refs(output.outputSource)
          .map(refKey)
          .filter((key): key is string => !!key && key.startsWith('step:'))
          .map((key) => key.slice(5))
      )
    ]
  }))
  return { workflowId, inputs, steps: steps.filter((step) => step.id), outputs: outputs.filter((output) => output.id) }
}

/**
 * Temporal layers of the steps: a step comes after every step that finished before it started.
 * Returns, for each step, the steps of the layer just before it (its likely predecessors).
 */
export function temporalPredecessors(steps: ProvStep[]): Map<string, string[]> {
  const timed = steps
    .filter((step) => !Number.isNaN(time(step.start)) && !Number.isNaN(time(step.finish)))
    .sort((a, b) => time(a.start) - time(b.start) || a.id.localeCompare(b.id))
  const layer = new Map<string, number>()
  const result = new Map<string, string[]>()
  for (const step of timed) {
    const before = timed.filter((other) => other !== step && layer.has(other.id) && time(other.finish) <= time(step.start))
    const level = before.length ? 1 + Math.max(...before.map((other) => layer.get(other.id) as number)) : 0
    layer.set(step.id, level)
    result.set(
      step.id,
      before.filter((other) => layer.get(other.id) === level - 1).map((other) => other.id)
    )
  }
  return result
}

export interface ProvenanceSources {
  job: any
  /** report.json */
  report: any
  /** output.json */
  outputs?: any
  /** results document of the job */
  results?: any
  /** description of the process */
  process?: any
  /** application package (CWL text or document) */
  cwl?: unknown
}

/** Assemble the provenance of a job; null when the job has no run folder or no usage report. */
export function buildJobProvenance(sources: ProvenanceSources): JobProvenance | null {
  const { job, process } = sources
  const folder = jobRunFolder(job?.links)
  const usage = parseUsageReport(sources.report)
  if (!folder || !usage) return null
  const processId = String(job?.processID ?? process?.id ?? '')
  const steps = usage.steps.map((step) => ({ ...step }))
  const byId = new Map(steps.map((step) => [step.id, step]))

  for (const log of toolLogs(job?.links)) {
    const step = byId.get(log.step)
    if (step) step.logHref = log.href
    else {
      const extra: ProvStep = { id: log.step, status: 'unknown', logHref: log.href, platform: isPlatformStep(log.step) }
      steps.push(extra)
      byId.set(extra.id, extra)
    }
  }

  // Steps of the report that run each step of the package: the step itself, or its scattered
  // copies (`<id>_1`, `<id>_2`...). A step of the package that did not run is added as skipped.
  const wiring = sources.cwl ? cwlWiring(sources.cwl, processId) : null
  const runsOf = new Map<string, string[]>()
  const wiredOf = new Map<string, CwlWiring['steps'][number]>()
  if (wiring) {
    for (const wired of wiring.steps) {
      const copy = new RegExp(`^${wired.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_\\d+$`)
      let matches = steps.filter((step) => step.id === wired.id)
      if (!matches.length) matches = steps.filter((step) => copy.test(step.id) && !wiring.steps.some((other) => other.id === step.id))
      if (!matches.length) {
        const skipped: ProvStep = { id: wired.id, status: 'skipped', platform: false }
        steps.push(skipped)
        byId.set(skipped.id, skipped)
        matches = [skipped]
      }
      for (const step of matches) {
        step.run = wired.run
        step.image = wired.image
        wiredOf.set(step.id, wired)
      }
      runsOf.set(wired.id, matches.map((step) => step.id))
    }
  }
  /** Node keys of the steps that ran a source of the package (`input:x` stays as is). */
  const resolve = (source: string): string[] =>
    source.startsWith('step:') ? (runsOf.get(source.slice(5)) ?? [source.slice(5)]).map(stepKey) : [source]

  // Inputs: the description of the process first, then the package.
  const inputs: ProvInput[] = []
  const described = process?.inputs && typeof process.inputs === 'object' ? process.inputs : {}
  for (const [id, input] of Object.entries<any>(described)) {
    const schemaType = input?.schema?.type ?? input?.schema?.oneOf?.map((s: any) => s?.type).filter(Boolean).join(' | ')
    inputs.push({ id, title: text(input?.title), description: text(input?.description), type: text(schemaType) })
  }
  for (const id of wiring?.inputs ?? []) if (!inputs.some((input) => input.id === id)) inputs.push({ id })

  // Results: the outputs of the workflow, then the files of the results document.
  const results: ProvResult[] = []
  const workflowOutputs = parseCwlOutputs(sources.outputs)
  for (const output of workflowOutputs) {
    results.push({
      key: `result:output:${output.id}`,
      kind: 'output',
      label: output.href ? basename(output.href) || output.id : output.id,
      outputId: output.id,
      href: output.href
    })
  }
  const known = new Set(results.map((result) => result.href).filter(Boolean))
  resultFiles(sources.results).forEach((file, index) => {
    if (known.has(file.href)) return
    results.push({
      key: `result:file:${index}`,
      kind: 'file',
      label: basename(file.href) || file.title,
      href: file.href,
      mediaType: file.mediaType,
      itemId: file.itemId
    })
  })

  // Links.
  const edges: ProvEdge[] = []
  const seen = new Set<string>()
  const link = (from: string, to: string) => {
    const key = `${from}>${to}`
    if (from === to || seen.has(key)) return
    seen.add(key)
    edges.push({ from, to })
  }
  const temporal = temporalPredecessors(steps)
  const userSteps = steps.filter((step) => !step.platform)
  const stageIns = steps.filter((step) => step.platform && /stage_in/i.test(step.id))
  const stageOuts = steps.filter((step) => step.platform && /stage_out/i.test(step.id))

  for (const step of steps) {
    if (step.platform) continue
    const fromPackage = wiredOf.get(step.id)
    if (fromPackage) {
      fromPackage.sources.flatMap(resolve).forEach((source) => link(source, stepKey(step.id)))
      continue
    }
    const before = (temporal.get(step.id) ?? []).filter((id) => !byId.get(id)?.platform || /stage_in/i.test(id))
    if (before.length) before.forEach((id) => link(stepKey(id), stepKey(step.id)))
    else if (!stageIns.length) inputs.forEach((input) => link(inputKey(input.id), stepKey(step.id)))
  }
  // Stage-in steps take the inputs and feed the first steps of the workflow.
  for (const stageIn of stageIns) {
    inputs.forEach((input) => link(inputKey(input.id), stepKey(stageIn.id)))
    for (const step of userSteps) {
      if (!edges.some((edge) => edge.to === stepKey(step.id) && edge.from.startsWith('step:'))) link(stepKey(stageIn.id), stepKey(step.id))
    }
  }

  // Steps that produce the outputs of the workflow: from the package, or else the last steps
  // that ran (those that feed no other step of the workflow).
  const feeding = new Set(
    edges.filter((edge) => edge.from.startsWith('step:') && edge.to.startsWith('step:')).map((edge) => edge.from.slice(5))
  )
  const lastSteps = userSteps.filter((step) => !feeding.has(step.id) && step.status !== 'skipped').map((step) => step.id)
  const producersOf = (outputId?: string): string[] => {
    const base = outputId?.replace(/\[\d+\]$/, '')
    const fromPackage = (wiring?.outputs.find((output) => output.id === base)?.steps ?? [])
      .flatMap((id) => runsOf.get(id) ?? [id])
      .filter((id) => byId.has(id))
    if (fromPackage.length) return fromPackage
    return lastSteps.length ? lastSteps : userSteps.map((step) => step.id)
  }
  const outputIds = workflowOutputs.map((output) => output.id)
  if (stageOuts.length) {
    stageOuts.forEach((stageOut, index) => {
      const match = /(\d+)$/.exec(stageOut.id)
      const position = match ? Number(match[1]) : index
      const outputId = stageOuts.length === outputIds.length ? outputIds[position] ?? outputIds[index] : undefined
      const producers = outputId ? producersOf(outputId) : [...new Set(outputIds.flatMap((id) => producersOf(id)))]
      ;(producers.length ? producers : producersOf()).forEach((id) => link(stepKey(id), stepKey(stageOut.id)))
      for (const result of results) {
        if (!outputId || result.kind === 'file' || result.outputId === outputId) link(stepKey(stageOut.id), result.key)
      }
    })
  } else {
    for (const result of results) {
      const producers = result.kind === 'output' ? producersOf(result.outputId) : [...new Set((outputIds.length ? outputIds : [undefined]).flatMap((id) => producersOf(id)))]
      producers.forEach((id) => link(stepKey(id), result.key))
    }
  }

  // Agents.
  const agents: ProvAgent[] = []
  if (folder.namespace) agents.push({ kind: 'user', name: folder.namespace })
  if (processId) agents.push({ kind: 'process', name: processId, detail: text(process?.version) })
  agents.push(...processAuthors(process))
  agents.push({ kind: 'engine', name: 'Calrissian' })

  const order = (step: ProvStep) => (Number.isNaN(time(step.start)) ? Number.MAX_SAFE_INTEGER : time(step.start))
  steps.sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id))

  return {
    jobId: String(job?.jobID ?? job?.id ?? ''),
    processId,
    processVersion: text(process?.version),
    status: text(job?.status),
    created: text(job?.created),
    started: text(job?.started),
    finished: text(job?.finished),
    namespace: folder.namespace,
    source: 'files',
    folderUrl: folder.folderUrl,
    reportHref: `${folder.folderUrl}/report.json`,
    outputsHref: `${folder.folderUrl}/output.json`,
    agents,
    inputs,
    steps,
    results,
    edges,
    totals: usage.totals,
    wiring: wiring ? 'package' : 'times'
  }
}

/** Authors of the package of a process (at most three), else its organisation. */
export function processAuthors(process: any): ProvAgent[] {
  const metadata = summarizeProvenance(process?.metadata)
  const organizations = metadata.organizations.map((org) => org.name).filter(Boolean)
  if (metadata.authors.length) {
    return metadata.authors.slice(0, 3).map((author) => ({ kind: 'author', name: author.name, detail: organizations[0] }))
  }
  return organizations.length ? [{ kind: 'author', name: organizations[0] }] : []
}

/** Results drawn in the graph: the outputs and the first files; the others are grouped in one node. */
export function visibleResults(results: ProvResult[], maxFiles = 6): { shown: ProvResult[]; hidden: ProvResult[] } {
  const shown: ProvResult[] = []
  const hidden: ProvResult[] = []
  let files = 0
  for (const result of results) {
    if (result.kind === 'output') shown.push(result)
    else if (files < maxFiles) {
      shown.push(result)
      files += 1
    } else hidden.push(result)
  }
  // A single extra file takes the place of the "more" node.
  if (hidden.length === 1) shown.push(hidden.pop() as ProvResult)
  return { shown, hidden }
}

export type NodeKind = 'input' | 'step' | 'result'

/** What a node of the graph shows. */
export interface NodeLabel {
  title: string
  caption?: string
  tooltip?: string
  /** input, step, output, file or more: the colour of the node */
  kind: 'input' | 'step' | 'output' | 'file' | 'more'
  status?: string
  platform?: boolean
  /** A sub-workflow whose steps can be opened */
  nested?: boolean
  /** A long title, in a smaller font */
  compact?: boolean
}

export interface LayoutNode {
  key: string
  kind: NodeKind
  column: number
  x: number
  y: number
  width: number
  height: number
}

export interface LayoutEdge {
  key: string
  from: string
  to: string
  path: string
}

export interface GraphLayout {
  width: number
  height: number
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  columns: Array<{ kind: 'inputs' | 'steps' | 'results'; x: number }>
}

// Five columns (inputs, three levels of steps, results) fit in the 1100 px page.
export const GRAPH_SIZES = { node: { width: 160, height: 60 }, columnGap: 48, rowGap: 28, padX: 16, padTop: 40, padBottom: 20 }

/**
 * Place the provenance in columns, left to right: inputs, the steps (one column per level of
 * the workflow), the results. Links are drawn as elbows through the gap before their target,
 * so that the links into or out of several nodes share one line there.
 */
export function layoutProvenance(prov: JobProvenance, maxFiles = 6): GraphLayout {
  const { node, columnGap, rowGap, padX, padTop, padBottom } = GRAPH_SIZES
  const { shown, hidden } = visibleResults(prov.results, maxFiles)
  const hiddenKeys = new Set(hidden.map((result) => result.key))
  const edgeList: ProvEdge[] = []
  const seen = new Set<string>()
  for (const edge of prov.edges) {
    const to = hiddenKeys.has(edge.to) ? MORE_RESULTS_KEY : edge.to
    const key = `${edge.from}>${to}`
    if (!seen.has(key)) {
      seen.add(key)
      edgeList.push({ from: edge.from, to })
    }
  }

  // Level of each step: longest chain of steps before it.
  const stepPreds = new Map<string, string[]>()
  for (const step of prov.steps) stepPreds.set(stepKey(step.id), [])
  for (const edge of edgeList) {
    if (edge.from.startsWith('step:') && stepPreds.has(edge.to) && stepPreds.has(edge.from)) stepPreds.get(edge.to)!.push(edge.from)
  }
  const level = new Map<string, number>()
  const levelOf = (key: string, depth = 0): number => {
    if (level.has(key)) return level.get(key)!
    if (depth > prov.steps.length) return 0
    const preds = stepPreds.get(key) ?? []
    const value = preds.length ? 1 + Math.max(...preds.map((pred) => levelOf(pred, depth + 1))) : 0
    level.set(key, value)
    return value
  }
  prov.steps.forEach((step) => levelOf(stepKey(step.id)))

  const hasInputs = prov.inputs.length > 0
  const stepOffset = hasInputs ? 1 : 0
  const stepLevels = prov.steps.length ? 1 + Math.max(...prov.steps.map((step) => level.get(stepKey(step.id)) ?? 0)) : 0
  const resultColumn = stepOffset + stepLevels
  const columnsNodes: Array<Array<{ key: string; kind: NodeKind }>> = []
  const put = (column: number, key: string, kind: NodeKind) => {
    while (columnsNodes.length <= column) columnsNodes.push([])
    columnsNodes[column].push({ key, kind })
  }
  prov.inputs.forEach((input) => put(0, inputKey(input.id), 'input'))
  prov.steps.forEach((step) => put(stepOffset + (level.get(stepKey(step.id)) ?? 0), stepKey(step.id), 'step'))
  const resultKeys = shown.map((result) => result.key).concat(hidden.length ? [MORE_RESULTS_KEY] : [])
  resultKeys.forEach((key) => put(resultColumn, key, 'result'))

  // Order each column by the mean row of its predecessors (fewer crossings).
  const row = new Map<string, number>()
  columnsNodes.forEach((nodes, column) => {
    if (column > 0) {
      const weight = (key: string) => {
        const rows = edgeList.filter((edge) => edge.to === key && row.has(edge.from)).map((edge) => row.get(edge.from)!)
        return rows.length ? rows.reduce((sum, value) => sum + value, 0) / rows.length : Number.POSITIVE_INFINITY
      }
      const weights = new Map(nodes.map((item) => [item.key, weight(item.key)]))
      nodes.sort((a, b) => {
        const wa = weights.get(a.key)!
        const wb = weights.get(b.key)!
        return wa === wb ? 0 : wa === Number.POSITIVE_INFINITY ? 1 : wb === Number.POSITIVE_INFINITY ? -1 : wa - wb
      })
    }
    nodes.forEach((item, index) => row.set(item.key, index))
  })

  const columnHeight = (count: number) => count * node.height + Math.max(0, count - 1) * rowGap
  const inner = Math.max(node.height, ...columnsNodes.map((nodes) => columnHeight(nodes.length)))
  const columnX = (column: number) => padX + column * (node.width + columnGap)
  const nodes: LayoutNode[] = []
  columnsNodes.forEach((items, column) => {
    const top = padTop + (inner - columnHeight(items.length)) / 2
    items.forEach((item, index) =>
      nodes.push({ key: item.key, kind: item.kind, column, x: columnX(column), y: top + index * (node.height + rowGap), width: node.width, height: node.height })
    )
  })

  const placed = new Map(nodes.map((item) => [item.key, item]))
  const edges: LayoutEdge[] = []
  for (const edge of edgeList) {
    const source = placed.get(edge.from)
    const target = placed.get(edge.to)
    if (!source || !target || target.column <= source.column) continue
    const sx = source.x + source.width
    const sy = source.y + source.height / 2
    const tx = target.x
    const ty = target.y + target.height / 2
    const bx = tx - columnGap / 2
    let path: string
    if (Math.abs(sy - ty) < 0.5) {
      path = `M ${sx} ${sy} H ${tx}`
    } else {
      const radius = Math.min(6, Math.abs(ty - sy) / 2)
      const dir = ty > sy ? 1 : -1
      path =
        `M ${sx} ${sy} H ${bx - radius} Q ${bx} ${sy} ${bx} ${sy + dir * radius} ` +
        `V ${ty - dir * radius} Q ${bx} ${ty} ${bx + radius} ${ty} H ${tx}`
    }
    edges.push({ key: `${edge.from}>${edge.to}`, from: edge.from, to: edge.to, path })
  }

  const columns: GraphLayout['columns'] = []
  if (hasInputs) columns.push({ kind: 'inputs', x: columnX(0) })
  if (prov.steps.length) columns.push({ kind: 'steps', x: columnX(stepOffset) })
  if (resultKeys.length) columns.push({ kind: 'results', x: columnX(resultColumn) })

  const count = Math.max(1, columnsNodes.length)
  return {
    width: padX * 2 + count * node.width + (count - 1) * columnGap,
    height: padTop + inner + padBottom,
    nodes,
    edges,
    columns
  }
}

/** Last lines of a step log, without the time and pod prefix the platform adds to each line. */
export function logExcerpt(log: unknown, maxLines = 8): { pod?: string; lines: string[] } {
  if (typeof log !== 'string') return { lines: [] }
  let pod: string | undefined
  const lines = log
    .split(/\r?\n/)
    .map((line) => {
      const match = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z?\s+-\s+(\S+)\s+-\s?(.*)$/.exec(line)
      if (!match) return line
      pod = pod ?? match[1]
      return match[2]
    })
    .filter((line) => line.trim())
  return { pod, lines: lines.slice(-maxLines) }
}

const qualified = (name: string) => ({ $: name, type: 'prov:QUALIFIED_NAME' })

/**
 * The provenance as a W3C PROV-JSON document (https://www.w3.org/submissions/prov-json/).
 * `apiRoot` is the root of the OGC API (`.../ogc-api`), used to name the job and the process.
 */
export function toProvJson(prov: JobProvenance, apiRoot?: string): Record<string, any> {
  const root = apiRoot ? apiRoot.replace(/\/+$/, '') : ''
  const prefix: Record<string, string> = {
    run: prov.folderUrl ? `${prov.folderUrl}/` : `urn:zoo-project:run:${prov.jobId}/`,
    schema: 'https://schema.org/',
    zoo: 'urn:zoo-project:provenance:'
  }
  if (root) prefix.ogc = `${root}/`
  const jobId = root ? `ogc:jobs/${prov.jobId}` : `zoo:job/${prov.jobId}`
  const processId = root ? `ogc:processes/${prov.processId}` : `zoo:process/${prov.processId}`
  const id = {
    input: (name: string) => `run:inputs/${encodeURIComponent(name)}`,
    step: (name: string) => `run:steps/${encodeURIComponent(name)}`,
    result: (key: string) => `run:results/${encodeURIComponent(key.replace(/^result:/, ''))}`
  }
  const nodeId = (key: string) =>
    key.startsWith('input:') ? id.input(key.slice(6)) : key.startsWith('step:') ? id.step(key.slice(5)) : id.result(key)

  const entity: Record<string, any> = {
    [processId]: {
      'prov:type': qualified('prov:Plan'),
      'prov:label': prov.processId,
      ...(prov.processVersion ? { 'schema:softwareVersion': prov.processVersion } : {})
    }
  }
  for (const input of prov.inputs) {
    entity[id.input(input.id)] = { 'prov:label': input.id, 'prov:type': qualified('zoo:Input'), ...(input.type ? { 'zoo:dataType': input.type } : {}) }
  }
  for (const result of prov.results) {
    entity[id.result(result.key)] = {
      'prov:label': result.label,
      'prov:type': qualified(result.kind === 'output' ? 'zoo:Output' : 'zoo:File'),
      ...(result.href ? { 'prov:location': result.href } : {}),
      ...(result.outputId ? { 'zoo:outputId': result.outputId } : {}),
      ...(result.mediaType ? { 'zoo:mediaType': result.mediaType } : {}),
      ...(result.itemId ? { 'zoo:stacItem': result.itemId } : {})
    }
  }

  const activity: Record<string, any> = {
    [jobId]: {
      'prov:label': prov.processId,
      ...(prov.started || prov.created ? { 'prov:startTime': prov.started || prov.created } : {}),
      ...(prov.finished ? { 'prov:endTime': prov.finished } : {}),
      ...(prov.status ? { 'zoo:status': prov.status } : {})
    }
  }
  for (const step of prov.steps) {
    activity[id.step(step.id)] = {
      'prov:label': step.id,
      'zoo:partOf': jobId,
      'zoo:status': step.status,
      ...(step.start ? { 'prov:startTime': step.start } : {}),
      ...(step.finish ? { 'prov:endTime': step.finish } : {}),
      ...(step.exitCode !== null && step.exitCode !== undefined ? { 'zoo:exitCode': step.exitCode } : {}),
      ...(step.cpus !== undefined ? { 'zoo:cpus': step.cpus } : {}),
      ...(step.ramMegabytes !== undefined ? { 'zoo:ramMegabytes': step.ramMegabytes } : {}),
      ...(step.image ? { 'zoo:image': step.image } : {}),
      ...(step.logHref ? { 'zoo:log': step.logHref } : {})
    }
  }

  const agent: Record<string, any> = {}
  const agentIds: Record<string, string> = {}
  prov.agents.forEach((item, index) => {
    if (item.kind === 'process') return
    const agentId = `zoo:agent/${item.kind}/${index}`
    agentIds[`${item.kind}:${index}`] = agentId
    agent[agentId] = {
      'prov:label': item.name,
      'prov:type': qualified(item.kind === 'engine' ? 'prov:SoftwareAgent' : 'prov:Person'),
      ...(item.detail ? { 'schema:affiliation': item.detail } : {})
    }
  })
  const agentsOf = (kind: ProvAgent['kind']) =>
    prov.agents.map((item, index) => (item.kind === kind ? agentIds[`${kind}:${index}`] : null)).filter((value): value is string => !!value)

  let counter = 0
  const relation = (entries: Array<Record<string, any>>) =>
    Object.fromEntries(entries.map((entry) => [`_:r${++counter}`, entry]))

  const used: Array<Record<string, any>> = []
  const informed: Array<Record<string, any>> = []
  const generated: Array<Record<string, any>> = []
  for (const edge of prov.edges) {
    if (edge.from.startsWith('input:') && edge.to.startsWith('step:')) used.push({ 'prov:activity': nodeId(edge.to), 'prov:entity': nodeId(edge.from) })
    else if (edge.from.startsWith('step:') && edge.to.startsWith('step:')) informed.push({ 'prov:informed': nodeId(edge.to), 'prov:informant': nodeId(edge.from) })
    else if (edge.from.startsWith('step:') && edge.to.startsWith('result:')) {
      const step = prov.steps.find((item) => stepKey(item.id) === edge.from)
      generated.push({ 'prov:entity': nodeId(edge.to), 'prov:activity': nodeId(edge.from), ...(step?.finish ? { 'prov:time': step.finish } : {}) })
    }
  }
  for (const input of prov.inputs) used.push({ 'prov:activity': jobId, 'prov:entity': id.input(input.id) })

  const associated: Array<Record<string, any>> = []
  for (const user of agentsOf('user')) associated.push({ 'prov:activity': jobId, 'prov:agent': user, 'prov:plan': processId })
  for (const engine of agentsOf('engine')) {
    associated.push({ 'prov:activity': jobId, 'prov:agent': engine, 'prov:plan': processId })
    for (const step of prov.steps) if (step.status !== 'skipped') associated.push({ 'prov:activity': id.step(step.id), 'prov:agent': engine })
  }
  const attributed = agentsOf('author').map((author) => ({ 'prov:entity': processId, 'prov:agent': author }))

  const document: Record<string, any> = { prefix, entity, activity, agent }
  if (used.length) document.used = relation(used)
  if (informed.length) document.wasInformedBy = relation(informed)
  if (generated.length) document.wasGeneratedBy = relation(generated)
  if (associated.length) document.wasAssociatedWith = relation(associated)
  if (attributed.length) document.wasAttributedTo = relation(attributed)
  return document
}
