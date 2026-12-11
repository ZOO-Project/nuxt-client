import { describe, expect, it } from 'vitest'
import {
  GRAPH_SIZES,
  MORE_RESULTS_KEY,
  buildJobProvenance,
  cwlWiring,
  jobRunFolder,
  layoutProvenance,
  logExcerpt,
  parseCwlOutputs,
  parseUsageReport,
  resultFiles,
  temporalPredecessors,
  toProvJson,
  toolLogs,
  visibleResults
} from '../composables/utils/provenance'

// A helloworld_pipeline job of the local stack (anonymous namespace), as the server gives it.
const folder = 'http://localhost:8080/anonymous/temp/helloworld-pipeline-e51b3096-f4c3-11f1-a452-322a8287af50'
const job = {
  jobID: 'e51b3096-f4c3-11f1-a452-322a8287af50',
  processID: 'helloworld_pipeline',
  status: 'successful',
  created: '2026-12-10T18:02:43.004Z',
  started: '2026-12-10T18:02:43.004Z',
  finished: '2026-12-10T18:03:29.719Z',
  links: [
    { rel: 'monitor', type: 'application/json', href: 'http://localhost:8080/ogc-api/jobs/e51b3096-f4c3-11f1-a452-322a8287af50' },
    { rel: 'http://www.opengis.net/def/rel/ogc/1.0/results', type: 'application/json', href: 'http://localhost:8080/ogc-api/jobs/e51b3096-f4c3-11f1-a452-322a8287af50/results' },
    { rel: 'related', type: 'text/plain', title: 'Tool log step_helloworld.log', href: `${folder}/step_helloworld.log` },
    { rel: 'related', type: 'text/plain', title: 'Tool log step_sleep.log', href: `${folder}/step_sleep.log` },
    { rel: 'related', type: 'text/plain', title: 'Tool log step_2stac.log', href: `${folder}/step_2stac.log` },
    { rel: 'related', type: 'text/plain', title: 'Tool log stage_out_0.log', href: `${folder}/stage_out_0.log` }
  ]
}
const child = (name: string, start: string, finish: string, seconds: number, exit = 0) => ({
  cpus: 1.0,
  ram_megabytes: 268.435456,
  disk_megabytes: 0.0,
  exit_code: exit,
  node_selectors: {},
  name,
  start_time: `2026-12-10T18:03:${start}+00:00`,
  finish_time: `2026-12-10T18:03:${finish}+00:00`,
  elapsed_seconds: seconds
})
const report = {
  cores_allowed: 2.0,
  children: [
    child('step_helloworld', '06', '07', 1),
    child('step_sleep', '06', '08', 2),
    child('step_2stac', '09', '10', 1),
    child('stage_out_0', '12', '13', 1)
  ],
  start_time: '2026-12-10T18:03:06+00:00',
  finish_time: '2026-12-10T18:03:13+00:00',
  elapsed_seconds: 7.0,
  total_cpu_hours: 0.001388888888888889,
  total_tasks: 4,
  max_parallel_cpus: 2.0,
  max_parallel_ram_megabytes: 536.870912
}
const outputs = {
  wf_outputs: {
    value: 's3://results/e51b3096-f4c3-11f1-a452-322a8287af50-hy6ge2/catalog.json\n',
    type: 'https://raw.githubusercontent.com/eoap/schemas/main/string_format.yaml#URI'
  }
}
const results = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'item_result',
      properties: { datetime: '2026-12-10T18:03:08.294000Z' },
      links: [{ rel: 'self', href: 's3://results/x/item_result/item_result.json' }],
      assets: { result: { href: 's3://results/x/item_result/result.txt', type: 'text/plain', roles: ['data'] } }
    }
  ]
}
const process = {
  id: 'helloworld_pipeline',
  version: '0.4.0',
  inputs: {
    seconds: { schema: { nullable: true, type: 'integer' } },
    name: { schema: { type: 'string' } }
  },
  metadata: [
    { role: 'https://schema.org/author', value: { '@type': 'Person', name: 'Ada Author' } },
    { role: 'https://schema.org/producer', value: { '@type': 'Organization', name: 'Example Lab', url: 'https://example.org' } }
  ]
}
// The workflow of the package (its schema.org metadata left out).
const cwl = `
cwlVersion: v1.2
$graph:
- class: Workflow
  id: helloworld_pipeline
  inputs:
    seconds:
      type: int?
    name:
      type: string
  steps:
    step_sleep:
      when: $(inputs.seconds != null)
      run: '#sleep'
      in:
        seconds: seconds
      out:
      - res
    step_helloworld:
      run: '#helloworld'
      in:
        name: name
      out:
      - result
    step_2stac:
      run: '#2stac2_simulation'
      in:
        result: step_helloworld/result
      out:
      - stac_result
  outputs:
  - id: wf_outputs
    outputSource:
    - step_2stac/stac_result
    type: Directory
- class: CommandLineTool
  id: sleep
  requirements:
    DockerRequirement:
      dockerPull: registry.example.org/sleep:0.1.0
- class: CommandLineTool
  id: helloworld
  hints:
  - class: DockerRequirement
    dockerPull: registry.example.org/hello-world:0.1.0
- class: CommandLineTool
  id: 2stac2_simulation
`

