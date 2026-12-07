import { useI18n } from '../i18n.ts'
import { useState } from 'react'
import { Check, Plus, Search, X } from 'lucide-react'

const commonModules = [
  ['java.base', 'Funciones esenciales'],
  ['java.compiler', 'APIs de compilación'],
  ['java.datatransfer', 'Transferencia de datos'],
  ['java.logging', 'Registro de eventos'],
  ['java.naming', 'DNS y directorios'],
  ['java.management', 'Monitoreo de la JVM'],
  ['java.instrument', 'Instrumentación y agentes'],
  ['java.sql', 'Conexiones JDBC'],
  ['java.desktop', 'Fuentes, imágenes y AWT'],
  ['java.xml', 'Procesamiento XML'],
  ['java.net.http', 'Cliente HTTP de Java'],
  ['java.security.jgss', 'Autenticación Kerberos'],
  ['java.security.sasl', 'Autenticación SASL'],
  ['java.prefs', 'Preferencias de usuario'],
  ['java.management.rmi', 'Administración mediante RMI'],
  ['java.rmi', 'Invocación remota'],
  ['java.scripting', 'Ejecución de scripts'],
  ['java.se', 'Conjunto de Java SE'],
  ['java.smartcardio', 'Lectores de tarjetas inteligentes'],
  ['java.sql.rowset', 'Conjuntos de datos JDBC'],
  ['java.transaction.xa', 'Transacciones distribuidas'],
  ['java.xml.crypto', 'Firmas y cifrado XML'],
  ['jdk.accessibility', 'Tecnologías de accesibilidad'],
  ['jdk.attach', 'Conexión a otras JVM'],
  ['jdk.charsets', 'Codificaciones de caracteres'],
  ['jdk.compiler', 'Compilador Java'],
  ['jdk.crypto.ec', 'Criptografía de curva elíptica'],
  ['jdk.crypto.cryptoki', 'Proveedores PKCS#11'],
  ['jdk.naming.dns', 'Proveedor de nombres DNS'],
  ['jdk.unsupported', 'APIs internas usadas por bibliotecas'],
  ['jdk.localedata', 'Datos regionales adicionales'],
  ['jdk.jfr', 'Java Flight Recorder'],
  ['jdk.dynalink', 'Enlace dinámico'],
  ['jdk.editpad', 'Editor de texto del JDK'],
  ['jdk.graal.compiler', 'Compilador Graal'],
  ['jdk.graal.compiler.management', 'Administración de Graal'],
  ['jdk.hotspot.agent', 'Diagnóstico de HotSpot'],
  ['jdk.httpserver', 'Servidor HTTP ligero'],
  ['jdk.incubator.vector', 'API Vector en incubación'],
  ['jdk.internal.ed', 'Editor interno'],
  ['jdk.internal.jvmstat', 'Estadísticas internas de la JVM'],
  ['jdk.internal.le', 'Edición interna de línea'],
  ['jdk.internal.md', 'Procesamiento interno de Markdown'],
  ['jdk.internal.opt', 'Opciones internas'],
  ['jdk.internal.vm.ci', 'Interfaz de compilación JVM'],
  ['jdk.internal.vm.compiler', 'Compilador interno de JVM'],
  ['jdk.internal.vm.compiler.management', 'Administración del compilador interno'],
  ['jdk.jartool', 'Herramientas JAR'],
  ['jdk.javadoc', 'Generación de documentación'],
  ['jdk.jcmd', 'Comandos de diagnóstico'],
  ['jdk.jconsole', 'Consola de monitoreo'],
  ['jdk.jdeps', 'Análisis de dependencias'],
  ['jdk.jdi', 'Interfaz de depuración'],
  ['jdk.jdwp.agent', 'Agente de depuración'],
  ['jdk.jlink', 'Creación de runtimes'],
  ['jdk.jpackage', 'Empaquetado de aplicaciones'],
  ['jdk.jshell', 'Consola interactiva Java'],
  ['jdk.jsobject', 'Interacción con JavaScript'],
  ['jdk.jstatd', 'Estadísticas remotas de JVM'],
  ['jdk.management', 'Extensiones de administración'],
  ['jdk.management.agent', 'Agente de administración'],
  ['jdk.management.jfr', 'Administración de JFR'],
  ['jdk.naming.rmi', 'Proveedor de nombres RMI'],
  ['jdk.net', 'Opciones adicionales de red'],
  ['jdk.nio.mapmode', 'Mapeo de archivos NIO'],
  ['jdk.random', 'Generadores aleatorios adicionales'],
  ['jdk.sctp', 'Protocolo de red SCTP'],
  ['jdk.security.auth', 'Proveedores de autenticación'],
  ['jdk.security.jgss', 'Extensiones de seguridad GSS'],
  ['jdk.unsupported.desktop', 'APIs de escritorio no estándar'],
  ['jdk.xml.dom', 'Extensiones DOM'],
  ['jdk.zipfs', 'Sistema de archivos ZIP'],
] as const
const only21: readonly string[] = ['jdk.internal.vm.compiler', 'jdk.internal.vm.compiler.management', 'jdk.random']
const only25: readonly string[] = ['jdk.graal.compiler', 'jdk.graal.compiler.management', 'jdk.internal.md']

