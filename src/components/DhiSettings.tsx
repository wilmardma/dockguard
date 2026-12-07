import { useI18n } from '../i18n.ts'
import type { DhiOptions, Platform } from '../lib/generator'
import { CheckOption, TimezoneField } from './SettingsControls'

export function DhiSettings({ options, onChange, platform }: { options: DhiOptions; onChange: (options: DhiOptions) => void; platform: Platform }) {
  const t = useI18n()
  function update<K extends keyof DhiOptions>(key: K, value: DhiOptions[K]) { onChange({ ...options, [key]: value }) }
  const java = options.javaRuntime
  const dotnet = options.dotnetRuntime
  return <details className="java-settings">
    <summary>{t('Opciones compatibles con DHI')} <span>{t('Identidad, etiquetas y runtime')}</span></summary>
    <div className="java-settings-body">
      <p className="settings-note">{t('Por defecto se conserva el usuario de la imagen. Si defines UID y GID, ambos deben ser numéricos y distintos de cero; no se crean usuarios ni directorios escribibles. Comprueba los permisos y la compatibilidad.')}</p>
      <div className="field-row">
        <label className="field"><span>{t('UID opcional')}</span><input type="number" min="1" max="999999999" value={options.uid} onChange={e => update('uid', e.target.value)}/></label>
        <label className="field"><span>{t('GID opcional')}</span><input type="number" min="1" max="999999999" value={options.gid} onChange={e => update('gid', e.target.value)}/></label>
      </div>
      <TimezoneField value={options.timezone} onChange={value => update('timezone', value)}/>
      <p className="settings-note">{t('TZ solo configura una variable; la zona puede requerir datos tzdata que DHI no incluye. Comprueba la imagen y la aplicación.')}</p>
      {platform === 'java'
        ? <label className="field"><span>{t('Perfiles Spring (opcional)')}</span><input value={options.profile} onChange={e => update('profile', e.target.value)}/><small>{t('Separados por comas; se pueden sobrescribir al iniciar el contenedor.')}</small></label>
        : <label className="field"><span>{t('Entorno ASP.NET Core')}</span><input value={options.environment} onChange={e => update('environment', e.target.value)}/><small>{t('Por ejemplo, Production; puede sobrescribirse al iniciar el contenedor.')}</small></label>}
      <h3>{t('Etiquetas OCI opcionales')}</h3>
      <label className="field"><span>{t('Autores')}</span><input value={options.authors} onChange={e => update('authors', e.target.value)}/></label>
      <label className="field"><span>{t('Descripción')}</span><input value={options.description} onChange={e => update('description', e.target.value)}/></label>
      <div className="field-row">
        <label className="field"><span>{t('Versión de imagen')}</span><input value={options.imageVersion} onChange={e => update('imageVersion', e.target.value)}/></label>
        <label className="field"><span>{t('Fuente')}</span><input value={options.source} onChange={e => update('source', e.target.value)} placeholder="https://..."/></label>
      </div>
      <p className="settings-note">{t('Las etiquetas quedan en los metadatos de la imagen; no incluyas secretos.')}</p>
      {platform === 'java' ? <>
        <CheckOption label={t('Configurar runtime Java para DHI')} checked={options.javaRuntimeEnabled} onChange={value => update('javaRuntimeEnabled', value)} description={t('Establece JAVA_TOOL_OPTIONS; verifica el comportamiento y los límites de memoria de tu aplicación.')}/>
        {options.javaRuntimeEnabled && <>
          <div className="field-row">
            <label className="field"><span>{t('Heap máximo (%)')}</span><input type="number" min="0.01" max="100" value={java.maxRam} onChange={e => update('javaRuntime', { ...java, maxRam: e.target.value })}/></label>
            <label className="field"><span>{t('Heap inicial (%)')}</span><input type="number" min="0.01" max="100" value={java.initialRam} onChange={e => update('javaRuntime', { ...java, initialRam: e.target.value })}/></label>
          </div>
          <CheckOption label={t('Usar G1 GC')} checked={java.g1} onChange={value => update('javaRuntime', { ...java, g1: value, deduplicateStrings: value && java.deduplicateStrings })} description={t('Selecciona el recolector G1 y permite configurar un objetivo de pausa. El objetivo no garantiza una pausa máxima.')}/>
          {java.g1 && <><label className="field"><span>{t('Objetivo de pausa de GC (ms)')}</span><input type="number" min="1" max="9999999" value={java.gcPause} onChange={e => update('javaRuntime', { ...java, gcPause: e.target.value })}/></label><CheckOption label={t('Deduplicar cadenas')} checked={java.deduplicateStrings} onChange={value => update('javaRuntime', { ...java, deduplicateStrings: value })} description={t('Permite compartir datos de cadenas repetidas para reducir el uso de memoria. Requiere G1 y puede consumir CPU adicional.')}/></>}
          <CheckOption label={t('Salir si ocurre un OutOfMemoryError')} checked={java.exitOnOom} onChange={value => update('javaRuntime', { ...java, exitOnOom: value })} description={t('Termina la JVM ante errores de memoria aplicables para que el orquestador pueda reiniciarla. No sustituye una política de reinicio.')}/>
          <CheckOption label={t('Permitir acceso nativo a módulos no nombrados')} checked={java.nativeAccess} onChange={value => update('javaRuntime', { ...java, nativeAccess: value })} description={t('Permite acceso nativo a todas las bibliotecas del classpath. Actívalo solo si tu aplicación lo requiere, pues amplía sus permisos.')}/>
        </>}
      </> : <>
        <CheckOption label={t('Configurar runtime .NET para DHI')} checked={options.dotnetRuntimeEnabled} onChange={value => update('dotnetRuntimeEnabled', value)} description={t('Configura variables de runtime en la imagen final; prueba el comportamiento de tu aplicación.')}/>
        {options.dotnetRuntimeEnabled && <>
          <label className="field"><span>{t('Recolector de basura')}</span><select value={dotnet.gcMode} onChange={e => { if (e.target.value === 'default' || e.target.value === 'workstation' || e.target.value === 'server') update('dotnetRuntime', { ...dotnet, gcMode: e.target.value }) }}><option value="default">{t('Configuración de la aplicación')}</option><option value="workstation">Workstation GC</option><option value="server">Server GC</option></select></label>
          <CheckOption label={t('Desactivar telemetría de .NET CLI')} checked={dotnet.telemetryOptOut} onChange={value => update('dotnetRuntime', { ...dotnet, telemetryOptOut: value })} description={t('Establece DOTNET_CLI_TELEMETRY_OPTOUT durante la compilación y en la imagen final. No desactiva la telemetría propia de la aplicación.')}/>
        </>}
      </>}
    </div>
  </details>
}
