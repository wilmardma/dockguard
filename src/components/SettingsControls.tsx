import { useI18n } from '../i18n.ts'
import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'

interface CheckOptionProps {
  label: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

export function CheckOption({ label, description, checked, disabled, onChange }: CheckOptionProps) {
  const t = useI18n()
  const id = useId()
  const [open, setOpen] = useState(false)
  return <div className="check-option">
    <label className="check-field"><input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} aria-describedby={id}/><span>{label}</span></label>
    <span className="check-help" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={`${t("Información")}: ${label}`} aria-describedby={id} aria-expanded={open} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)} onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>?</button>
      <span className="check-tooltip" role="tooltip" id={id} hidden={!open}>{description}</span>
    </span>
  </div>
}

const timezones = typeof Intl.supportedValuesOf === 'function'
  ? Intl.supportedValuesOf('timeZone')
  : ['America/Mexico_City', 'America/Bogota', 'America/New_York', 'Europe/Madrid', 'Asia/Tokyo']

export function TimezoneField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useI18n()
  return <label className="field"><span>{t("Zona horaria")}</span><div className="select-wrap"><select value={value} onChange={e => onChange(e.target.value)}><option value="America/Costa_Rica">Costa Rica · America/Costa_Rica</option><option value="UTC">UTC</option><option value="">{t("No definir (usar la imagen)")}</option><optgroup label={t("Otras zonas horarias")}>{timezones.filter(zone => zone !== 'America/Costa_Rica' && zone !== 'UTC').map(zone => <option key={zone} value={zone}>{zone}</option>)}</optgroup></select><ChevronDown size={15}/></div><small>{t("La zona seleccionada debe existir en el tzdata de la imagen.")}</small></label>
}
