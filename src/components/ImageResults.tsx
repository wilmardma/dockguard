import { useState } from 'react'
import { ArrowDownToLine, Box } from 'lucide-react'
import { useI18n } from '../i18n.ts'
import { prepareBaseRemediation, type BaseContext, type SourceType } from '../lib/imageRemediation'
import type { Scan, Severity } from '../lib/imageScan'
import { ResultTabs } from './ResultTabs'

function Remediation({ sourceType, hasFixed, hasUnfixed, showExample = false }: { sourceType: SourceType; hasFixed: boolean; hasUnfixed: boolean; showExample?: boolean }) {
  const t = useI18n()
  return <>
    <p><strong>{t('Cómo corregir:')}</strong> {sourceType === 'alpine' ? t('Actualiza la imagen base y los paquetes Alpine. Si el Dockerfile ya usa apk upgrade --no-cache, comprueba que la versión corregida esté disponible en sus repositorios y reconstruye sin reutilizar la caché.') : sourceType === 'os' ? t('Actualiza la imagen base y el paquete del sistema usando repositorios compatibles con esa distribución.') : sourceType === 'application' ? t('Actualiza la dependencia de la aplicación, incluida la dependencia transitiva si corresponde, a una versión corregida y vuelve a compilar.') : t('Identifica si el paquete pertenece al sistema o a la aplicación; actualiza la base, el paquete o la dependencia correspondiente.')} {hasFixed && t('Comprueba la versión corregida indicada y vuelve a analizar.')} {hasUnfixed && t('Para los hallazgos sin versión corregida, consulta el aviso del proveedor y considera mitigaciones.')}</p>
    {showExample && sourceType === 'alpine' && <><p>{t('Ejemplo para actualizar paquetes Alpine en la etapa final, si los repositorios ofrecen la corrección:')}</p><pre className="remediation-code"><code>RUN apk upgrade --no-cache</code></pre><p>{t('Este comando no actualiza dependencias de la aplicación ni garantiza que exista una corrección disponible.')}</p></>}
  </>
}

