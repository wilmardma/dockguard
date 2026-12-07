import { useI18n } from '../i18n.ts'
import { ChevronDown } from 'lucide-react'
import type { JavaOptions } from '../lib/generator'
import { ModuleSelector } from './ModuleSelector'
import { CheckOption, TimezoneField } from './SettingsControls'

interface Props {
  options: JavaOptions
  onChange: (options: JavaOptions) => void
  version: string
}

export function JavaSettings({ options, onChange, version }: Props) {
  const t = useI18n()
  function update<K extends keyof JavaOptions>(key: K, value: JavaOptions[K]) {
    onChange({ ...options, [key]: value })
  }
  const automaticModules = [...(options.keepJcmd ? ['jdk.jcmd'] : []), ...(options.locales.trim() ? ['jdk.localedata'] : [])]

  return <details className="java-settings">
    <summary>{t("Opciones avanzadas de Java")} <span>{t("Seguridad y JVM")}</span></summary>
    <div className="java-settings-body">
      <p className="settings-note">{t("Personaliza el contenedor. Prueba los cambios con tu aplicación antes de usarlos en producción.")}</p>
      <h3>{t("Identidad y entorno")}</h3>
      <div className="field-row">
        <label className="field"><span>{t("Usuario")}</span><input value={options.user} onChange={e => update('user', e.target.value)}/></label>
        <label className="field"><span>{t("Grupo")}</span><input value={options.group} onChange={e => update('group', e.target.value)}/></label>
      </div>
      <div className="field-row">
        <label className="field"><span>UID</span><input type="number" min="1" max="999999999" value={options.uid} onChange={e => update('uid', e.target.value)}/></label>
        <label className="field"><span>GID</span><input type="number" min="1" max="999999999" value={options.gid} onChange={e => update('gid', e.target.value)}/></label>
      </div>
      <TimezoneField value={options.timezone} onChange={value => update('timezone', value)}/>
      <label className="field"><span>{t("Perfiles Spring (opcional)")}</span><input placeholder="prod" value={options.profile} onChange={e => update('profile', e.target.value)}/><small>{t("Separados por comas; se pueden sobrescribir al iniciar el contenedor.")}</small></label>
      <h3>{t("Memoria y JVM")}</h3>
      <div className="field-row">
        <label className="field"><span>{t("Heap máximo (%)")}</span><input type="number" min="0.01" max="100" step="0.01" value={options.maxRam} onChange={e => update('maxRam', e.target.value)}/></label>
        <label className="field"><span>{t("Heap inicial (%)")}</span><input type="number" min="0.01" max="100" step="0.01" placeholder={t("Opcional")} value={options.initialRam} onChange={e => update('initialRam', e.target.value)}/></label>
      </div>
      <p className="settings-note">{t("Porcentajes respecto a la memoria disponible; reserva espacio para memoria nativa. Define límites en el contenedor.")}</p>
      <CheckOption label={t("Usar G1 GC")} checked={options.g1} onChange={checked => onChange({ ...options, g1: checked, deduplicateStrings: checked && options.deduplicateStrings })} description={t("Selecciona el recolector G1 y permite configurar un objetivo de pausa. El objetivo no garantiza una pausa máxima.")}/>
      {options.g1 && <label className="field"><span>{t("Objetivo de pausa de GC (ms)")}</span><input type="number" min="1" max="9999999" value={options.gcPause} onChange={e => update('gcPause', e.target.value)}/><small>{t("Es un objetivo, no una garantía.")}</small></label>}
      <CheckOption label={t("Deduplicar cadenas")} disabled={!options.g1} checked={options.deduplicateStrings} onChange={checked => update('deduplicateStrings', checked)} description={t("Permite compartir datos de cadenas repetidas para reducir el uso de memoria. Requiere G1 y puede consumir CPU adicional.")}/>
      <CheckOption label={t("Salir si ocurre un OutOfMemoryError")} checked={options.exitOnOom} onChange={checked => update('exitOnOom', checked)} description={t("Termina la JVM ante errores de memoria aplicables para que el orquestador pueda reiniciarla. No sustituye una política de reinicio.")}/>
      <CheckOption label={t("Permitir acceso nativo a módulos no nombrados")} checked={options.nativeAccess} onChange={checked => update('nativeAccess', checked)} description={t("Permite acceso nativo a todas las bibliotecas del classpath. Actívalo solo si tu aplicación lo requiere, pues amplía sus permisos.")}/>
      <h3>{t("Imagen y superficie")}</h3>
      <CheckOption label={t("Construir runtime con jlink")} checked={options.jlink} onChange={checked => update('jlink', checked)} description={t("Construye un runtime con módulos seleccionados y lo copia a una etapa del sistema operativo elegido. Puede reducir el tamaño, pero debes probar todas las funciones de la aplicación.")}/>
      {options.jlink && <>
        <label className="field"><span>{t("Selección de módulos")}</span><div className="select-wrap"><select value={options.moduleMode} onChange={e => update('moduleMode', e.target.value === 'jdeps' ? 'jdeps' : 'manual')}><option value="manual">{t("Lista manual")}</option><option value="jdeps">{t("Detectar con jdeps (Spring Boot)")}</option></select><ChevronDown size={15}/></div><small>{t("jdeps necesita un JAR Spring Boot compilado con BOOT-INF/classes.")}</small></label>
        {options.moduleMode === 'manual'
          ? <ModuleSelector value={options.modules} onChange={value => update('modules', value)} mode="manual" version={version} automaticModules={automaticModules}/>
          : <><ModuleSelector value={options.extraModules} onChange={value => update('extraModules', value)} mode="jdeps" version={version} automaticModules={automaticModules}/><CheckOption label={t("Permitir dependencias no resueltas en jdeps")} checked={options.ignoreMissingDeps} onChange={checked => update('ignoreMissingDeps', checked)} description={t("Deja que jdeps continúe aunque algunas dependencias no se resuelvan. Puede omitir módulos necesarios; revisa las dependencias y prueba el runtime.")}/></>}
        <label className="field"><span>{t("Locales del runtime (opcional)")}</span><input placeholder="en,es" value={options.locales} onChange={e => update('locales', e.target.value)}/><small>{t("Solo se incluyen los indicados; verifica idiomas y formatos que usa tu aplicación.")}</small></label>
        <CheckOption label={t("Incluir jcmd para diagnósticos")} checked={options.keepJcmd} onChange={checked => update('keepJcmd', checked)} description={t("Añade el módulo jdk.jcmd y conserva su ejecutable para diagnósticos. El acceso a procesos depende de los permisos y configuración del contenedor.")}/>
        <CheckOption label={t("Eliminar ejecutables adicionales del JRE")} checked={options.removeExtraLaunchers} onChange={checked => update('removeExtraLaunchers', checked)} description={t("Elimina archivos ejecutables regulares de /opt/jre/bin salvo java y, si está activado, jcmd. Algunas herramientas o procesos auxiliares podrían dejar de funcionar.")}/>
      </>}
      <CheckOption label={t("Actualizar paquetes durante la construcción")} checked={options.upgradePackages} onChange={checked => update('upgradePackages', checked)} description={t("Actualiza paquetes del sistema operativo al construir la imagen. Las versiones pueden cambiar entre builds; escanea la imagen resultante para detectar CVE.")}/>
      <CheckOption label={t("Eliminar herramientas de cambio de usuario")} checked={options.removePrivilegeTools} onChange={checked => update('removePrivilegeTools', checked)} description={t("Elimina su, login y herramientas de contraseña cuando existan. Puede dificultar tareas de diagnóstico y no reemplaza ejecutar como usuario no root.")}/>
    </div>
  </details>
}
