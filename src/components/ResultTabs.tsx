import { useId, type ReactNode } from 'react'

type Props<T extends string> = {
  label: string
  tabs: { id: T; label: string; count: number }[]
  value: T
  onChange: (value: T) => void
  children: ReactNode
}

export function ResultTabs<T extends string>({ label, tabs, value, onChange, children }: Props<T>) {
  const prefix = useId()
  return <>
    <div className="finding-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => <button key={tab.id} id={`${prefix}-${tab.id}`} type="button" role="tab" aria-selected={value === tab.id} aria-controls={`${prefix}-panel`} tabIndex={value === tab.id ? 0 : -1} className={value === tab.id ? 'selected' : ''} onClick={() => onChange(tab.id)} onKeyDown={e => {
        const next = e.key === 'ArrowRight' ? (index + 1) % tabs.length : e.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1
        if (next >= 0) { e.preventDefault(); onChange(tabs[next].id); document.getElementById(`${prefix}-${tabs[next].id}`)?.focus() }
      }}>{tab.label} <span>{tab.count}</span></button>)}
    </div>
    <div id={`${prefix}-panel`} role="tabpanel" aria-labelledby={`${prefix}-${value}`}>{children}</div>
  </>
}