const keys = (edges: Array<{ from: string; to: string }>) => edges.map((edge) => `${edge.from} > ${edge.to}`).sort()

describe('run folder of a job', () => {
  it('finds the folder and the namespace from the tool logs', () => {
    expect(toolLogs(job.links).map((log) => log.step)).toEqual(['step_helloworld', 'step_sleep', 'step_2stac', 'stage_out_0'])
    expect(jobRunFolder(job.links)).toEqual({ folderUrl: folder, namespace: 'anonymous' })
  })

  it('has none without tool logs, and no namespace under the shared temp folder', () => {
    expect(jobRunFolder(job.links.slice(0, 2))).toBeNull()
    expect(jobRunFolder(undefined)).toBeNull()
    expect(jobRunFolder([{ rel: 'related', href: 'http://zoo/temp/run-1/step.log' }])).toEqual({ folderUrl: 'http://zoo/temp/run-1' })
  })
})

describe('parseUsageReport', () => {
  it('reads the steps and the totals of a Calrissian report', () => {
    const usage = parseUsageReport(report)!
    expect(usage.steps.map((step) => step.id)).toEqual(['step_helloworld', 'step_sleep', 'step_2stac', 'stage_out_0'])
    expect(usage.steps[1]).toMatchObject({ seconds: 2, cpus: 1, exitCode: 0, status: 'succeeded', platform: false })
    expect(usage.steps[3].platform).toBe(true)
    expect(usage.totals).toMatchObject({ seconds: 7, tasks: 4, maxParallelCpus: 2 })
  })

  it('marks failed steps, flattens nested reports and refuses other documents', () => {
    const usage = parseUsageReport({ children: [{ children: [{ name: 'a', exit_code: 1 }, { name: 'b', exit_code: null }] }] })!
    expect(usage.steps.map((step) => [step.id, step.status])).toEqual([['a', 'failed'], ['b', 'unknown']])
    expect(parseUsageReport({ children: [] })!.steps).toEqual([])
    expect(parseUsageReport({ title: 'NotFound' })).toBeNull()
    expect(parseUsageReport('text')).toBeNull()
  })
})

