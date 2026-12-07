import type { SourceType } from './imageRemediation'

export type Scanner = 'scout' | 'trivy'
export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN'
export type Vulnerability = {
  id: string
  package: string
  installed: string
  fixed: string
  severity: Severity
  title: string
  target: string
  sourceType: SourceType
}
export type ScanResult = {
  image: string
  counts: Record<Severity, number>
  total: number
  truncated: boolean
  vulnerabilities: Vulnerability[]
}
export type Scan = ScanResult & { scanner: Scanner }
