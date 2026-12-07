import { useState } from 'react'
import { ArrowDownToLine, CheckCircle2, CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { useI18n } from '../i18n.ts'
import { improvementAction, prepareImprovements, type Finding } from '../lib/dockerfileImprovements'
import { ResultTabs } from './ResultTabs'

type Category = 'all' | 'good' | 'warn' | 'bad'

export function DockerfileResults({ findings, content }: { findings: Finding[]; content: string }) {
  const t = useI18n()
  const [category, setCategory] = useState<Category>('all')
  const [choices, setChoices] = useState<Record<number, string>>({})
  const [draft, setDraft] = useState<string | null>(null)
  const [generatedDraft, setGeneratedDraft] = useState<string | null>(null)
  const [applied, setApplied] = useState(0)
  const [pending, setPending] = useState(0)
  const [stale, setStale] = useState(false)
  const categories: { id: Category; label: string; count: number }[] = [
    { id: 'all', label: t('Todos'), count: findings.filter(f => f.status !== 'info').length },
    { id: 'good', label: t('Correcto'), count: findings.filter(f => f.status === 'good').length },
    { id: 'warn', label: t('Mejoras'), count: findings.filter(f => f.status === 'warn').length },
    { id: 'bad', label: t('Problemas'), count: findings.filter(f => f.status === 'bad').length },
  ]
  const selectedCount = Object.keys(choices).length

  function setChoice(index: number, value: string | null) {
    setChoices(previous => {
      const next = { ...previous }
      if (value === null) delete next[index]
      else next[index] = value
      return next
    })
    if (draft !== null) setStale(true)
  }

  function makeDraft() {
    if (draft !== null && draft !== generatedDraft && !window.confirm(t('La vista previa tiene cambios manuales. ¿Descartarlos y generar otra propuesta?'))) return
    const result = prepareImprovements(content, findings, Object.entries(choices).map(([index, value]) => ({ index: Number(index), value })))
    setDraft(result.text)
    setGeneratedDraft(result.text)
    setApplied(result.applied)
    setPending(result.pending.length)
    setStale(false)
  }

  function download() {
    if (draft === null) return
    const url = URL.createObjectURL(new Blob([draft], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'Dockerfile'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="panel results">
    <div className="panel-title"><span className="section-icon"><Info size={17}/></span><div><h2>{t('Resultados del análisis')}</h2><p>{t('Revisión estática orientativa, no una auditoría completa.')}</p></div></div>
    <ResultTabs label={t('Categorías de resultados')} tabs={categories} value={category} onChange={setCategory}>
      {findings.every(f => f.status === 'info' || (category !== 'all' && f.status !== category)) && <p className="result-note">{t('No hay resultados en esta categoría.')}</p>}
      {findings.map((finding, index) => {
        if (finding.status === 'info' || (category !== 'all' && finding.status !== category)) return null
        const selected = Object.hasOwn(choices, index)
        const action = improvementAction(finding, content)
        return <div className="finding" key={index}>
          <span className={`finding-icon ${finding.status}`}>{finding.status === 'good' ? <CheckCircle2 size={18}/> : finding.status === 'warn' ? <TriangleAlert size={18}/> : <CircleAlert size={18}/>}</span>
          <div className="finding-content"><strong>{t(finding.title)}</strong><p>{t(finding.detail)}</p>
            <label className="check-field"><input type="checkbox" checked={selected} onChange={e => setChoice(index, e.target.checked ? '' : null)}/><span>{t('Marcar para revisión')}</span></label>
            {selected && action === 'user' && <label className="field"><span>{t('Usuario o UID sin privilegios')}</span><input value={choices[index]} onChange={e => setChoice(index, e.target.value)} placeholder="10001:10001"/><small>{t('Debe existir o ser compatible con la imagen y tener acceso a los archivos necesarios. No se crean usuarios ni se cambian permisos automáticamente.')}</small></label>}
            {selected && action === 'digest' && <label className="field"><span>{t('Digest SHA-256 verificado')}</span><input value={choices[index]} onChange={e => setChoice(index, e.target.value)} placeholder="sha256:..."/><small>{t('Introduce el digest de la imagen y arquitectura correctas, obtenido de una fuente confiable.')}</small></label>}
            {selected && action === 'copy' && <label className="check-field"><input type="checkbox" checked={choices[index] === 'confirmed'} onChange={e => setChoice(index, e.target.checked ? 'confirmed' : '')}/><span>{t('Cambiar ADD por COPY tras verificar que el origen local no es un archivo comprimido que deba extraerse.')}</span></label>}
            {selected && action === 'manual' && <p className="settings-note">{t('Esta revisión requiere cambios manuales o información adicional. Edita la vista previa y valida el resultado.')}</p>}
          </div>
          {finding.line && <span className="finding-line">{t('LÍNEA')} {finding.line}</span>}
        </div>
      })}
    </ResultTabs>
    {findings.filter(f => f.status === 'info').map((finding, index) => <p className="result-note" key={index}><strong>{t(finding.title)}:</strong> {t(finding.detail)}</p>)}
    <div className="improvement-preview">
      <p className="settings-note">{t('Selecciona los hallazgos que quieras revisar. Los cambios sin datos suficientes quedan pendientes y puedes editar la propuesta completa.')}</p>
      <button type="button" className="btn secondary" disabled={!selectedCount} onClick={makeDraft}>{draft === null ? t('Crear vista previa') : t('Actualizar vista previa')} · {selectedCount}</button>
      {draft !== null && <div>
        <p className="settings-note" role="status">{t('Cambios guiados aplicados:')} {applied}. {t('Revisiones pendientes o manuales:')} {pending}. {t('Revisa y prueba el Dockerfile antes de usarlo.')}</p>
        {stale && <p className="settings-note" role="status">{t('La selección cambió; actualiza la vista previa para aplicar los nuevos valores.')}</p>}
        <label className="field"><span>{t('Dockerfile propuesto (editable)')}</span><textarea spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)}/></label>
        <button type="button" className="btn primary" onClick={download}><ArrowDownToLine size={15}/> {t('Descargar Dockerfile propuesto')}</button>
      </div>}
    </div>
  </section>
}
