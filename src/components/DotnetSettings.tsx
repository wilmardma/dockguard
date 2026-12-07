import { useI18n } from '../i18n.ts'
import { ChevronDown } from 'lucide-react'
import type { DotnetOptions } from '../lib/generator'
import { CheckOption, TimezoneField } from './SettingsControls'

interface Props {
  options: DotnetOptions
  onChange: (options: DotnetOptions) => void
}

export function DotnetSettings({ options, onChange }: Props) {
  const t = useI18n()
  function update<K extends keyof DotnetOptions>(key: K, value: DotnetOptions[K]) {
    onChange({ ...options, [key]: value })
  }

  return <details className="java-settings">
    <summary>{t("Opciones avanzadas de .NET")} <span>{t("Seguridad y runtime")}</span></summary>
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
      <label className="field"><span>{t("Entorno ASP.NET Core")}</span><input placeholder={t("Usar el valor predeterminado")} value={options.environment} onChange={e => update('environment', e.target.value)}/><small>{t("Por ejemplo, Production; puede sobrescribirse al iniciar el contenedor.")}</small></label>
      <h3>{t("Publicación y runtime")}</h3>
      <label className="field"><span>{t("Recolector de basura")}</span><div className="select-wrap"><select value={options.gcMode} onChange={e => { if (e.target.value === 'default' || e.target.value === 'workstation' || e.target.value === 'server') update('gcMode', e.target.value) }}><option value="default">{t("Configuración de la aplicación")}</option><option value="workstation">Workstation GC</option><option value="server">Server GC</option></select><ChevronDown size={15}/></div><small>{t("Comprueba el consumo de memoria y el rendimiento de tu aplicación.")}</small></label>
      <CheckOption label={t("Publicar dependiente del runtime")} checked={options.frameworkDependent} onChange={value => update('frameworkDependent', value)} description={t("Publica con --no-self-contained y utiliza el runtime de la imagen. El proyecto debe ser compatible con esa versión y arquitectura.")}/>
      <CheckOption label={t("Desactivar telemetría de .NET CLI")} checked={options.telemetryOptOut} onChange={value => update('telemetryOptOut', value)} description={t("Establece DOTNET_CLI_TELEMETRY_OPTOUT durante la compilación y en la imagen final. No desactiva la telemetría propia de la aplicación.")}/>
      <h3>{t("Imagen y superficie")}</h3>
      <CheckOption label={t("Actualizar paquetes durante la construcción")} checked={options.upgradePackages} onChange={value => update('upgradePackages', value)} description={t("Actualiza paquetes del sistema durante la construcción. Las versiones pueden cambiar entre builds; escanea la imagen resultante.")}/>
      <CheckOption label={t("Eliminar herramientas de cambio de usuario")} checked={options.removePrivilegeTools} onChange={value => update('removePrivilegeTools', value)} description={t("Elimina su, login y herramientas de contraseña cuando existan. Puede dificultar diagnósticos y no sustituye un usuario no root.")}/>
      <CheckOption label={t("Eliminar accesos directos a herramientas de red")} checked={options.removeNetworkTools} onChange={value => update('removeNetworkTools', value)} description={t("Elimina los ejecutables o accesos directos habituales de wget, nc, traceroute y whois. No bloquea el acceso a la red ni elimina las funciones de BusyBox.")}/>
      <CheckOption label={t("Eliminar bits setuid y setgid")} checked={options.removeSetId} onChange={value => update('removeSetId', value)} description={t("Retira los bits setuid y setgid de archivos regulares del sistema de archivos de la imagen. Puede afectar utilidades que dependan de ellos.")}/>
    </div>
  </details>
}
