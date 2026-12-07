import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
after(() => vite.close())
const { DockerfileResults } = await vite.ssrLoadModule('/src/components/DockerfileResults.tsx')
const { ImageResults } = await vite.ssrLoadModule('/src/components/ImageResults.tsx')
const { api } = await vite.ssrLoadModule('/src/services/api.ts')

test('API client sends image scan parameters and surfaces server errors', async () => {
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async (path, options) => {
      assert.equal(path, '/api/scan')
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body), { image: 'example:v1', scanner: 'trivy', source: 'local' })
      return Response.json({ error: 'Escáner no disponible' }, { status: 503 })
    }
    await assert.rejects(api.scanImage('example:v1', 'trivy', 'local'), /Escáner no disponible/)
    globalThis.fetch = async () => new Response('unavailable', { status: 502 })
    await assert.rejects(api.environment(), /API local no está disponible/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Dockerfile results initially show every category', () => {
  const findings = [
    { status: 'good', title: 'Usuario de ejecución definido', detail: '', line: 2 },
    { status: 'warn', title: 'Una sola etapa', detail: '', line: null },
    { status: 'bad', title: 'Posible secreto en el Dockerfile', detail: '', line: 3 },
  ]
  const html = renderToStaticMarkup(createElement(DockerfileResults, { findings, content: 'FROM alpine\nUSER app\n' }))
  assert.match(html, /aria-selected="true"[^>]*>Todos <span>3<\/span>/)
  for (const finding of findings) assert.ok(html.includes(finding.title))
})

test('image results show all available findings and distinguish truncated totals', () => {
  const scan = {
    image: 'alpine:3.24', scanner: 'trivy',
    counts: { CRITICAL: 1, HIGH: 0, MEDIUM: 0, LOW: 300, UNKNOWN: 0 },
    total: 301, truncated: true,
    vulnerabilities: [{ id: 'CVE-2026-1234', package: 'example', installed: '1', fixed: '2', severity: 'CRITICAL', title: 'Example', target: 'alpine', sourceType: 'alpine' }],
  }
  const html = renderToStaticMarkup(createElement(ImageResults, { scan }))
  assert.match(html, /aria-selected="true"[^>]*>Todos <span>301<\/span>/)
  assert.match(html, /BAJA <span>300<\/span>/)
  assert.ok(html.includes('CVE-2026-1234'))
  assert.ok(html.includes('los filtros solo aplican a ellos'))
  assert.ok(html.includes('Solo puedes seleccionar los hallazgos mostrados.'))
  assert.match(html, /aria-label="Seleccionar para solucionar CVE-2026-1234 example 1 alpine"/)
  assert.match(html, /Acciones para vulnerabilidades seleccionadas · 0/)
  assert.ok(html.includes('No se modifica la imagen ni el Dockerfile automáticamente'))
})
