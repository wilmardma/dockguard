import { useI18n } from '../i18n.ts'
import { useRef, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { inspectProjectFolder, selectDependencies, selectedProjectFiles, type ProjectFolder } from '../lib/projectDiscovery'

interface Selection {
  sourcePath: string
  assembly: string
  files: { files: string[]; restoreFiles: string[] }
}

export function DotnetProjects({ onChange }: { onChange: (selection: Selection | null) => void }) {
  const t = useI18n()
  const [folder, setFolder] = useState<ProjectFolder | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [entry, setEntry] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)

  function apply(nextFolder: ProjectFolder, nextSelected: string[], nextEntry: string) {
    const project = nextFolder.projects.find(item => item.path === nextEntry)
    if (!project) { setError('Selecciona un proyecto principal.'); return }
    setFolder(nextFolder); setSelected(nextSelected); setEntry(nextEntry); setError('')
    onChange({ sourcePath: project.path, assembly: project.assembly, files: selectedProjectFiles(nextFolder, nextSelected) })
  }

  async function load(files: FileList | null) {
    if (!files?.length) return
    const current = ++request.current
    setBusy(true); setError('')
    try {
      const nextFolder = await inspectProjectFolder(Array.from(files))
      if (request.current !== current) return
      const initial = nextFolder.projects.filter(project => !project.isTest)
      const first = initial.find(project => project.isApp) ?? initial[0]
      if (!first) {
        setFolder(nextFolder); setSelected([]); setEntry(''); onChange(null)
        setError('Solo se encontraron posibles proyectos de pruebas. Puedes seleccionarlos manualmente.')
        return
      }
      const next = selectDependencies(nextFolder.projects, initial.map(project => project.path))
      apply(nextFolder, next.selected, first.path)
    } catch (e) {
      if (request.current === current) setError(e instanceof Error ? e.message : 'No se pudo examinar la carpeta.')
    } finally { if (request.current === current) setBusy(false) }
  }

  function toggle(path: string, checked: boolean) {
    if (!folder) return
    if (!checked && path === entry) { setError('El proyecto principal debe permanecer seleccionado.'); return }
    const requested = checked ? [...selected, path] : selected.filter(item => item !== path)
    const next = selectDependencies(folder.projects, requested)
    if (!checked && next.selected.includes(path)) { setError('Otro proyecto seleccionado depende de este proyecto.'); return }
    apply(folder, next.selected, entry || path)
  }

  const missing = folder ? selectDependencies(folder.projects, selected).missing : []
  const selectedTests = folder?.projects.filter(project => project.isTest && selected.includes(project.path)) ?? []
  return <section className="project-picker">
    <div className="project-picker-heading"><div><strong>{t("Proyectos de la solución")}</strong><small>{t("La carpeta se examina localmente; no se suben archivos.")}</small></div></div>
    <label className="btn secondary project-folder"><FolderOpen size={15}/>{busy ? t("Examinando...") : t("Seleccionar carpeta")}<input type="file" ref={element => element?.setAttribute('webkitdirectory', '')} multiple disabled={busy} onChange={e => { void load(e.target.files); e.target.value = '' }}/></label>
    {!folder && <p>{t("Selecciona la carpeta que será el contexto de construcción. Los proyectos de pruebas se excluyen por defecto.")}</p>}
    {folder && <>
      <label className="field project-entry"><span>{t("Proyecto principal")}</span><select value={entry} onChange={e => apply(folder, selected, e.target.value)}>{!entry && <option value="">{t("Selecciona un proyecto")}</option>}{folder.projects.filter(project => selected.includes(project.path)).map(project => <option key={project.path} value={project.path}>{project.path}</option>)}</select></label>
      <div className="project-list">{folder.projects.map(project => <label className="project-item" key={project.path}><input type="checkbox" checked={selected.includes(project.path)} onChange={e => toggle(project.path, e.target.checked)}/><span><strong>{project.path}</strong>{project.isTest && <small>{t("Posible proyecto de pruebas")}</small>}</span></label>)}</div>
      <p>{t("Las referencias detectadas se seleccionan automáticamente. Revisa las referencias condicionales y los recursos externos.")}</p>
      {selectedTests.length > 0 && <p className="project-warning" role="status">{t("Hay proyectos de pruebas seleccionados; podrían haber sido incluidos como dependencias.")}</p>}
      {missing.length > 0 && <p className="project-warning" role="status">{t("Referencias no resueltas:")} {missing.map(item => t(item)).join(', ')}. {t("Comprueba las condiciones y rutas antes de construir.")}</p>}
      {folder.omittedSecrets.length > 0 && <p className="project-warning" role="status">{t("Se omitieron")} {folder.omittedSecrets.length} {t("archivos con nombres asociados a secretos o claves.")}</p>}
      <button type="button" className="project-clear" onClick={() => { request.current++; setBusy(false); setFolder(null); setSelected([]); setEntry(''); setError(''); onChange(null) }}>{t("Quitar selección")}</button>
    </>}
    {error && <p className="project-error" role="alert">{t(error)}</p>}
  </section>
}