describe('outputs and result files', () => {
  it('reads output.json as written by the runners, or as CWL files', () => {
    expect(parseCwlOutputs(outputs)).toEqual([{ id: 'wf_outputs', href: 's3://results/e51b3096-f4c3-11f1-a452-322a8287af50-hy6ge2/catalog.json' }])
    expect(parseCwlOutputs({ out: { class: 'File', location: 'file:///tmp/a.tif' }, n: 3, list: ['x', 'y'] })).toEqual([
      { id: 'out', href: 'file:///tmp/a.tif' },
      { id: 'n', value: '3' },
      { id: 'list[0]', value: 'x' },
      { id: 'list[1]', value: 'y' }
    ])
    expect(parseCwlOutputs(null)).toEqual([])
  })

  it('lists the assets of the STAC items and the references of an OGC results document', () => {
    expect(resultFiles(results)).toEqual([{ href: 's3://results/x/item_result/result.txt', title: 'result', mediaType: 'text/plain', itemId: 'item_result' }])
    expect(resultFiles({ image: { href: 'http://zoo/out.png', type: 'image/png' }, links: [{ href: 'http://zoo/self' }] })).toEqual([
      { href: 'http://zoo/out.png', title: 'image', mediaType: 'image/png' }
    ])
  })
})

describe('cwlWiring', () => {
  it('links the inputs, the steps and the outputs of the workflow', () => {
    const wiring = cwlWiring(cwl, 'helloworld_pipeline')!
    expect(wiring.inputs).toEqual(['seconds', 'name'])
    expect(wiring.steps).toEqual([
      { id: 'step_sleep', run: 'sleep', image: 'registry.example.org/sleep:0.1.0', sources: ['input:seconds'] },
      { id: 'step_helloworld', run: 'helloworld', image: 'registry.example.org/hello-world:0.1.0', sources: ['input:name'] },
      { id: 'step_2stac', run: '2stac2_simulation', image: undefined, sources: ['step:step_helloworld'] }
    ])
    expect(wiring.outputs).toEqual([{ id: 'wf_outputs', steps: ['step_2stac'] }])
  })

  it('reads prefixed references and has nothing for a package without a Workflow', () => {
    const wiring = cwlWiring({
      class: 'Workflow',
      id: '#main',
      inputs: [{ id: '#main/a' }],
      steps: [
        { id: '#main/one', run: '#tool', in: [{ id: '#main/one/x', source: '#main/a' }] },
        { id: '#main/two', run: '#tool', in: [{ id: '#main/two/x', source: ['#main/one/out', '#main/a'] }] }
      ],
      outputs: [{ id: '#main/o', outputSource: '#main/two/out' }]
    })!
    expect(wiring.steps.map((step) => step.sources)).toEqual([['input:a'], ['step:one', 'input:a']])
    expect(wiring.outputs).toEqual([{ id: 'o', steps: ['two'] }])
    expect(cwlWiring('class: CommandLineTool\nid: tool')).toBeNull()
    expect(cwlWiring('')).toBeNull()
  })
})

describe('temporalPredecessors', () => {
  it('puts a step after the steps that finished before it started', () => {
    const order = temporalPredecessors(parseUsageReport(report)!.steps)
    expect(order.get('step_helloworld')).toEqual([])
    expect(order.get('step_sleep')).toEqual([])
    expect(order.get('step_2stac')).toEqual(['step_helloworld', 'step_sleep'])
    expect(order.get('stage_out_0')).toEqual(['step_2stac'])
  })
})

