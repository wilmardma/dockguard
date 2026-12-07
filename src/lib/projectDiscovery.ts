export interface DotnetProject {
  path: string
  directory: string
  assembly: string
  isTest: boolean
  isApp: boolean
  references: string[]
  unresolved: string[]
}

export interface ProjectFolder {
  projects: DotnetProject[]
  files: string[]
  omittedSecrets: string[]
}

export function resolveReference(projectPath: string, reference: string): string | null {
  if (!reference || /[$*?]/.test(reference) || reference.startsWith('/') || /^[A-Za-z]:/.test(reference)) return null
  const parts = projectPath.split('/').slice(0, -1)
  for (const part of reference.replaceAll('\\', '/').split('/')) {
    if (part === '..') {
      if (!parts.length) return null
      parts.pop()
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

export function parseProject(path: string, text: string): DotnetProject {
  const xml = new DOMParser().parseFromString(text, 'application/xml')
  if (xml.querySelector('parsererror')) throw new Error(`El proyecto ${path} no contiene XML válido.`)
  const elements = Array.from(xml.getElementsByTagName('*'))
  const getText = (name: string) => elements.find(element => element.localName === name)?.textContent?.trim() ?? ''
  const references: string[] = []
  const unresolved: string[] = []
  for (const element of elements.filter(item => item.localName === 'ProjectReference')) {
    const include = element.getAttribute('Include')
    if (!include) { unresolved.push('ProjectReference sin Include explícito'); continue }
    const resolved = resolveReference(path, include)
    if (resolved) references.push(resolved)
    else unresolved.push(include)
  }
  const sdk = xml.documentElement.getAttribute('Sdk') ?? ''
  const packageNames = elements.filter(element => element.localName === 'PackageReference').map(element => element.getAttribute('Include') ?? '')
  const fileName = path.split('/').at(-1) ?? ''
  const name = fileName.slice(0, -7)
  const assembly = getText('AssemblyName')
  return {
    path, directory: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '',
    assembly: /^[A-Za-z0-9_.-]+$/.test(assembly) ? `${assembly}.dll` : `${name}.dll`,
    isTest: /test/i.test(path) || getText('IsTestProject').toLowerCase() === 'true'
      || packageNames.some(name => /^(Microsoft\.NET\.Test\.Sdk|xunit|nunit|MSTest\.TestFramework)$/i.test(name)),
    isApp: /Microsoft\.NET\.Sdk\.Web/i.test(sdk) || /^exe$/i.test(getText('OutputType')),
    references, unresolved,
  }
}

export async function inspectProjectFolder(files: File[]): Promise<ProjectFolder> {
  if (files.length > 20000) throw new Error('La carpeta supera el límite de 20 000 archivos.')
  const entries = files.map(file => ({ file, path: file.webkitRelativePath.split('/').slice(1).join('/') }))
    .filter(({ path }) => path && !path.split('/').some(part => ['.git', 'bin', 'obj', 'node_modules'].includes(part.toLowerCase())))
  const projectFiles = entries.filter(({ path }) => path.toLowerCase().endsWith('.csproj'))
  if (!projectFiles.length) throw new Error('No se encontraron archivos .csproj en la carpeta seleccionada.')
  if (projectFiles.length > 200) throw new Error('La carpeta supera el límite de 200 proyectos.')
  const projects = await Promise.all(projectFiles.map(async ({ file, path }) => {
    if (file.size > 500000) throw new Error(`El proyecto ${path} supera el límite de 500 KB.`)
    return parseProject(path, await file.text())
  }))
  const dirs = projects.map(project => project.directory)
  if (new Set(dirs).size !== dirs.length) throw new Error('Hay varios archivos .csproj en un mismo directorio; selecciona proyectos con directorios separados.')
  const omittedSecrets = entries.map(({ path }) => path).filter(path => /(^|\/)(?:\.env(?:\..*)?|[^/]+\.(?:pem|pfx|p12|key))$/i.test(path))
  const paths = entries.map(({ path }) => path).filter(path => !omittedSecrets.includes(path) && !/(^|\/)Dockerfile(?:\..*)?$/i.test(path))
  return { projects, files: paths, omittedSecrets }
}

export function selectDependencies(projects: DotnetProject[], requested: string[]): { selected: string[]; missing: string[] } {
  const byPath = new Map(projects.map(project => [project.path, project]))
  const selected = new Set<string>()
  const missing = new Set<string>()
  function visit(path: string) {
    const project = byPath.get(path)
    if (!project) { missing.add(path); return }
    if (selected.has(project.path)) return
    selected.add(project.path)
    project.unresolved.forEach(reference => missing.add(`${project.path}: ${reference}`))
    project.references.forEach(visit)
  }
  requested.forEach(visit)
  return { selected: [...selected], missing: [...missing] }
}

export function selectedProjectFiles(folder: ProjectFolder, selected: string[]): { files: string[]; restoreFiles: string[] } {
  const selectedPaths = new Set(selected)
  const projects = [...folder.projects].sort((a, b) => b.directory.length - a.directory.length)
  const files = folder.files.filter(path => {
    const project = projects.find(item => !item.directory || path.startsWith(`${item.directory}/`))
    if (project) return selectedPaths.has(project.path)
    return /(^|\/)(?:global\.json|nuget\.config|directory\.build\.(?:props|targets)|directory\.packages\.props|[^/]+\.(?:props|targets))$/i.test(path)
  })
  const restoreFiles = files.filter(path => /\.csproj$/i.test(path) || /(^|\/)(?:global\.json|nuget\.config|packages\.lock\.json|[^/]+\.(?:props|targets))$/i.test(path))
  return { files, restoreFiles }
}
