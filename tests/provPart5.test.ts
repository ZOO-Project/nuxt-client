import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { inputKey, layoutProvenance, stepKey } from '../composables/utils/provenance'
import {
  activityName,
  childRuns,
  declaresProvenance,
  isProvJson,
  isSecretName,
  jobActivity,
  maskSecrets,
  nestedDocuments,
  part5Level,
  provStore,
  provTime,
  rootRun,
  runTrail,
  secretValues
} from '../composables/utils/provPart5'

/*
 * tests/data/part5: the PROV-JSON documents of a CWLProv research object written by
 * `cwltool --provenance` for a copy of the Water Bodies workflow (the case of the OGC OSPD 2026
 * report, Annex E.2.3): a wrapping workflow (the Application `app` and `stage_out_0`), the
 * Application (the scattered sub-workflow `node_water_bodies`, then `node_stac`), and the
 * sub-workflow (`node_crop` scattered over the bands, `node_normalized_difference`, `node_otsu`),
 * in two documents for the two iterations. The main document was completed like ZOO-Project-DRU
 * does (Listing E.2): job activity, process entity, server agents. The S3 credentials of the
 * stage-out are fake ones.
 */
const dir = path.join(__dirname, 'data', 'part5')
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
const main = read('primary.cwlprov.json')
const nested = fs
  .readdirSync(dir)
  .filter((name) => name.startsWith('workflow_'))
  .sort()
  .map(read)

const JOB_ID = '7b0e1f3a-d6a1-11f1-9c2e-42a3136c8e64'
const job = { jobID: JOB_ID, processID: 'water-bodies', status: 'successful' }
const APP = 'id:bfcda496-ff0b-49dd-9939-cdaae7a4c6c3'
const DETECT = 'id:415753aa-4637-418d-8ed1-ea84172057d7'

const store = () => provStore([main, ...nested])
const edgesOf = (prov: { edges: Array<{ from: string; to: string }> }) => prov.edges.map((edge) => `${edge.from} > ${edge.to}`)

describe('Part 5 documents', () => {
  it('finds the conformance class of Part 5, spelled with http or https', () => {
    expect(declaresProvenance(['http://www.opengis.net/spec/ogcapi-processes-5/1.0/conf/provenance'])).toBe(true)
    expect(declaresProvenance(['https://www.opengis.net/spec/ogcapi-processes-5/1.0/conf/job-prov'])).toBe(true)
    expect(declaresProvenance(['http://www.opengis.net/spec/ogcapi-processes-1/1.0/conf/core'])).toBe(false)
    expect(declaresProvenance(undefined)).toBe(false)
  })

  it('recognises PROV-JSON', () => {
    expect(isProvJson(main)).toBe(true)
    expect(isProvJson({ type: 'process', detail: 'no provenance' })).toBe(false)
    expect(isProvJson('text')).toBe(false)
  })

  it('names the nested documents after their file in the research object', () => {
    expect(nestedDocuments(provStore([main]))).toEqual([{ name: 'workflow_20app.bfcda496-ff0b-49dd-9939-cdaae7a4c6c3.cwlprov' }])
    // The two documents of the scattered sub-workflow, each listed in six serialisations.
    expect(nestedDocuments(store(), DETECT).map((doc) => doc.name)).toEqual([
      'workflow_20node_water_bodies.415753aa-4637-418d-8ed1-ea84172057d7.cwlprov',
      'workflow_20node_water_bodies_2.415753aa-4637-418d-8ed1-ea84172057d7.cwlprov'
    ])
    const linked = provStore([
      {
        activity: {
          'id:a': {
            'prov:has_provenance': [
              'https://zoo.example.org/ogc-api/jobs/x/prov/sub.cwlprov.ttl',
              'https://zoo.example.org/ogc-api/jobs/x/prov/sub.cwlprov.json'
            ]
          }
        }
      }
    ])
    expect(nestedDocuments(linked)).toEqual([{ name: 'sub.cwlprov', href: 'https://zoo.example.org/ogc-api/jobs/x/prov/sub.cwlprov.json' }])
  })

  it('reads the times of the engine as UTC', () => {
    expect(provTime('2026-12-11T13:44:25.132712')).toBe('2026-12-11T13:44:25.132712Z')
    expect(provTime('2026-12-11T13:44:03.44+00:00')).toBe('2026-12-11T13:44:03.44+00:00')
    expect(provTime('not a time')).toBeUndefined()
  })

  it('finds the run of the main workflow, the job activity and the levels', () => {
    const merged = store()
    const root = rootRun(merged) as string
    expect(activityName(merged, root)).toBe('main')
    expect(jobActivity(merged, JOB_ID)).toBe(`id:${JOB_ID}`)
    expect(childRuns(merged, root).map((id) => activityName(merged, id))).toEqual(['app', 'stage_out_0'])
    expect(runTrail(merged, root, DETECT)).toEqual([root, APP, DETECT])
  })
})