describe('buildJobProvenance', () => {
  it('deduces the links from the times of the steps without the package', () => {
    const prov = buildJobProvenance({ job, report, outputs, results, process })!
    expect(prov.wiring).toBe('times')
    expect(prov.folderUrl).toBe(folder)
    expect(prov.reportHref).toBe(`${folder}/report.json`)
    expect(prov.inputs.map((input) => [input.id, input.type])).toEqual([['seconds', 'integer'], ['name', 'string']])
    expect(prov.steps.map((step) => step.id)).toEqual(['step_helloworld', 'step_sleep', 'step_2stac', 'stage_out_0'])
    expect(prov.steps[2].logHref).toBe(`${folder}/step_2stac.log`)
    expect(prov.results.map((result) => [result.kind, result.label])).toEqual([['output', 'catalog.json'], ['file', 'result.txt']])
    expect(keys(prov.edges)).toEqual(
      [
        'input:name > step:step_helloworld',
        'input:name > step:step_sleep',
        'input:seconds > step:step_helloworld',
        'input:seconds > step:step_sleep',
        'step:step_helloworld > step:step_2stac',
        'step:step_sleep > step:step_2stac',
        'step:step_2stac > step:stage_out_0',
        'step:stage_out_0 > result:output:wf_outputs',
        'step:stage_out_0 > result:file:0'
      ].sort()
    )
    expect(prov.agents).toEqual([
      { kind: 'user', name: 'anonymous' },
      { kind: 'process', name: 'helloworld_pipeline', detail: '0.4.0' },
      { kind: 'author', name: 'Ada Author', detail: 'Example Lab' },
      { kind: 'engine', name: 'Calrissian' }
    ])
  })

  it('takes the links from the application package when it is known', () => {
    const prov = buildJobProvenance({ job, report, outputs, results, process, cwl })!
    expect(prov.wiring).toBe('package')
    expect(prov.steps.find((step) => step.id === 'step_helloworld')?.image).toBe('registry.example.org/hello-world:0.1.0')
    expect(keys(prov.edges)).toEqual(
      [
        'input:name > step:step_helloworld',
        'input:seconds > step:step_sleep',
        'step:step_helloworld > step:step_2stac',
        'step:step_2stac > step:stage_out_0',
        'step:stage_out_0 > result:output:wf_outputs',
        'step:stage_out_0 > result:file:0'
      ].sort()
    )
  })

  it('shows the steps of the package that did not run, and the scattered copies of a step', () => {
    const skipped = buildJobProvenance({
      job: { ...job, links: job.links.filter((link) => !String(link.href).includes('step_sleep')) },
      report: { ...report, children: report.children.filter((c) => c.name !== 'step_sleep') },
      outputs,
      cwl
    })!
    expect(skipped.steps.find((step) => step.id === 'step_sleep')?.status).toBe('skipped')

    const log = (step: string) => ({ rel: 'related', type: 'text/plain', title: `Tool log ${step}.log`, href: `${folder}/${step}.log` })
    const scattered = buildJobProvenance({
      job: { ...job, links: ['step_helloworld_1', 'step_helloworld_2', 'step_2stac'].map(log) },
      report: {
        children: [child('step_helloworld_1', '06', '07', 1), child('step_helloworld_2', '06', '07', 1), child('step_2stac', '09', '10', 1)]
      },
      cwl
    })!
    expect(keys(scattered.edges).filter((edge) => edge.endsWith('step:step_2stac'))).toEqual([
      'step:step_helloworld_1 > step:step_2stac',
      'step:step_helloworld_2 > step:step_2stac'
    ])
  })

  it('has no provenance without a run folder or a usage report', () => {
    expect(buildJobProvenance({ job: { ...job, links: [] }, report })).toBeNull()
    expect(buildJobProvenance({ job, report: { title: 'NotFound' } })).toBeNull()
  })
})