export function ImageResults({ scan, base = null }: { scan: Scan; base?: BaseContext | null }) {
  const t = useI18n()
  const [category, setCategory] = useState<Severity | 'all'>('all')
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [draft, setDraft] = useState<string | null>(null)
  const [generatedDraft, setGeneratedDraft] = useState<string | null>(null)
  const [draftStatus, setDraftStatus] = useState<'added' | 'already' | 'manual'>('manual')
  const [draftError, setDraftError] = useState('')
  const [stale, setStale] = useState(false)
  const severities: Severity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']
  const tabs: { id: Severity | 'all'; label: string; count: number }[] = [
    { id: 'all', label: t('Todos'), count: scan.total },
    ...severities.map(severity => ({ id: severity, label: t(severity), count: scan.counts[severity] })),
  ]
  const indexed = scan.vulnerabilities.map((vulnerability, index) => ({ vulnerability, index }))
  const visible = category === 'all' ? indexed : indexed.filter(({ vulnerability }) => vulnerability.severity === category)
  const chosen = indexed.filter(({ index }) => selected.has(index))
  const sourceTypes: SourceType[] = ['alpine', 'os', 'application', 'unknown']
  const groups = sourceTypes.map(sourceType => ({ sourceType, findings: chosen.filter(({ vulnerability }) => vulnerability.sourceType === sourceType) })).filter(group => group.findings.length)

  function toggle(index: number, checked: boolean) {
    setSelected(previous => {
      const next = new Set(previous)
      if (checked) next.add(index)
      else next.delete(index)
      return next
    })
    if (draft !== null) setStale(true)
  }

  function makeDraft() {
    if (!base) return
    if (draft !== null && draft !== generatedDraft && !window.confirm(t('La vista previa tiene cambios manuales. ¿Descartarlos y generar otra propuesta?'))) return
    try {
      const result = prepareBaseRemediation(base, groups.map(group => group.sourceType))
      setDraft(result.text)
      setGeneratedDraft(result.text)
      setDraftStatus(result.status)
      setDraftError('')
      setStale(false)
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : 'No se pudo generar la propuesta.')
    }
  }

  function download() {
    if (draft === null) return
    const url = URL.createObjectURL(new Blob([draft], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'Dockerfile'
    document.body.appendChild(link); link.click(); link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="panel results">
    <div className="panel-title"><span className="section-icon"><Box size={17}/></span><div><h2>{t('Vulnerabilidades de la imagen')}</h2><p>{scan.image} · {scan.total} {t('hallazgos reportados por')} {scan.scanner === 'scout' ? 'Docker Scout' : 'Trivy'}</p></div></div>
    {chosen.length > 0 && <p className="result-note"><a href="#selected-remediations-title">{t('Ver acciones seleccionadas')} · {chosen.length}</a></p>}
    <ResultTabs label={t('Severidad de los hallazgos')} tabs={tabs} value={category} onChange={setCategory}>
      {scan.truncated && <p className="result-note">{t('Se muestran como máximo los 300 hallazgos más graves; los filtros solo aplican a ellos. Los contadores incluyen todos los hallazgos.')} {t('Solo puedes seleccionar los hallazgos mostrados.')}</p>}
      {scan.total === 0 ? <p className="result-note">{t('El analizador no reportó vulnerabilidades conocidas. Esto no garantiza que la imagen sea segura.')}</p> : <>
        <p className="result-note">{t('La imagen base y la imagen final pueden tener resultados diferentes. Reconstruye y analiza la imagen final para verificar las correcciones.')}</p>
        {!visible.length && <p className="result-note">{t('No hay hallazgos de esta categoría entre los resultados mostrados.')}</p>}
        <div className="findings">{visible.map(({ vulnerability: v, index }) => <div className="finding" key={index}>
          <span className={`severity ${v.severity.toLowerCase()}`}>{t(v.severity)}</span>
          <div className="finding-content"><strong>{v.id} · {v.package}</strong><p>{v.title || t('Sin descripción')} · {t('instalada:')} {v.installed || t('desconocida')} · {t('corrección:')} {v.fixed || t('no disponible')}</p><small>{v.target}</small>
            <Remediation sourceType={v.sourceType} hasFixed={!!v.fixed} hasUnfixed={!v.fixed}/>
            {/^CVE-\d{4}-\d{4,}$/.test(v.id) && <a href={`https://nvd.nist.gov/vuln/detail/${v.id}`} target="_blank" rel="noopener noreferrer">{t('Consultar CVE')}</a>}
            <label className="check-field"><input type="checkbox" checked={selected.has(index)} onChange={e => toggle(index, e.target.checked)} aria-label={`${t('Seleccionar para solucionar')} ${v.id} ${v.package} ${v.installed} ${v.target}`}/><span>{t('Seleccionar para solucionar')}</span></label>
          </div>
        </div>)}</div>
      </>}
    </ResultTabs>
    {scan.total > 0 && <section className="improvement-preview remediation-selection" aria-labelledby="selected-remediations-title">
      <div className="remediation-heading"><h3 id="selected-remediations-title">{t('Acciones para vulnerabilidades seleccionadas')} · {chosen.length}</h3>{chosen.length > 0 && <button type="button" className="btn secondary" onClick={() => { setSelected(new Set()); if (draft !== null) setStale(true) }}>{t('Limpiar selección')}</button>}</div>
      <p className="settings-note">{t('Selecciona hallazgos para reunir sus recomendaciones. No se modifica la imagen ni el Dockerfile automáticamente; verifica cada cambio y vuelve a analizar la imagen final.')}</p>
      {groups.map(({ sourceType, findings }) => <div className="remediation-item" key={sourceType}>
        <strong>{t(sourceType === 'alpine' ? 'Paquetes Alpine' : sourceType === 'os' ? 'Paquetes del sistema' : sourceType === 'application' ? 'Dependencias de la aplicación' : 'Origen por identificar')} · {findings.length}</strong>
        <ul className="remediation-findings">{findings.map(({ vulnerability: v, index }) => <li key={index}>
          <strong>{v.id} · {v.package}</strong> · {t('instalada:')} {v.installed || t('desconocida')} · {t('corrección:')} {v.fixed || t('no disponible')}{v.target && <> · {v.target}</>}
        </li>)}</ul>
        <Remediation sourceType={sourceType} hasFixed={findings.some(({ vulnerability }) => !!vulnerability.fixed)} hasUnfixed={findings.some(({ vulnerability }) => !vulnerability.fixed)} showExample/>
      </div>)}
      {base && <div className="remediation-draft">
        <p className="settings-note">{t('Esta propuesta parte del Dockerfile que generaste al iniciar el análisis de la imagen base. La base analizada puede diferir de la imagen final y de las capas añadidas.')}</p>
        <button type="button" className="btn secondary" disabled={!chosen.length} onClick={makeDraft}>{draft === null ? t('Crear vista previa') : t('Actualizar vista previa')} · {chosen.length}</button>
        {draftError && <p className="error-banner" role="alert">{t(draftError)}</p>}
        {draft !== null && <>
          <p className="settings-note" role="status">{t(draftStatus === 'added' ? 'Se añadió la actualización de paquetes del sistema a la etapa final.' : draftStatus === 'already' ? 'El Dockerfile ya incluye la actualización de paquetes del sistema; no se duplicó.' : 'No se aplicaron cambios automáticos: las selecciones requieren revisión manual o la imagen no tiene gestor de paquetes.')}</p>
          <p className="settings-note">{t('La actualización no garantiza una corrección y no modifica las dependencias de la aplicación. Comprueba las versiones disponibles, revisa los hallazgos pendientes y analiza la imagen final después de reconstruir.')}</p>
          {stale && <p className="settings-note" role="status">{t('La selección cambió; actualiza la vista previa para aplicar los nuevos valores.')}</p>}
          <label className="field"><span>{t('Dockerfile propuesto (editable)')}</span><textarea spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)}/></label>
          <button type="button" className="btn primary" onClick={download}><ArrowDownToLine size={15}/> {t('Descargar Dockerfile propuesto')}</button>
        </>}
      </div>}
    </section>}
  </section>
}
