export type Finding = { status: 'good' | 'warn' | 'bad' | 'info'; title: string; detail: string; line: number | null }
export type Improvement = { index: number; value: string }
type Action = 'user' | 'digest' | 'copy' | 'manual'

export function improvementAction(finding: Finding, content: string): Action {
  const line = finding.line ? content.split(/\r?\n/)[finding.line - 1] ?? '' : ''
  if (finding.title === 'Sin usuario de ejecución' && !content.trimEnd().endsWith('\\')) return 'user'
  if (finding.title === 'La etapa final usa root' && /^\s*USER\s+(?:root|0)(?::\S+)?\s*$/i.test(line)) return 'user'
  if (finding.title === 'Imagen base sin digest' && /^(\s*FROM\s+(?:--platform=\S+\s+)?)([^\s@$]+)(\s+(?:AS\s+[A-Za-z0-9_.-]+\s*)?)?$/i.test(line)) return 'digest'
  if (finding.title === 'Uso de ADD' && /^\s*ADD\s+(?!-)(?!https?:\/\/)[A-Za-z0-9._/-]+\s+[A-Za-z0-9._/-]+\s*$/i.test(line)) return 'copy'
  return 'manual'
}

export function prepareImprovements(content: string, findings: Finding[], choices: Improvement[]) {
  const newline = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split(/\r?\n/)
  const pending: number[] = []
  let applied = 0
  for (const { index, value } of choices) {
    const finding = findings[index]
    if (!finding) continue
    const action = improvementAction(finding, content)
    if (action === 'user') {
      const parts = value.trim().split(':')
      const valid = parts.length <= 2 && parts.every(part => /^(?:[a-z_][a-z0-9_.-]*|[1-9]\d*)$/.test(part) && part !== 'root')
      if (!valid) { pending.push(index); continue }
      if (finding.line) lines[finding.line - 1] = lines[finding.line - 1].replace(/^(\s*USER\s+).+$/i, `$1${parts.join(':')}`)
      else {
        if (lines.at(-1) === '') lines.pop()
        lines.push(`USER ${parts.join(':')}`, '')
      }
      applied++
    } else if (action === 'digest') {
      const digest = value.trim().replace(/^sha256:/i, '')
      if (!/^[a-f0-9]{64}$/i.test(digest) || !finding.line) { pending.push(index); continue }
      lines[finding.line - 1] = lines[finding.line - 1].replace(/^(\s*FROM\s+(?:--platform=\S+\s+)?)([^\s@$]+)/i, `$1$2@sha256:${digest.toLowerCase()}`)
      applied++
    } else if (action === 'copy') {
      if (value !== 'confirmed' || !finding.line) { pending.push(index); continue }
      lines[finding.line - 1] = lines[finding.line - 1].replace(/^(\s*)ADD(\s+)/i, '$1COPY$2')
      applied++
    } else {
      pending.push(index)
    }
  }
  return { text: lines.join(newline), applied, pending }
}