describe('layoutProvenance', () => {
  it('places inputs, step levels and results in columns', () => {
    const prov = buildJobProvenance({ job, report, outputs, results, process, cwl })!
    const layout = layoutProvenance(prov)
    const { node, columnGap, padX } = GRAPH_SIZES
    const column = (key: string) => layout.nodes.find((item) => item.key === key)!.column
    expect(column('input:name')).toBe(0)
    expect(column('step:step_helloworld')).toBe(1)
    expect(column('step:step_sleep')).toBe(1)
    expect(column('step:step_2stac')).toBe(2)
    expect(column('step:stage_out_0')).toBe(3)
    expect(column('result:file:0')).toBe(4)
    expect(layout.width).toBe(padX * 2 + 5 * node.width + 4 * columnGap)
    expect(layout.columns.map((item) => item.kind)).toEqual(['inputs', 'steps', 'results'])
    // name feeds step_helloworld, which feeds the next steps: they share a row.
    const y = (key: string) => layout.nodes.find((item) => item.key === key)!.y
    expect(y('input:name')).toBe(y('step:step_helloworld'))
    const straight = layout.edges.find((edge) => edge.to === 'step:stage_out_0')!
    expect(straight.path).toMatch(/^M \d+ [\d.]+ H \d+$/)
    expect(layout.edges).toHaveLength(prov.edges.length)
  })

  it('groups the files past the limit in one node', () => {
    const many = { ...results, features: [{ ...results.features[0], assets: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`a${i}`, { href: `s3://r/${i}.tif` }])) }] }
    const prov = buildJobProvenance({ job, report, outputs, results: many })!
    expect(visibleResults(prov.results, 6).hidden).toHaveLength(3)
    const layout = layoutProvenance(prov, 6)
    expect(layout.nodes.filter((item) => item.kind === 'result').map((item) => item.key)).toContain(MORE_RESULTS_KEY)
    expect(layout.edges.some((edge) => edge.to === MORE_RESULTS_KEY)).toBe(true)
  })
})

describe('logExcerpt', () => {
  it('keeps the last lines without the time and pod prefix', () => {
    const log = [
      '2026-12-10T18:03:10.360507Z - step-2stac-pod-wunnjtfg - INFO [2STAC2] Process started',
      '2026-12-10T18:03:10.406999Z - step-2stac-pod-wunnjtfg - ',
      '2026-12-10T18:03:10.407357Z - step-2stac-pod-wunnjtfg - INFO [2STAC2] Process finished',
      ''
    ].join('\n')
    expect(logExcerpt(log)).toEqual({ pod: 'step-2stac-pod-wunnjtfg', lines: ['INFO [2STAC2] Process started', 'INFO [2STAC2] Process finished'] })
    expect(logExcerpt('a\nb\nc', 2)).toEqual({ pod: undefined, lines: ['b', 'c'] })
    expect(logExcerpt(undefined)).toEqual({ lines: [] })
  })
})

describe('toProvJson', () => {
  it('writes a W3C PROV-JSON document', () => {
    const prov = buildJobProvenance({ job, report, outputs, results, process, cwl })!
    const doc = toProvJson(prov, 'http://localhost:8080/ogc-api/')
    expect(doc.prefix).toMatchObject({ ogc: 'http://localhost:8080/ogc-api/', run: `${folder}/` })
    expect(doc.activity['ogc:jobs/e51b3096-f4c3-11f1-a452-322a8287af50']).toMatchObject({
      'prov:startTime': job.started,
      'prov:endTime': job.finished
    })
    expect(doc.activity['run:steps/step_2stac']).toMatchObject({ 'prov:startTime': '2026-12-10T18:03:09+00:00', 'zoo:exitCode': 0 })
    expect(doc.entity['ogc:processes/helloworld_pipeline']).toMatchObject({ 'prov:type': { $: 'prov:Plan' }, 'schema:softwareVersion': '0.4.0' })
    const generated = Object.values<any>(doc.wasGeneratedBy)
    expect(generated).toContainEqual({ 'prov:entity': 'run:results/file%3A0', 'prov:activity': 'run:steps/stage_out_0', 'prov:time': '2026-12-10T18:03:13+00:00' })
    const informed = Object.values<any>(doc.wasInformedBy)
    expect(informed).toContainEqual({ 'prov:informed': 'run:steps/step_2stac', 'prov:informant': 'run:steps/step_helloworld' })
    expect(Object.values<any>(doc.wasAttributedTo)).toHaveLength(1)
    expect(Object.values<any>(doc.agent).map((agent) => agent['prov:label'])).toEqual(['anonymous', 'Ada Author', 'Calrissian'])
  })
})
