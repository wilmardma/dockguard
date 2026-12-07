import { defaultDotnetOptions, defaultJavaOptions, generateDockerfile, type GeneratorOptions } from './generator.ts'

export type SourceType = 'alpine' | 'os' | 'application' | 'unknown'
export type BaseContext = { image: string; options: GeneratorOptions; text: string }

export function prepareBaseRemediation(base: BaseContext, sources: SourceType[]) {
  const applicable = base.options.os === 'alpine' ? sources.includes('alpine') : base.options.os === 'ubuntu' && sources.includes('os')
  if (!applicable || base.options.hardened) return { text: base.text, status: 'manual' as const }

  const options: GeneratorOptions = base.options.platform === 'java'
    ? { ...base.options, javaOptions: { ...(base.options.javaOptions ?? defaultJavaOptions), upgradePackages: true } }
    : { ...base.options, dotnetOptions: { ...(base.options.dotnetOptions ?? defaultDotnetOptions), upgradePackages: true } }
  const text = generateDockerfile(options)
  return { text, status: text === base.text ? 'already' as const : 'added' as const }
}