interface Props {
  value: string
  onChange: (value: string) => void
  mode: 'manual' | 'jdeps'
  version: string
  automaticModules: string[]
}

export function ModuleSelector({ value, onChange, mode, version, automaticModules }: Props) {
  const t = useI18n()
  const [query, setQuery] = useState('')
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const selected = value.split(',').map(module => module.trim()).filter(Boolean)
  const selectable = commonModules.filter(([name]) => version === '21' ? !only25.includes(name) : !only21.includes(name))
  const names: readonly string[] = selectable.map(([name]) => name)
  const customModules = selected.filter(name => !names.includes(name))
  const allSelected = Array.from(new Set([...selected, ...automaticModules]))
  const visible = selectable.filter(([name, description]) => `${name} ${description} ${t(description)}`.toLowerCase().includes(query.toLowerCase().trim()))

  function toggle(name: string) {
    onChange((selected.includes(name) ? selected.filter(module => module !== name) : [...selected, name]).join(','))
  }
  function addCustom() {
    const name = custom.trim()
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)*$/.test(name)) {
      setError('Introduce un nombre de módulo válido, por ejemplo jdk.httpserver.')
      return
    }
    if (allSelected.includes(name)) { setError('Este módulo ya está seleccionado.'); return }
    onChange([...selected, name].join(','))
    setCustom('')
    setError('')
  }

  return <div className="module-selector">
    <div className="module-selector-heading"><div><strong>{mode === 'jdeps' ? t("Módulos adicionales") : t("Módulos del runtime")}</strong><small>{mode === 'jdeps' ? t("Se suman a los detectados por jdeps.") : t("Selecciona los módulos para jlink.")}</small></div><span>{allSelected.length} {t("seleccionados")}</span></div>
    <label className="module-search"><Search size={15}/><input aria-label={t("Buscar módulos")} value={query} onChange={e => setQuery(e.target.value)} placeholder={t("Buscar módulo o función")}/></label>
    <div className="module-list" aria-label={t("Lista de módulos")}>
      {visible.length ? visible.map(([name, description]) => <button type="button" className={`module-item ${allSelected.includes(name) ? 'selected' : ''}`} key={name} aria-pressed={allSelected.includes(name)} disabled={automaticModules.includes(name)} onClick={() => toggle(name)}><span className="module-check">{allSelected.includes(name) && <Check size={12}/>}</span><span><strong>{name}</strong><small>{automaticModules.includes(name) ? t("Incluido por otra opción") : t(description)}</small></span></button>) : <p className="module-empty">{t("No se encontraron módulos.")}</p>}
    </div>
    {customModules.length > 0 && <div className="custom-modules">{customModules.map(name => <button type="button" key={name} aria-label={`${t("Quitar")} ${name}`} onClick={() => toggle(name)}>{name}{commonModules.some(([known]) => known === name) ? ` · ${t("no disponible en Java")} ${version}` : ''}<X size={12}/></button>)}</div>}
    <div className="module-custom"><input aria-label={t("Módulo personalizado")} value={custom} onChange={e => { setCustom(e.target.value); setError('') }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom() } }} placeholder={t("Agregar otro módulo")}/><button type="button" onClick={addCustom} aria-label={t("Agregar módulo personalizado")}><Plus size={16}/></button></div>
    {error && <p className="module-error" role="alert">{t(error)}</p>}
    <p className="module-hint">{mode === 'jdeps' ? t("La reflexión y ServiceLoader pueden necesitar otros módulos; verifica con tu aplicación.") : t("Una selección incompleta puede impedir el arranque o algunas funciones.")} {t("Algunos módulos internos o de herramientas pueden no ser adecuados en producción. Para conservar el ejecutable jcmd, activa la opción de diagnóstico abajo.")}</p>
  </div>
}
