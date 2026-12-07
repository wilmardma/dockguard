import { LanguageContext, translate, useI18n, type Language } from './i18n.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowDownToLine, ArrowRight, Box, Braces, Check, ChevronDown, CircleAlert, Clipboard, Code2, FileCode2, FileSearch, FolderOpen, Info, Layers3, LoaderCircle, LockKeyhole, Moon, ScanLine, Server, Shield, ShieldCheck, Sparkles, Sun, Terminal, UploadCloud } from 'lucide-react'
import { defaultDhiOptions, defaultDotnetOptions, defaultJavaOptions, generateDockerfile, recommendedDotnetOptions, recommendedJavaOptions, type DotnetOptions, type GeneratorOptions, type JavaOptions, type OperatingSystem, type Platform } from './lib/generator'
import { JavaSettings } from './components/JavaSettings'
import { DotnetSettings } from './components/DotnetSettings'
import { DotnetProjects } from './components/DotnetProjects'
import { DhiSettings } from './components/DhiSettings'
import { DockerfileResults } from './components/DockerfileResults'
import { ImageResults } from './components/ImageResults'
import type { Finding } from './lib/dockerfileImprovements'
import type { BaseContext } from './lib/imageRemediation'
import type { Scan, Scanner } from './lib/imageScan'
import { api, type LocalImages, type Environment } from './services/api'
import './App.css'

type Tab = 'generate' | 'analyze'
type Mode = 'dockerfile' | 'image' | 'build'

function CopyCommand({ command }: { command: string }) {
  const t = useI18n()
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])
  async function copyCommand() {
    setCopied(false)
    setError(false)
    try { await navigator.clipboard.writeText(command); setCopied(true) }
    catch { setError(true) }
  }
  return <>
    <div className="build-command"><code>{command}</code><button type="button" className="btn secondary" onClick={copyCommand} aria-label={`${t('Copiar comando')} ${command}`}>{copied ? <Check size={14}/> : <Clipboard size={14}/>} <span aria-live="polite">{copied ? t('Copiado') : t('Copiar')}</span></button></div>
    {error && <p role="alert">{t('No se pudo copiar. Selecciona el texto manualmente.')}</p>}
  </>
}