describe('part5Level', () => {
  it('gives the top level: inputs with their values, the steps and the output', () => {
    const merged = store()
    const prov = part5Level(merged, rootRun(merged) as string, { job }, { root: true })
    expect(prov.source).toBe('part5')
    expect(prov.wiring).toBe('observed')
    expect(prov.started).toBe('2026-12-11T13:44:03.440000+00:00')
    expect(prov.namespace).toBe(`water-bodies-${JOB_ID}`)
    expect(prov.steps.map((step) => [step.id, step.platform, !!step.subworkflow])).toEqual([
      ['app', false, true],
      ['stage_out_0', true, false]
    ])
    expect(prov.steps[1].image).toBe('busybox:1.36')

    const input = (id: string) => prov.inputs.find((item) => item.id === id)
    expect(input('aoi')?.value).toBe('-121.399,39.834,-120.74,40.472')
    expect(input('bands')?.values).toEqual(['green', 'nir'])
    expect(input('stac_items')?.values).toHaveLength(2)
    expect(input('aoi')?.platform).toBe(false)
    expect(input('STAGEOUT_AWS_REGION')).toMatchObject({ platform: true, secret: false, value: 'us-east-1' })

    expect(prov.results).toEqual([
      {
        key: 'result:output:stac',
        kind: 'output',
        outputId: 'stac',
        label: 'catalog.json',
        href: 's3://results/processing-results/water-bodies/catalog.json'
      }
    ])
    expect(edgesOf(prov)).toEqual(
      expect.arrayContaining([
        'input:aoi > step:app',
        'input:bands > step:app',
        'input:stac_items > step:app',
        'input:STAGEOUT_AWS_SECRET_ACCESS_KEY > step:stage_out_0',
        'step:app > step:stage_out_0',
        'step:stage_out_0 > result:output:stac'
      ])
    )
    expect(edgesOf(prov)).not.toContain('input:aoi > step:stage_out_0')
  })

  it('never keeps the value of a secret', () => {
    const merged = store()
    const prov = part5Level(merged, rootRun(merged) as string, { job }, { root: true })
    for (const id of ['STAGEOUT_AWS_ACCESS_KEY_ID', 'STAGEOUT_AWS_SECRET_ACCESS_KEY']) {
      const input = prov.inputs.find((item) => item.id === id)
      expect(input).toMatchObject({ secret: true, platform: true })
      expect(input?.value).toBeUndefined()
      expect(input?.values).toBeUndefined()
    }
    expect(JSON.stringify(prov)).not.toContain('test-secret-value')
    expect(JSON.stringify(prov)).not.toContain('test-access-key')
  })

  it('gives the Application: the scattered sub-workflow, then the STAC step and its files', () => {
    const merged = store()
    const prov = part5Level(merged, APP, { job })
    const detect = prov.steps.find((step) => step.id === 'node_water_bodies')
    expect(detect).toMatchObject({ runs: 2, subworkflow: DETECT })
    expect(prov.steps.map((step) => step.id)).toEqual(['node_water_bodies', 'node_stac'])
    expect(prov.results.map((result) => [result.kind, result.label])).toEqual([
      ['output', 'catalog'],
      ['file', 'mask_2.tif'],
      ['file', 'mask_1.tif'],
      ['file', 'catalog.json']
    ])
    expect(prov.results[1].sha1).toBe('35911dfd26dcda19a6f115c45f1509defa28e991')
    const edges = edgesOf(prov)
    expect(edges).toEqual(
      expect.arrayContaining([
        'input:aoi > step:node_water_bodies',
        'input:stac_items > step:node_stac',
        'step:node_water_bodies > step:node_stac',
        'step:node_stac > result:output:stac_catalog'
      ])
    )
    // The masks of the catalog are copies made by node_stac: not produced by the sub-workflow.
    expect(edges.filter((edge) => edge.startsWith('step:node_water_bodies > result:'))).toEqual([])
  })

  it('groups the scattered copies of a step and deduces the input of each iteration', () => {
    const merged = store()
    const prov = part5Level(merged, DETECT, { job })
    expect(prov.steps.map((step) => [step.id, step.runs])).toEqual([
      ['node_crop', 4],
      ['node_normalized_difference', 2],
      ['node_otsu', 2]
    ])
    // Not recorded as an input of the sub-workflow run (one per iteration), only used by its steps.
    const item = prov.inputs.find((input) => input.id === 'item')
    expect(item).toMatchObject({ inferred: true })
    expect(item?.values).toHaveLength(2)
    expect(prov.inputs.find((input) => input.id === 'bands')?.values).toEqual(['green', 'nir'])
    expect(prov.results[0].label).toBe('otsu.tif ×2')
    expect(edgesOf(prov)).toEqual([
      'input:aoi > step:node_crop',
      'input:bands > step:node_crop',
      'input:epsg > step:node_crop',
      'input:item > step:node_crop',
      'step:node_crop > step:node_normalized_difference',
      'step:node_normalized_difference > step:node_otsu',
      'step:node_otsu > result:output:detected_water_body'
    ])
  })

  it('adds the usage report and the logs of the platform, by step name', () => {
    const merged = store()
    const prov = part5Level(
      merged,
      rootRun(merged) as string,
      {
        job,
        usage: [{ id: 'stage_out_0', status: 'succeeded', exitCode: 0, cpus: 1, ramMegabytes: 512, platform: true }],
        logs: [{ step: 'stage_out_0', href: 'https://zoo.example.org/temp/stage_out_0.log' }]
      },
      { root: true }
    )
    expect(prov.steps[1]).toMatchObject({ cpus: 1, ramMegabytes: 512, exitCode: 0, logHref: 'https://zoo.example.org/temp/stage_out_0.log' })
  })

  it('lists the files of the results document with the top level outputs', () => {
    const merged = store()
    const results = {
      type: 'FeatureCollection',
      features: [{ id: 'S2A-water', assets: { water: { href: 'https://s3.example.org/water.tif', type: 'image/tiff; application=geotiff' } } }]
    }
    const prov = part5Level(merged, rootRun(merged) as string, { job, results }, { root: true })
    expect(prov.results.map((result) => result.label)).toEqual(['catalog.json', 'water.tif'])
    expect(edgesOf(prov)).toContain('step:stage_out_0 > result:file:0')
  })

  it('takes its agents from the documents and the process description', () => {
    const merged = store()
    const process = { id: 'water-bodies', version: '1.0.0', metadata: [] }
    const prov = part5Level(merged, rootRun(merged) as string, { job, process }, { root: true })
    expect(prov.agents).toEqual([
      { kind: 'user', name: 'Alice Example', detail: 'alice' },
      { kind: 'process', name: 'water-bodies', detail: '1.0.0' },
      { kind: 'platform', name: 'ZOO-Project-DRU 2.1.0' },
      { kind: 'platform', name: 'ZOO-FPM 2.1.0' },
      { kind: 'platform', name: 'zoo-calrissian-runner 0.4.0' },
      { kind: 'engine', name: 'cwltool 3.3.20261106131234' }
    ])
  })

  it('lays out each level in columns', () => {
    const merged = store()
    const layout = layoutProvenance(part5Level(merged, DETECT, { job }))
    const column = (key: string) => layout.nodes.find((node) => node.key === key)?.column
    expect(column(inputKey('item'))).toBe(0)
    expect(column(stepKey('node_crop'))).toBe(1)
    expect(column(stepKey('node_otsu'))).toBe(3)
    expect(column('result:output:detected_water_body')).toBe(4)
  })
})

describe('secrets', () => {
  it('recognises the names of secrets', () => {
    expect(isSecretName('STAGEOUT_AWS_SECRET_ACCESS_KEY')).toBe(true)
    expect(isSecretName('STAGEOUT_AWS_ACCESS_KEY_ID')).toBe(true)
    expect(isSecretName('api_token')).toBe(true)
    expect(isSecretName('STAGEOUT_AWS_REGION')).toBe(false)
    expect(isSecretName('aoi')).toBe(false)
  })

  it('masks their values in the documents a user downloads, whatever the format', () => {
    const secrets = secretValues(store())
    expect(secrets).toEqual(['test-secret-value', 'test-access-key'])
    const json = maskSecrets(JSON.stringify(main), secrets)
    expect(json).not.toContain('test-secret-value')
    expect(json).toContain('[redacted]')
    expect(JSON.parse(json)).toBeTruthy()
    expect(maskSecrets('<prov:value>a&b</prov:value>', ['a&b'])).toBe('<prov:value>[redacted]</prov:value>')
    expect(maskSecrets('entity(data:x, [prov:value="test-access-key"])', secrets)).toBe('entity(data:x, [prov:value="[redacted]"])')
  })
})
