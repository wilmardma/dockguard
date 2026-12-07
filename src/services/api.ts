import type { Finding } from '../lib/dockerfileImprovements'
import type { OperatingSystem, Platform, JavaDistribution } from '../lib/generator'
import type { Scanner, ScanResult } from '../lib/imageScan'

export type LocalImages = { images: { reference: string; id: string; size: string }[]; total: number; truncated: boolean }
export type Environment = { container: boolean; access: 'bridge' | 'direct' | 'unconfigured' }

async function post<T>(path: string, data: object): Promise<T> {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(response.status === 502 || response.status === 503
      ? 'La API local no está disponible. Iníciala con python3 backend/server.py.'
      : `La API devolvió una respuesta inesperada (HTTP ${response.status}).`)
  }
  let result: { error?: string } & T
  try { result = await response.json() }
  catch (error) {
    if (error instanceof SyntaxError) throw new Error('La API devolvió una respuesta JSON inválida.')
    throw error
  }
  if (!response.ok) throw new Error(result.error || `Error HTTP ${response.status}`)
  return result
}

export const api = {
  analyzeDockerfile: (content: string) => post<{ findings: Finding[] }>('/api/analyze', { content }),
  scanImage: (image: string, scanner: Scanner, source: 'local' | 'auto') => post<ScanResult>('/api/scan', { image, scanner, source }),
  localImages: () => post<LocalImages>('/api/local-images', {}),
  environment: () => post<Environment>('/api/environment', {}),
  osVersions: (platform: Platform, distribution: JavaDistribution, runtimeVersion: string, os: OperatingSystem) =>
    post<{ versions: string[] }>('/api/os-versions', { platform, distribution, runtimeVersion, os }),
}