function App() {
  const [language, setLanguage] = useState<Language>('es')
  const t = (message: string) => translate(language, message)
  useEffect(() => {
    document.documentElement.lang = language
    document.title = language === 'es' ? 'DockGuard — Dockerfiles más seguros' : 'DockGuard — Safer Dockerfiles'
  }, [language])
  const [tab, setTab] = useState<Tab>('generate')
  const [platform, setPlatform] = useState<Platform>('java')
  const [java, setJava] = useState({ sourcePath: 'target/app.jar', version: '25' })
  const [javaOptions, setJavaOptions] = useState(() => recommendedJavaOptions(defaultJavaOptions))
  const [javaOs, setJavaOs] = useState<{ os: OperatingSystem; version: string }>({ os: 'alpine', version: '3.24' })
  const [dotnetOs, setDotnetOs] = useState<{ os: OperatingSystem; version: string }>({ os: 'alpine', version: '3.24' })
  const [catalog, setCatalog] = useState<{ key: string; versions: string[] } | null>(null)
  const [catalogError, setCatalogError] = useState<{ key: string; message: string } | null>(null)
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [recommended, setRecommended] = useState(true)
  const previousJavaOptions = useRef<JavaOptions | null>(defaultJavaOptions)
  const [dotnetOptions, setDotnetOptions] = useState(recommendedDotnetOptions)
  const [dotnetRecommended, setDotnetRecommended] = useState(true)
  const previousDotnetOptions = useRef<DotnetOptions | null>(defaultDotnetOptions)
  const [appearance, setAppearance] = useState<{ theme: 'dark' | 'light'; storageError: boolean }>(() => {
    try { return { theme: localStorage.getItem('dockguard.theme') === 'light' ? 'light' : 'dark', storageError: false } }
    catch { return { theme: 'dark', storageError: true } }
  })
  const { theme } = appearance
  const [dotnet, setDotnet] = useState({ sourcePath: 'src/App/App.csproj', assembly: 'App.dll', version: '10.0' })
  const [dotnetFiles, setDotnetFiles] = useState<GeneratorOptions['dotnetFiles']>()
  const [appName, setAppName] = useState('mi-aplicacion')
  const [port, setPort] = useState('8080')
  const [hardened, setHardened] = useState(false)
  const [dhiOptions, setDhiOptions] = useState(defaultDhiOptions)
  const [showVersions, setShowVersions] = useState(true)
  const [mode, setMode] = useState<Mode>('dockerfile')
  const [content, setContent] = useState('')
  const [filename, setFilename] = useState('')
  const [generatedFile, setGeneratedFile] = useState(false)
  const [image, setImage] = useState('')
  const [localImages, setLocalImages] = useState<LocalImages | null>(null)
  const [localImagesBusy, setLocalImagesBusy] = useState(false)
  const [localSelected, setLocalSelected] = useState(false)
  const [environment, setEnvironment] = useState<Environment | null>(null)
  const [environmentError, setEnvironmentError] = useState('')
  const [findings, setFindings] = useState<Finding[] | null>(null)
  const [scan, setScan] = useState<Scan | null>(null)
  const [scanRevision, setScanRevision] = useState(0)
  const [baseContext, setBaseContext] = useState<BaseContext | null>(null)
  const [scanBase, setScanBase] = useState<BaseContext | null>(null)
  const [scanner, setScanner] = useState<Scanner>('scout')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (mode !== 'image') return
    let active = true
    api.environment().then(result => {
      if (active) { setEnvironment(result); setEnvironmentError('') }
    }).catch(e => {
      if (active) setEnvironmentError(e instanceof Error ? e.message : 'No se pudo detectar el entorno.')
    })
    return () => { active = false }
  }, [mode])

  const osSelection = platform === 'java' ? javaOs : dotnetOs
  const runtimeVersion = platform === 'java' ? java.version : dotnet.version
  const catalogKey = [platform, platform === 'java' ? javaOptions.distribution : '', runtimeVersion, osSelection.os].join(':')
  const onlineVersions = catalog?.key === catalogKey ? catalog.versions : null
  const localVersions = osSelection.os === 'ubuntu' ? ['24.04'] : platform === 'java' && javaOptions.distribution === 'openjdk' ? ['3.25'] : ['3.24', '3.23', '3.22']
  const osVersions = onlineVersions ?? localVersions
  const visibleOsVersions = osSelection.os === 'alpine' && !osVersions.includes('3.25') ? ['3.25', ...osVersions] : osVersions

  const generated = useMemo(() => {
    const options: GeneratorOptions = { platform, appName, port, hardened, dhiOptions, showVersions, language, assembly: dotnet.assembly, os: osSelection.os, osVersion: osSelection.version, ...(platform === 'java' ? { ...java, javaOptions } : { sourcePath: dotnet.sourcePath, version: dotnet.version, dotnetOptions, dotnetFiles }) }
    if (!osVersions.includes(osSelection.version)) return { text: '', error: 'La versión del sistema no está disponible para esta combinación. Selecciona otra versión.', options }
    try { return { text: generateDockerfile(options), error: '', options } }
    catch (e) { return { text: '', error: e instanceof Error ? e.message : 'Configuración inválida.', options } }
  }, [platform, appName, port, hardened, dhiOptions, showVersions, language, java, javaOptions, dotnet, dotnetOptions, dotnetFiles, osSelection, osVersions])

  function changeTab(next: Tab) { setTab(next); setError('') }
  function changeMode(next: Mode) { setMode(next); setError(''); setFindings(null); setScan(null); setBaseContext(null) }
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem('dockguard.theme', next); setAppearance({ theme: next, storageError: false }) }
    catch { setAppearance({ theme: next, storageError: true }) }
  }
  async function loadFile(file?: File) {
    if (!file) return
    if (file.size > 256_000) { setError('El archivo supera el límite de 256 KB.'); return }
    try { setContent(await file.text()); setFilename(file.name); setGeneratedFile(false); setError(''); setFindings(null) }
    catch { setError('No se pudo leer el archivo seleccionado.') }
  }
  async function runAnalysis() {
    setError(''); setFindings(null); setScan(null); setBusy(true)
    try {
      if (mode === 'image' && localSelected && scanner === 'scout') throw new Error('Para analizar la imagen local seleccionada, utiliza Trivy. Docker Scout consulta el registro.')
      if (mode === 'dockerfile') setFindings((await api.analyzeDockerfile(content)).findings)
      if (mode === 'image') {
        const result = await api.scanImage(image, scanner, localSelected ? 'local' : 'auto')
        setScanBase(!localSelected && baseContext?.image === result.image ? baseContext : null)
        setScan({ ...result, scanner })
        setScanRevision(previous => previous + 1)
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar el análisis.') }
    finally { setBusy(false) }
  }
  async function loadLocalImages() {
    setLocalImagesBusy(true); setError(''); setLocalImages(null)
    try { setLocalImages(await api.localImages()) }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron consultar las imágenes de Docker.') }
    finally { setLocalImagesBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(generated.text); setCopied(true); window.setTimeout(() => setCopied(false), 2000) }
    catch { setError('No se pudo copiar. Selecciona el texto manualmente.') }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([generated.text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = 'Dockerfile'; link.click(); URL.revokeObjectURL(url)
  }
  function analyzeGenerated() {
    setContent(generated.text); setFilename('Dockerfile'); setGeneratedFile(true); setFindings(null); setBaseContext(null); setMode('dockerfile'); changeTab('analyze')
  }
  function analyzeBase() {
    const bases = [...generated.text.matchAll(/^FROM\s+([^\s]+)/gim)]
    const base = bases.at(-1)?.[1]
    if (!base) { setError('No se pudo identificar la imagen base.'); return }
    setBaseContext({ image: base, options: generated.options, text: generated.text })
    setImage(base); setLocalSelected(false); setScan(null); setFindings(null); setMode('image'); changeTab('analyze')
  }
  function toggleRecommendation(checked: boolean) {
    if (checked) {
      previousJavaOptions.current = javaOptions
      setJavaOptions(recommendedJavaOptions(javaOptions))
    } else if (previousJavaOptions.current) {
      setJavaOptions({ ...previousJavaOptions.current, distribution: javaOptions.distribution })
      previousJavaOptions.current = null
    }
    setRecommended(checked)
  }
  function changeJavaOptions(options: JavaOptions) {
    setJavaOptions(options)
    setRecommended(false)
    previousJavaOptions.current = null
  }
  function toggleDotnetRecommendation(checked: boolean) {
    if (checked) {
      previousDotnetOptions.current = dotnetOptions
      setDotnetOptions(recommendedDotnetOptions())
    } else if (previousDotnetOptions.current) {
      setDotnetOptions(previousDotnetOptions.current)
      previousDotnetOptions.current = null
    }
    setDotnetRecommended(checked)
  }
  function changeDotnetOptions(options: DotnetOptions) {
    setDotnetOptions(options)
    setDotnetRecommended(false)
    previousDotnetOptions.current = null
  }
  function changeOs(os: OperatingSystem) {
    if (platform === 'java') {
      if (os === 'ubuntu') setJavaOptions({ ...javaOptions, distribution: 'temurin' })
      setJavaOs({ os, version: os === 'ubuntu' ? '24.04' : javaOptions.distribution === 'openjdk' ? '3.25' : '3.24' })
    } else {
      setDotnetOs({ os, version: os === 'ubuntu' ? '24.04' : '3.24' })
    }
  }
  function changeDistribution(distribution: JavaOptions['distribution']) {
    setJavaOptions({ ...javaOptions, distribution })
    if (distribution === 'openjdk' && javaOs.os === 'alpine') {
      setJavaOs({ os: 'alpine', version: '3.25' })
    } else if (javaOs.os === 'alpine' && javaOptions.distribution === 'openjdk' && javaOs.version === '3.25') {
      setJavaOs({ os: 'alpine', version: '3.24' })
    }
  }
  async function refreshVersions() {
    const key = catalogKey
    setCatalogBusy(true); setCatalogError(null)
    try {
      const result = await api.osVersions(platform, javaOptions.distribution, runtimeVersion, osSelection.os)
      setCatalog({ key, versions: result.versions })
    } catch (e) {
      setCatalogError({ key, message: e instanceof Error ? e.message : 'No se pudieron consultar las versiones.' })
    } finally { setCatalogBusy(false) }
  }

  return <LanguageContext.Provider value={language}><div className={`app-shell theme-${theme}`}>
    <aside className="sidebar">
      <a className="brand" href="#" aria-label={t("DockGuard inicio")}><span className="brand-icon"><ShieldCheck size={23} /></span><span>dock<span>guard</span><small>{t("CONTAINER SECURITY")}</small></span></a>
      <div className="side-label">{t("WORKSPACE")}</div>
      <nav className="side-nav">
        <button className={tab === 'generate' ? 'active' : ''} onClick={() => changeTab('generate')}><Layers3 size={18} /> {t("Generador")} <span>01</span></button>
        <button className={tab === 'analyze' ? 'active' : ''} onClick={() => changeTab('analyze')}><ScanLine size={18} /> {t("Analizador")} <span>02</span></button>
      </nav>
      <div className="side-label tools-label">{t("HERRAMIENTAS")}</div>
      <div className="side-item"><FileCode2 size={17} /> Dockerfile <span className="status-dot" /></div>
      <div className="side-item"><Box size={17} /> {t("Análisis de imágenes")} <span className="status-dot" /></div>
      <div className="side-bottom"><div className="side-card"><Shield size={18}/><strong>{t("Seguridad desde el inicio")}</strong><p>{t("Construye mejores contenedores, una capa a la vez.")}</p></div><div className="side-version"><span className="status-dot" /> {t("LOCAL WORKSPACE")} <span>v1.0</span></div></div>
    </aside>
    <main>
      <header className="topbar"><div><span className="crumb">{t("WORKSPACE")}</span><span className="slash">/</span><span>{tab === 'generate' ? t("Generador") : t("Analizador")}</span></div><div className="top-right"><label className="language-selector"><span>{t("Idioma")}</span><select aria-label={t("Idioma")} value={language} onChange={e => setLanguage(e.target.value === 'en' ? 'en' : 'es')}><option value="es" lang="es">🇪🇸 Español</option><option value="en" lang="en">🇬🇧 English</option></select></label><button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? t("Cambiar a modo claro") : t("Cambiar a modo oscuro")}>{theme === 'dark' ? <Sun size={16}/> : <Moon size={16}/>} <span>{theme === 'dark' ? t("Modo claro") : t("Modo oscuro")}</span></button><span className="live-dot" /> {t("ENTORNO LOCAL")} <span className="avatar">DG</span></div></header>
      <div className="content">
        {appearance.storageError && <div className="error-banner" role="status"><CircleAlert size={16}/>{t("No se pudo guardar la apariencia en este navegador; se perderá al recargar.")}</div>}
        <div className="eyebrow"><span className="eyebrow-icon"><Sparkles size={13} /></span> {t("TU ESPACIO DE SEGURIDAD")}</div>
        <div className="page-heading"><div><h1>{tab === 'generate' ? <>{t("Dockerfiles más seguros")}<span className="accent">.</span></> : <>{t("Analiza tu contenedor")}<span className="accent">.</span></>}</h1><p>{tab === 'generate' ? t("Construye una base más segura para tus aplicaciones, sin empezar de cero.") : t("Identifica oportunidades de mejora antes de llevar tu imagen a producción.")}</p></div><div className="secure-badge"><ShieldCheck size={15}/> {t("SECURITY FIRST")}</div></div>
        <div className="tabbar"><button className={tab === 'generate' ? 'selected' : ''} onClick={() => changeTab('generate')}><Braces size={16}/> {t("Generar Dockerfile")}</button><button className={tab === 'analyze' ? 'selected' : ''} onClick={() => changeTab('analyze')}><FileSearch size={16}/> {t("Analizar seguridad")}</button></div>
        <div hidden={tab !== 'generate'}>
          <div className="workspace-grid">
            <section className="panel config-panel">
              <div className="panel-title"><span className="section-icon"><Layers3 size={17}/></span><div><h2>{t("Configura tu proyecto")}</h2><p>{t("Personaliza los detalles de tu aplicación.")}</p></div><span className="step">01 / 02</span></div>
              <div className="panel-body">
                <label className="label">{t("TECNOLOGÍA")} <span>{t("Selecciona tu stack")}</span></label>
                <div className="platforms">
                  <button className={`platform ${platform === 'java' ? 'chosen' : ''}`} onClick={() => setPlatform('java')}><span className="platform-icon java-icon">☕</span><span><strong>Java</strong><small>Spring Boot</small></span><span className="radio">{platform === 'java' && <Check size={11}/>}</span></button>
                  <button className={`platform ${platform === 'dotnet' ? 'chosen' : ''}`} onClick={() => setPlatform('dotnet')}><span className="platform-icon net-icon">.NET</span><span><strong>.NET</strong><small>ASP.NET Core</small></span><span className="radio">{platform === 'dotnet' && <Check size={11}/>}</span></button>
                </div>
                <div className="divider"/>
                {!hardened && platform === 'java' && <div className="recommendation"><label className="check-field"><input type="checkbox" checked={recommended} onChange={e => toggleRecommendation(e.target.checked)}/><span>{t("Usar configuración recomendada")}</span></label><p>{t("Al desmarcar se restauran las opciones anteriores; al modificarlas, se conserva tu personalización.")}</p><p>{t("Incluye acceso nativo e ignora dependencias no resueltas en jdeps: actívalos solo si tu aplicación los necesita y prueba el runtime.")}</p></div>}
                {!hardened && platform === 'dotnet' && <div className="recommendation"><label className="check-field"><input type="checkbox" checked={dotnetRecommended} onChange={e => toggleDotnetRecommendation(e.target.checked)}/><span>{t("Usar configuración recomendada")}</span></label><p>{t("Al desmarcar se restauran las opciones anteriores; al modificarlas, se conserva tu personalización.")}</p><p>{t("Incluye ajustes de GC y elimina utilidades y bits setuid/setgid. Verifica su compatibilidad con tu aplicación.")}</p></div>}
                <div className="recommendation"><label className="check-field"><input type="checkbox" checked={hardened} onChange={e => setHardened(e.target.checked)}/><span>{t("Usar Docker Hardened Images")}</span></label>{hardened && <p>{t("Requiere")} <code>docker login dhi.io</code>. {t("Compatible con Alpine 3.24 y")} {platform === 'java' ? t("Amazon Corretto 21 o 25") : '.NET 10'}. {t("La etapa final no tiene shell ni gestor de paquetes. Las opciones compatibles con DHI se configuran por separado; jlink y la instalación o eliminación de paquetes no están disponibles.")} {t("Comprueba globalización, zona horaria y dependencias con tu aplicación.")} <a href={platform === 'java' ? 'https://hub.docker.com/hardened-images/catalog/dhi/amazoncorretto/images' : 'https://hub.docker.com/hardened-images/catalog/dhi/aspnetcore/images'} target="_blank" rel="noopener noreferrer">{t("Ver imágenes y CVE en Docker Hub")}</a>.</p>}</div>
                <div className="recommendation"><label className="check-field"><input type="checkbox" checked={!hardened && showVersions} disabled={hardened} onChange={e => setShowVersions(e.target.checked)}/><span>{t("Mostrar versiones del sistema y runtime")}</span></label><p>{hardened ? t("No disponible para DHI: la imagen final no incluye shell ni utilidades del sistema.") : t("Muestra las versiones en la etapa final durante la construcción; la caché puede omitir la salida.")}</p></div>
                {platform === 'java' && <label className="field"><span>{t("Distribución de Java")}</span><div className="select-wrap"><select value={javaOptions.distribution} onChange={e => { const distribution = e.target.value; if (distribution === 'corretto' || distribution === 'temurin' || distribution === 'openjdk') changeDistribution(distribution) }}>{javaOs.os === 'alpine' && <option value="corretto">Amazon Corretto</option>}<option value="temurin">Eclipse Temurin</option>{javaOs.os === 'alpine' && <option value="openjdk">{t("OpenJDK (paquetes Alpine)")}</option>}</select><ChevronDown size={15}/></div><small>{t("Ubuntu está disponible con Eclipse Temurin; OpenJDK se instala desde Alpine.")}</small></label>}
                <div className="field-row"><label className="field"><span>{t("Sistema operativo")}</span><div className="select-wrap"><select value={osSelection.os} onChange={e => { if (e.target.value === 'alpine' || e.target.value === 'ubuntu') changeOs(e.target.value) }}><option value="alpine">Alpine Linux</option><option value="ubuntu">Ubuntu LTS</option></select><ChevronDown size={15}/></div></label><label className="field"><span>{t("Versión del sistema")}</span><div className="select-wrap"><select value={osSelection.version} onChange={e => platform === 'java' ? setJavaOs({ ...javaOs, version: e.target.value }) : setDotnetOs({ ...dotnetOs, version: e.target.value })}>{!visibleOsVersions.includes(osSelection.version) && <option value={osSelection.version} disabled>{osSelection.version} {t("(no disponible)")}</option>}{visibleOsVersions.map(version => <option key={version} value={version} disabled={!osVersions.includes(version)}>{version}{!osVersions.includes(version) ? ` ${t('(no disponible)')}` : ''}</option>)}</select><ChevronDown size={15}/></div>{osSelection.os === 'alpine' && !osVersions.includes('3.25') && <small>{platform === 'java' && !hardened && javaOptions.distribution !== 'openjdk' ? t("Para usar Alpine 3.25, selecciona OpenJDK en Distribución de Java.") : t("Alpine 3.25 no está disponible para esta combinación; consulta las versiones actuales.")}</small>}</label></div>
                <div className="catalog-info"><button type="button" className="btn secondary" onClick={refreshVersions} disabled={catalogBusy}>{catalogBusy ? <LoaderCircle className="spin" size={14}/> : <Activity size={14}/>} {catalogBusy ? t("Consultando...") : t("Consultar versiones actuales")}</button> <button type="button" className="btn secondary" onClick={analyzeBase} disabled={!generated.text}><ScanLine size={14}/> {t("Analizar imagen base")}</button><p>{onlineVersions ? t("Fuentes oficiales consultadas para esta combinación.") : t("Catálogo local; consulta las fuentes oficiales para actualizarlo.")} {t("El análisis de la base no incluye la aplicación ni los paquetes añadidos.")}</p>{catalogError?.key === catalogKey && <p role="alert" className="catalog-error">{t(catalogError.message)} {t("Se conserva el catálogo anterior.")}</p>}</div>
                <label className="field"><span>{t("Nombre de la aplicación")} <Info size={13}/></span><input value={appName} onChange={e => setAppName(e.target.value)} placeholder="mi-aplicacion"/><small>{t("Identificador local para tu configuración.")}</small></label>
                <div hidden={platform !== 'dotnet'}><DotnetProjects onChange={selection => { setDotnetFiles(selection?.files); if (selection) setDotnet({ ...dotnet, sourcePath: selection.sourcePath, assembly: selection.assembly }) }}/></div>
                <label className="field"><span>{platform === 'java' ? t("Ruta del JAR compilado") : t("Ruta del proyecto .csproj")}</span><div className="input-icon"><FolderOpen size={16}/><input value={platform === 'java' ? java.sourcePath : dotnet.sourcePath} onChange={e => platform === 'java' ? setJava({ ...java, sourcePath: e.target.value }) : setDotnet({ ...dotnet, sourcePath: e.target.value })}/></div><small>{t("Ruta relativa al contexto de construcción.")}</small></label>
                {platform === 'dotnet' && <label className="field"><span>{t("Ensamblado de salida")}</span><input value={dotnet.assembly} onChange={e => setDotnet({ ...dotnet, assembly: e.target.value })}/></label>}
                <div className="field-row"><label className="field"><span>{t("Versión de")} {platform === 'java' ? 'Java' : '.NET'}</span><div className="select-wrap"><select value={platform === 'java' ? java.version : dotnet.version} onChange={e => platform === 'java' ? setJava({ ...java, version: e.target.value }) : setDotnet({ ...dotnet, version: e.target.value })}>{(platform === 'java' ? ['25', '21'] : ['10.0', '9.0', '8.0']).map(v => <option key={v} value={v}>{v}{platform === 'dotnet' && v !== '10.0' ? ` ${t('(fuera de soporte)')}` : ''}</option>)}</select><ChevronDown size={15}/></div></label><label className="field"><span>{t("Puerto")}</span><input type="number" min="1" max="65535" value={port} onChange={e => setPort(e.target.value)}/></label></div>
                {!hardened && platform === 'java' && <JavaSettings options={javaOptions} onChange={changeJavaOptions} version={java.version}/>}
                {!hardened && platform === 'dotnet' && <DotnetSettings options={dotnetOptions} onChange={changeDotnetOptions}/>}
                {hardened && <DhiSettings options={dhiOptions} onChange={setDhiOptions} platform={platform}/>}
                <div className="notice"><ShieldCheck size={17}/><div><strong>{t("Una base más segura")}</strong><p>{t("Usuario sin privilegios, versiones explícitas y configuración lista para personalizar.")}</p></div></div>
              </div>
            </section>
            <section className="panel preview-panel">
              <div className="panel-title"><span className="section-icon"><Code2 size={17}/></span><div><h2>{t("Vista previa")}</h2><p>{t("Tu Dockerfile se actualiza en tiempo real.")}</p></div><span className="step">02 / 02</span></div>
              <div className="editor"><div className="editor-bar"><div className="editor-file"><FileCode2 size={15}/><span>Dockerfile</span><span className="editor-dot"/></div><span className="editor-lang">DOCKERFILE</span></div><div className="code-area">{generated.error ? <p className="inline-error">{t(generated.error)}</p> : <pre>{generated.text.split('\n').map((line, index) => <span className="code-line" key={index}><span className="line-number">{index + 1}</span><span className={line.trim().startsWith('#') ? 'comment' : ''}>{line || ' '}</span>{'\n'}</span>)}</pre>}</div><div className="editor-footer"><span><span className="live-dot"/> {t("LISTO PARA PERSONALIZAR")}</span><span>UTF-8</span></div></div>
              <div className="preview-actions"><button className="btn secondary" onClick={copy} disabled={!generated.text}>{copied ? <Check size={16}/> : <Clipboard size={16}/>} {copied ? t("Copiado") : t("Copiar")}</button><button className="btn primary" onClick={download} disabled={!generated.text}><ArrowDownToLine size={16}/> {t("Descargar Dockerfile")}</button></div>
              <button className="analyze-link" onClick={analyzeGenerated} disabled={!generated.text}>{t("Analizar este Dockerfile")} <ArrowRight size={15}/></button>
            </section>
          </div>
          <div className="feature-strip"><div><span><LockKeyhole size={17}/></span><div><strong>{t("Menos privilegios")}</strong><small>{t("Usuario no root")}</small></div></div><div><span><Layers3 size={17}/></span><div><strong>{t("Capas conscientes")}</strong><small>{t("Configuración personalizable")}</small></div></div><div><span><Activity size={17}/></span><div><strong>{t("Listo para revisar")}</strong><small>{t("Analiza antes de desplegar")}</small></div></div><div className="strip-label">{t("DISEÑADO PARA")}<br/><strong>{t("UN MEJOR COMIENZO")}</strong></div></div>
        </div><div hidden={tab !== 'analyze'}>
          <section className="panel analysis-panel"><div className="panel-title"><span className="section-icon"><ScanLine size={17}/></span><div><h2>{t("Selecciona el tipo de análisis")}</h2><p>{t("Elige qué quieres revisar y cómo hacerlo.")}</p></div></div>
            <div className="panel-body"><div className="mode-grid">
              <button className={`mode-card ${mode === 'dockerfile' ? 'chosen' : ''}`} onClick={() => changeMode('dockerfile')}><FileCode2 size={21}/><strong>Dockerfile</strong><small>{t("Revisión estática de instrucciones.")}</small></button>
              <button className={`mode-card ${mode === 'image' ? 'chosen' : ''}`} onClick={() => changeMode('image')}><Box size={21}/><strong>{t("Imagen existente")}</strong><small>{t("Busca vulnerabilidades en imágenes.")}</small></button>
              <button className={`mode-card ${mode === 'build' ? 'chosen' : ''}`} onClick={() => changeMode('build')}><Server size={21}/><strong>{t("Construir imagen")}</strong><small>{t("Requiere aislamiento adicional.")}</small></button>
            </div>
              {mode === 'dockerfile' && <><div className="upload-zone" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void loadFile(e.dataTransfer.files[0]) }}><UploadCloud size={26}/><strong>{t("Sube o arrastra tu Dockerfile")}</strong><p>{t("También puedes pegar su contenido abajo · máximo 256 KB")}</p><button className="btn secondary" onClick={() => fileRef.current?.click()}>{t("Seleccionar archivo")}</button><input ref={fileRef} type="file" hidden onChange={e => { void loadFile(e.target.files?.[0]); e.target.value = '' }}/>{filename && <span className="filename"><FileCode2 size={14}/> {generatedFile ? t("Dockerfile generado") : filename}</span>}</div><label className="field textarea-field"><span>{t("Contenido del Dockerfile")}</span><textarea spellCheck={false} value={content} onChange={e => { setContent(e.target.value); setFindings(null) }} placeholder={'FROM ...\nWORKDIR /app\n...'}/></label></>}
              {mode === 'image' && <div className="image-input">
                {environment && <p className="settings-note">{environment.container ? t("Entorno detectado: contenedor.") : t("Entorno detectado: equipo local.")} {environment.access === 'bridge' ? t("Acceso Docker: intermediario configurado.") : environment.access === 'direct' ? t("Acceso Docker: directo.") : t("Acceso Docker: intermediario no configurado.")}</p>}
                {environmentError && <p className="error-banner" role="status">{t(environmentError)}</p>}
                <button type="button" className="btn secondary" onClick={loadLocalImages} disabled={localImagesBusy}>{localImagesBusy ? <LoaderCircle className="spin" size={15}/> : <Box size={15}/>} {localImagesBusy ? t("Consultando imágenes...") : t("Consultar imágenes de Docker")}</button>
                <p className="settings-note">{t("Consulta el motor Docker configurado solo cuando lo solicitas. La lista no se envía a servicios de análisis.")}</p>
                {localImages && (localImages.images.length ? <label className="field"><span>{t("Imágenes de Docker")}</span><div className="select-wrap"><select value="" onChange={e => { if (e.target.value) { setImage(e.target.value); setLocalSelected(true); setBaseContext(null); setScan(null); setError('') } }}><option value="">{t("Selecciona una imagen")}</option>{localImages.images.map((item, index) => <option key={`${item.reference}-${item.id}-${index}`} value={item.reference}>{item.reference} · {item.size}</option>)}</select><ChevronDown size={15}/></div><small>{t("Para analizar una imagen local, selecciona Trivy. Docker Scout consulta el registro.")} {localImages.truncated && t("Se muestran las primeras 500 imágenes.")}</small></label> : <p className="settings-note" role="status">{t("Docker no tiene imágenes disponibles.")}</p>)}
                <label className="field"><span>{t("Nombre de la imagen")}</span><div className="input-icon"><Box size={16}/><input value={image} onChange={e => { setImage(e.target.value); setLocalSelected(false); setBaseContext(null); setScan(null) }} placeholder={t("por ejemplo: alpine:3.24")}/></div><small>{t("Comprueba la imagen final por separado después de construirla.")}</small></label>
                <label className="field"><span>{t("Analizador")}</span><div className="select-wrap"><select value={scanner} onChange={e => { if (e.target.value === 'scout' || e.target.value === 'trivy') { setScanner(e.target.value); setScan(null); setError('') } }}><option value="scout">Docker Scout</option><option value="trivy">Trivy</option></select><ChevronDown size={15}/></div></label>
                {localSelected && scanner === 'scout' && <div className="error-banner" role="status"><CircleAlert size={16}/><div>{t("En DockGuard, utiliza Trivy para la imagen local; la integración de Scout consulta el registro.")} <button type="button" className="btn secondary" onClick={() => { setScanner('trivy'); setError('') }}>{t("Cambiar a Trivy")}</button><p>{t("Para analizar la imagen base pública del Dockerfile con Scout, ve al generador y pulsa «Analizar imagen base». No es un análisis de tu imagen local ni de la imagen final.")} <button type="button" className="btn secondary" onClick={() => changeTab('generate')}>{t("Ir al generador")}</button></p><p>{t("Docker Scout también admite imágenes locales desde la terminal, pero transmite identificadores de paquetes y digests a Docker. DockGuard no usa Scout para imágenes locales.")} <a href="https://docs.docker.com/scout/deep-dive/data-handling/#local-analysis" target="_blank" rel="noopener noreferrer">{t("Consultar documentación de Docker Scout")}</a></p><code>docker scout cves local://mi-imagen:revision</code></div></div>}
                <div className="notice"><Info size={17}/><div><strong>{scanner === 'scout' ? 'Docker Scout' : 'Trivy'}</strong><p>{scanner === 'scout' ? t("Consulta el registro y Docker Scout; puede requerir autenticación. Se limita a imágenes base públicas compatibles.") : <>{t("Requiere Trivy instalado y puede consultar registros y descargar su base de datos.")} <a href="https://trivy.dev/docs/latest/getting-started/installation/" target="_blank" rel="noopener noreferrer">{t("Instrucciones de instalación")}</a>{t(". Para imágenes locales con intermediario, instala Trivy en el equipo anfitrión.")}</>} {t("No construimos ni ejecutamos la imagen.")}</p></div></div>
              </div>}
              {mode === 'build' && <div className="build-notice"><LockKeyhole size={25}/><h3>{t("Construcción deshabilitada")}</h3><p>{t("Construir un Dockerfile ejecuta instrucciones arbitrarias. Esta opción requiere un entorno de ejecución aislado que todavía no está configurado.")}</p><div className="build-guide">
                <h4>{t("Construir manualmente una imagen confiable")}</h4>
                <ol>
                  <li>{t("Revisa el Dockerfile y su contexto; usa .dockerignore para excluir secretos y archivos innecesarios.")}</li>
                  <li>{t("Abre una terminal en la carpeta del proyecto y comprueba el contexto Docker; puede apuntar a otro equipo.")} <CopyCommand command="docker context inspect"/></li>
                  <li>{t("Construye la imagen desde esa carpeta:")} <CopyCommand command="docker build -t mi-imagen:revision ."/><p>{t("mi-imagen es un nombre de ejemplo para identificar la imagen; revision es su etiqueta o versión, no necesariamente una revisión de Git. Sustitúyelos por los que quieras usar. El punto final indica que la carpeta actual es el contexto de construcción.")}</p></li>
                  <li>{t("En Imagen existente, consulta las imágenes de Docker, selecciona la imagen creada y analízala con Trivy.")}</li>
                </ol>
                <p>{t("Para Dockerfiles no confiables, no uses tu motor habitual: se requiere una máquina virtual desechable y aislada, sin credenciales, socket ni archivos del anfitrión, con red y recursos restringidos. DockGuard no configura ese aislamiento.")}</p>
                <a href="https://docs.docker.com/build/concepts/context/" target="_blank" rel="noopener noreferrer">{t("Documentación del contexto de construcción")}</a>
              </div></div>}
              {error && <div className="error-banner"><CircleAlert size={16}/>{t(error)}</div>}
              {mode !== 'build' && <div className="analysis-actions"><span><Shield size={15}/> {t("Análisis bajo tu control")}</span><button className="btn primary" disabled={busy || (mode === 'dockerfile' ? !content.trim() : !image.trim() || (localSelected && scanner === 'scout'))} onClick={runAnalysis}>{busy ? <LoaderCircle className="spin" size={16}/> : <ScanLine size={16}/>} {busy ? t("Analizando...") : t("Iniciar análisis")} <ArrowRight size={15}/></button></div>}
            </div></section>
          {findings && <DockerfileResults findings={findings} content={content}/>}
          {scan && <ImageResults key={scanRevision} scan={scan} base={scanBase}/>}
        </div>
        {tab === 'generate' && error && <div className="error-banner"><CircleAlert size={16}/>{t(error)}</div>}
        <footer><span><Terminal size={14}/> {t("HECHO PARA CONSTRUIR CON CONFIANZA")}</span><span>{t("La seguridad es un proceso, no un destino.")} <Shield size={14}/></span></footer>
      </div>
    </main>
  </div></LanguageContext.Provider>
}

export default App
