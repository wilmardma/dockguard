export type Platform = 'java' | 'dotnet'
export type JavaDistribution = 'corretto' | 'temurin' | 'openjdk'
export type OperatingSystem = 'alpine' | 'ubuntu'

export interface JavaOptions {
  distribution: JavaDistribution
  user: string
  group: string
  uid: string
  gid: string
  timezone: string
  profile: string
  maxRam: string
  initialRam: string
  g1: boolean
  gcPause: string
  deduplicateStrings: boolean
  exitOnOom: boolean
  nativeAccess: boolean
  upgradePackages: boolean
  removePrivilegeTools: boolean
  jlink: boolean
  moduleMode: 'manual' | 'jdeps'
  modules: string
  extraModules: string
  ignoreMissingDeps: boolean
  locales: string
  keepJcmd: boolean
  removeExtraLaunchers: boolean
}

export const defaultJavaOptions: JavaOptions = {
  distribution: 'corretto',
  user: 'gateway', group: 'gateway', uid: '10001', gid: '10001',
  timezone: 'America/Costa_Rica', profile: 'prod', maxRam: '75', initialRam: '',
  g1: false, gcPause: '200', deduplicateStrings: false, exitOnOom: true, nativeAccess: false,
  upgradePackages: false, removePrivilegeTools: false, jlink: false,
  moduleMode: 'jdeps',
  modules: 'java.base,java.logging,java.naming,java.management,java.instrument,java.sql,java.desktop,java.xml,java.security.jgss,jdk.crypto.ec,jdk.unsupported,jdk.localedata',
  extraModules: 'jdk.crypto.ec,jdk.naming.dns,jdk.unsupported,jdk.localedata',
  ignoreMissingDeps: false, locales: '', keepJcmd: false, removeExtraLaunchers: false,
}

export function recommendedJavaOptions(options: JavaOptions): JavaOptions {
  return {
    ...options,
    user: 'gateway', group: 'gateway', uid: '10001', gid: '10001',
    timezone: 'America/Costa_Rica', profile: 'prod', maxRam: '75', initialRam: '50',
    g1: true, gcPause: '200', deduplicateStrings: true, exitOnOom: true, nativeAccess: true,
    upgradePackages: true, removePrivilegeTools: true, jlink: true,
    moduleMode: 'jdeps', extraModules: 'jdk.crypto.ec,jdk.naming.dns,jdk.unsupported,jdk.localedata',
    ignoreMissingDeps: true, locales: 'en,es', keepJcmd: true, removeExtraLaunchers: true,
  }
}

export interface DotnetOptions {
  user: string
  group: string
  uid: string
  gid: string
  timezone: string
  environment: string
  gcMode: 'default' | 'workstation' | 'server'
  telemetryOptOut: boolean
  frameworkDependent: boolean
  upgradePackages: boolean
  removePrivilegeTools: boolean
  removeNetworkTools: boolean
  removeSetId: boolean
}

export const defaultDotnetOptions: DotnetOptions = {
  user: 'gateway', group: 'gateway', uid: '10001', gid: '10001',
  timezone: '', environment: '', gcMode: 'default', telemetryOptOut: false,
  frameworkDependent: false, upgradePackages: false, removePrivilegeTools: false,
  removeNetworkTools: false, removeSetId: false,
}

export function recommendedDotnetOptions(): DotnetOptions {
  return {
    ...defaultDotnetOptions,
    timezone: 'America/Costa_Rica', environment: 'Production', gcMode: 'workstation',
    telemetryOptOut: true, frameworkDependent: true, upgradePackages: true,
    removePrivilegeTools: true, removeNetworkTools: true, removeSetId: true,
  }
}

export interface GeneratorOptions {
  platform: Platform
  appName: string
  sourcePath: string
  assembly: string
  version: string
  port: string
  os?: OperatingSystem
  osVersion?: string
  hardened?: boolean
  showVersions?: boolean
  language?: 'es' | 'en'
  javaOptions?: JavaOptions
  dotnetOptions?: DotnetOptions
  dotnetFiles?: { files: string[]; restoreFiles: string[] }
  dhiOptions?: DhiOptions
}

type JavaRuntime = Pick<JavaOptions, 'maxRam' | 'initialRam' | 'g1' | 'gcPause' | 'deduplicateStrings' | 'exitOnOom' | 'nativeAccess'>
type DotnetRuntime = Pick<DotnetOptions, 'gcMode' | 'telemetryOptOut'>
export interface DhiOptions {
  uid: string
  gid: string
  timezone: string
  profile: string
  environment: string
  authors: string
  description: string
  imageVersion: string
  source: string
  javaRuntimeEnabled: boolean
  javaRuntime: JavaRuntime
  dotnetRuntimeEnabled: boolean
  dotnetRuntime: DotnetRuntime
}

export const defaultDhiOptions: DhiOptions = {
  uid: '', gid: '', timezone: '', profile: 'prod', environment: 'Production',
  authors: '', description: '', imageVersion: '', source: '',
  javaRuntimeEnabled: false, javaRuntime: { maxRam: '75', initialRam: '', g1: false, gcPause: '200', deduplicateStrings: false, exitOnOom: true, nativeAccess: false },
  dotnetRuntimeEnabled: false, dotnetRuntime: { gcMode: 'default', telemetryOptOut: false },
}

function validateIdentity(config: Pick<JavaOptions, 'user' | 'group' | 'uid' | 'gid' | 'timezone'>): void {
  if (![config.user, config.group].every(name => /^[a-z_][a-z0-9_-]{0,30}$/.test(name) && name !== 'root')) {
    throw new Error('El usuario y grupo deben ser nombres válidos distintos de root.')
  }
  if (![config.uid, config.gid].every(id => /^[1-9]\d{0,8}$/.test(id))) {
    throw new Error('UID y GID deben ser enteros entre 1 y 999999999.')
  }
  if (config.timezone && !/^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(config.timezone)) {
    throw new Error('Indica una zona horaria IANA válida, por ejemplo America/Costa_Rica.')
  }
}

function validPercentage(value: string): boolean {
  return /^(?:\d{1,3})(?:\.\d{1,2})?$/.test(value) && Number(value) > 0 && Number(value) <= 100
}

function javaRuntimeFlags(config: JavaRuntime): string[] {
  if (!validPercentage(config.maxRam) || (config.initialRam !== '' && !validPercentage(config.initialRam))) {
    throw new Error('Los porcentajes de memoria deben ser mayores que 0 y como máximo 100.')
  }
  if (config.initialRam && Number(config.initialRam) > Number(config.maxRam)) throw new Error('La memoria inicial no puede superar la memoria máxima.')
  if (config.deduplicateStrings && !config.g1) throw new Error('La deduplicación de cadenas requiere G1.')
  if (config.g1 && !/^[1-9]\d{0,6}$/.test(config.gcPause)) throw new Error('El objetivo de pausa debe ser un entero entre 1 y 9999999 ms.')
  return [
    `-XX:MaxRAMPercentage=${config.maxRam}`,
    ...(config.initialRam ? [`-XX:InitialRAMPercentage=${config.initialRam}`] : []),
    ...(config.g1 ? ['-XX:+UseG1GC', `-XX:MaxGCPauseMillis=${config.gcPause}`] : []),
    ...(config.deduplicateStrings ? ['-XX:+UseStringDeduplication'] : []),
    ...(config.exitOnOom ? ['-XX:+ExitOnOutOfMemoryError'] : []),
    ...(config.nativeAccess ? ['--enable-native-access=ALL-UNNAMED'] : []),
  ]
}

function dhiConfiguration(config: DhiOptions, appName: string) {
  if ((config.uid || config.gid) && ![config.uid, config.gid].every(id => /^[1-9]\d{0,8}$/.test(id))) {
    throw new Error('Para DHI indica UID y GID numéricos distintos de cero, o deja ambos vacíos.')
  }
  if (config.timezone && !/^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(config.timezone)) {
    throw new Error('Indica una zona horaria IANA válida, por ejemplo America/Costa_Rica.')
  }
  const labels = [
    ['org.opencontainers.image.title', appName],
    ['org.opencontainers.image.authors', config.authors],
    ['org.opencontainers.image.description', config.description],
    ['org.opencontainers.image.version', config.imageVersion],
    ['org.opencontainers.image.source', config.source],
  ].filter(([, value]) => value)
  if (labels.some(([, value]) => Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character === '$' || character === '\\'))) {
    throw new Error('Las etiquetas OCI no admiten caracteres de control, $ ni barra invertida.')
  }
  return {
    labels: labels.map(([key, value]) => `LABEL ${key}=${JSON.stringify(value)}`).join('\n'),
    chown: config.uid ? ` --chown=${config.uid}:${config.gid}` : '',
    user: config.uid ? `USER ${config.uid}:${config.gid}\n` : '',
    timezone: config.timezone ? `ENV TZ=${config.timezone}\n` : '',
  }
}

export function generateDockerfile(options: GeneratorOptions): string {
  const { platform, appName, sourcePath, assembly, version, port } = options
  const text = (spanish: string, english: string) => options.language === 'en' ? english : spanish
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(appName)) throw new Error('El nombre debe usar minúsculas, números o guiones y comenzar con una letra.')
  if (!/^(?:[A-Za-z0-9_. -]+\/)*[A-Za-z0-9_. -]+$/.test(sourcePath) || sourcePath.split('/').some(part => part === '.' || part === '..')) {
    throw new Error('Usa una ruta relativa válida, sin segmentos . o ...')
  }
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('El puerto debe estar entre 1 y 65535.')

  if (platform === 'java') {
    if (!sourcePath.endsWith('.jar')) throw new Error('La ruta Java debe terminar en .jar.')
    if (!['21', '25'].includes(version)) throw new Error('Versión Java no admitida.')
    const config = options.javaOptions ?? defaultJavaOptions
    if (!['corretto', 'temurin', 'openjdk'].includes(config.distribution)) throw new Error('Distribución Java no admitida.')
    const os = options.os ?? 'alpine'
    const osVersion = options.osVersion ?? (config.distribution === 'openjdk' ? '3.25' : '3.22')
    if (os !== 'alpine' && os !== 'ubuntu') throw new Error('Sistema operativo no admitido.')
    if (os === 'ubuntu' && (osVersion !== '24.04' || config.distribution !== 'temurin')) {
      throw new Error('Ubuntu 24.04 requiere la distribución Eclipse Temurin.')
    }
    if (os === 'alpine' && (!/^3\.(?:2[2-9]|[3-9]\d)$/.test(osVersion)
      || (config.distribution === 'openjdk' && Number(osVersion.split('.')[1]) < 23))) {
      throw new Error('Versión de Alpine no admitida para la distribución seleccionada.')
    }
    if (options.hardened) {
      if (config.distribution !== 'corretto' || os !== 'alpine' || osVersion !== '3.24') {
        throw new Error('DHI para Java requiere Amazon Corretto y Alpine 3.24.')
      }
      if (Number(port) < 1024) throw new Error('Para DHI selecciona un puerto no privilegiado (1024 o superior).')
      const dhi = options.dhiOptions ?? defaultDhiOptions
      if (dhi.profile && !/^[A-Za-z0-9_.-]+(?:,[A-Za-z0-9_.-]+)*$/.test(dhi.profile)) throw new Error('Los perfiles Spring deben estar separados por comas y no contener espacios.')
      const settings = dhiConfiguration(dhi, appName)
      const flags = dhi.javaRuntimeEnabled ? `ENV JAVA_TOOL_OPTIONS="${javaRuntimeFlags(dhi.javaRuntime).join(' ')}"\n` : ''
      return `# ${text('Docker Hardened Images: requiere autenticación con docker login dhi.io.', 'Docker Hardened Images: requires authentication with docker login dhi.io.')}
# ${text('La imagen de ejecución no contiene shell ni gestor de paquetes.', 'The runtime image contains no shell or package manager.')}
FROM dhi.io/amazoncorretto:${version}-alpine3.24
${settings.labels}
WORKDIR /app
COPY --chmod=0444${settings.chown} ${JSON.stringify([sourcePath, 'app.jar'])}
${settings.user}${settings.timezone}${dhi.profile ? `ENV SPRING_PROFILES_ACTIVE=${dhi.profile}\n` : ''}ENV SERVER_PORT=${port}
${flags}\
EXPOSE ${port}
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
`
    }
    validateIdentity(config)
    if (config.profile && !/^[A-Za-z0-9_.-]+(?:,[A-Za-z0-9_.-]+)*$/.test(config.profile)) {
      throw new Error('Los perfiles Spring deben estar separados por comas y no contener espacios.')
    }
    const jvmFlags = javaRuntimeFlags(config)
    const moduleInput = config.moduleMode === 'jdeps' ? config.extraModules : config.modules
    const modules = moduleInput.trim() ? moduleInput.split(',').map(module => module.trim()) : []
    if (config.jlink && ((config.moduleMode === 'manual' && modules.length === 0)
      || !modules.every(module => /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)*$/.test(module)))) {
      throw new Error('Indica módulos Java válidos separados por comas.')
    }
    const locales = config.locales ? config.locales.split(',').map(locale => locale.trim()) : []
    if (config.jlink && !locales.every(locale => /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))) {
      throw new Error('Indica locales válidos separados por comas, por ejemplo en,es o es-CR.')
    }
    if (config.jlink && config.keepJcmd && !modules.includes('jdk.jcmd')) modules.push('jdk.jcmd')
    if (config.jlink && locales.length && !modules.includes('jdk.localedata')) modules.push('jdk.localedata')
    const base = os === 'ubuntu'
      ? `eclipse-temurin:${version}-jdk-noble`
      : config.distribution === 'openjdk'
        ? `alpine:${osVersion}`
        : config.distribution === 'temurin'
          ? `eclipse-temurin:${version}-jdk-alpine-${osVersion}`
          : `amazoncorretto:${version}-alpine${options.osVersion || config.jlink ? osVersion : ''}`
    const jlinkOptions = `--strip-debug --no-man-pages --no-header-files \\
    --compress=${version === '21' ? '2' : 'zip-6'}${locales.length ? ` --include-locales=${locales.join(',')}` : ''} --output /opt/jre`
    const trimLaunchers = config.removeExtraLaunchers
      ? ` \\\n    && find /opt/jre/bin -type f ! -name java${config.keepJcmd ? ' ! -name jcmd' : ''} -delete`
      : ''
    const detectedModules = modules.length ? `"\${MODULES:+\${MODULES},}${modules.join(',')}"` : '"${MODULES}"'
    const moduleSelection = config.moduleMode === 'jdeps'
      ? `WORKDIR /build
COPY ${JSON.stringify([sourcePath, 'app.jar'])}
RUN mkdir app && unzip -q app.jar -d app \\
    && test -d app/BOOT-INF/classes \\
    && MODULES="$(jdeps ${config.ignoreMissingDeps ? '--ignore-missing-deps ' : ''}-q --recursive --multi-release ${version} \\
        --print-module-deps --class-path 'app/BOOT-INF/lib/*' app/BOOT-INF/classes)" \\
    && echo "${text('Módulos detectados:', 'Detected modules:')} \${MODULES}" \\
    && test -n ${detectedModules} \\
    && jlink --add-modules ${detectedModules} \\
    ${jlinkOptions}${trimLaunchers}`
      : `RUN jlink --add-modules ${modules.join(',')} \\
    ${jlinkOptions}${trimLaunchers}`
    const builderPackages = os === 'ubuntu'
      ? 'apt-get update && apt-get install -y --no-install-recommends binutils unzip && rm -rf /var/lib/apt/lists/*'
      : `apk add --no-cache binutils${config.distribution === 'openjdk' ? ` openjdk${version}-jdk openjdk${version}-jmods` : ''}`
    const builder = config.jlink ? `# ${text('Selecciona y prueba los módulos con tu aplicación y sus dependencias.', 'Select and test modules with your application and its dependencies.')}
FROM ${base} AS jre-builder
RUN ${builderPackages}
${moduleSelection}

` : ''
    const runtime = config.jlink ? `${os}:${osVersion}` : base
    const packages = `ca-certificates tzdata${config.jlink ? ' libstdc++ zlib' : config.distribution === 'openjdk' ? ` openjdk${version}-jre` : ''}`
    const setup = os === 'ubuntu' ? [
      'apt-get update',
      ...(config.upgradePackages ? ['DEBIAN_FRONTEND=noninteractive apt-get upgrade -y'] : []),
      `DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates tzdata${config.jlink ? ' libstdc++6 zlib1g' : ''}`,
      'rm -rf /var/lib/apt/lists/*',
      `groupadd -g ${config.gid} ${config.group}`,
      `useradd -M -u ${config.uid} -g ${config.group} -s /usr/sbin/nologin ${config.user}`,
      ...(config.timezone ? [`test -f /usr/share/zoneinfo/${config.timezone}`, `ln -snf /usr/share/zoneinfo/${config.timezone} /etc/localtime`] : []),
      ...(config.removePrivilegeTools ? ['rm -f /bin/su /bin/login /usr/bin/passwd /usr/bin/mkpasswd /usr/bin/cryptpw'] : []),
    ] : [
      ...(config.upgradePackages ? ['apk upgrade --no-cache'] : []),
      `apk add --no-cache ${packages}`,
      `addgroup -S -g ${config.gid} ${config.group}`,
      `adduser -S -D -H -u ${config.uid} -G ${config.group} ${config.user}`,
      ...(config.timezone ? [`test -f /usr/share/zoneinfo/${config.timezone}`, `ln -snf /usr/share/zoneinfo/${config.timezone} /etc/localtime`] : []),
      ...(config.removePrivilegeTools ? ['rm -f /bin/su /bin/login /usr/bin/passwd /usr/bin/mkpasswd /usr/bin/cryptpw'] : []),
    ]
    const env = [
      ...(config.jlink ? ['ENV JAVA_HOME=/opt/jre', 'ENV PATH="${JAVA_HOME}/bin:${PATH}"'] : []),
      ...(config.timezone ? [`ENV TZ=${config.timezone}`] : []),
      ...(config.profile ? [`ENV SPRING_PROFILES_ACTIVE=${config.profile}`] : []),
      `ENV SERVER_PORT=${port}`,
      ...(jvmFlags.length ? [`ENV JAVA_TOOL_OPTIONS="${jvmFlags.join(' ')}"`] : []),
    ].join('\n')
    return `# ${text('Spring Boot: compila el JAR antes de construir la imagen.', 'Spring Boot: compile the JAR before building the image.')}
# ${text('Fija la imagen por digest y actualízala tras verificarla.', 'Pin the image by digest and update it after verification.')}
${builder}FROM ${runtime}${config.jlink ? ' AS runtime' : ''}
LABEL org.opencontainers.image.title="${appName}"

RUN ${setup.join(' \\\n    && ')}
${config.jlink ? '\nCOPY --from=jre-builder /opt/jre /opt/jre\n' : ''}

WORKDIR /app
COPY --chown=${config.uid}:${config.gid} ${JSON.stringify([sourcePath, 'app.jar'])}

USER ${config.uid}:${config.gid}
EXPOSE ${port}
${env}${options.showVersions !== false ? `
RUN printf '${os === 'alpine' ? text('Versión Alpine:', 'Alpine version:') : text('Versión Ubuntu:', 'Ubuntu version:')} ' && cat ${os === 'alpine' ? '/etc/alpine-release' : '/etc/os-release'} \\
    && printf '${text('Versión Java:', 'Java version:')}\\n' && java -version 2>&1` : ''}
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
`
  }
  if (!sourcePath.endsWith('.csproj')) throw new Error('La ruta .NET debe terminar en .csproj.')
  if (!/^[A-Za-z0-9_.-]+\.dll$/.test(assembly)) throw new Error('Indica el nombre del ensamblado .dll sin una ruta.')
  if (!['8.0', '9.0', '10.0'].includes(version)) throw new Error('Versión .NET no admitida.')
  const projectFiles = options.dotnetFiles
  if (projectFiles) {
    const validPath = (path: string) => path.length > 0 && !path.startsWith('/') && !/[\\*?[$]/.test(path)
      && !Array.from(path).some(character => character.charCodeAt(0) < 32)
      && path.split('/').every(part => part !== '' && part !== '.' && part !== '..')
    if (projectFiles.files.length > 3000 || !projectFiles.files.length || !projectFiles.files.every(validPath)
      || !projectFiles.restoreFiles.every(path => validPath(path) && projectFiles.files.includes(path))
      || !projectFiles.restoreFiles.includes(sourcePath)) {
      throw new Error('Los archivos seleccionados no son válidos o superan el límite de 3000; verifica el proyecto principal y sus rutas.')
    }
  }
  if (options.os && options.os !== 'alpine' && options.os !== 'ubuntu') throw new Error('Sistema operativo no admitido.')
  if (options.os === 'ubuntu' && options.osVersion !== '24.04') throw new Error('Versión de Ubuntu no admitida.')
  if (options.os === 'alpine' && !/^3\.(?:2[2-9]|[3-9]\d)$/.test(options.osVersion ?? '')) throw new Error('Versión de Alpine no admitida.')
  const config = options.dotnetOptions ?? defaultDotnetOptions
  if (!options.hardened) {
    validateIdentity(config)
    if (config.environment && !/^[A-Za-z0-9_-]+$/.test(config.environment)) throw new Error('Indica un entorno .NET válido sin espacios.')
    if (!['default', 'workstation', 'server'].includes(config.gcMode)) throw new Error('Modo de GC .NET no admitido.')
  }
  const suffix = options.os === 'ubuntu' ? '-noble' : options.os === 'alpine' ? `-alpine${options.osVersion}` : ''
  const alpine = options.os === 'alpine'
  const setup = alpine ? [
    ...(config.upgradePackages ? ['apk upgrade --no-cache'] : []),
    'apk add --no-cache icu-libs icu-data-full tzdata ca-certificates',
    `addgroup -S -g ${config.gid} ${config.group}`,
    `adduser -S -D -H -u ${config.uid} -G ${config.group} -s /sbin/nologin ${config.user}`,
  ] : [
    ...(config.upgradePackages || config.timezone ? [
      'apt-get update',
      ...(config.upgradePackages ? ['DEBIAN_FRONTEND=noninteractive apt-get upgrade -y'] : []),
      ...(config.timezone ? ['DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends tzdata ca-certificates'] : []),
      'rm -rf /var/lib/apt/lists/*',
    ] : []),
    `groupadd -g ${config.gid} ${config.group}`,
    `useradd -M -u ${config.uid} -g ${config.group} -s /usr/sbin/nologin ${config.user}`,
  ]
  if (config.timezone) {
    setup.push(`test -f /usr/share/zoneinfo/${config.timezone}`, `ln -snf /usr/share/zoneinfo/${config.timezone} /etc/localtime`)
  }
  if (config.removePrivilegeTools) setup.push('rm -f /bin/su /bin/login /usr/bin/passwd /usr/bin/mkpasswd /usr/bin/cryptpw')
  if (config.removeNetworkTools) setup.push('rm -f /usr/bin/wget /usr/bin/nc /usr/bin/traceroute /usr/bin/traceroute6 /usr/bin/whois /usr/bin/udhcpc6')
  if (config.removeSetId) setup.push('find / -xdev -perm /6000 -type f -exec chmod a-s {} +')
  const env = [
    ...(alpine ? ['ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false'] : []),
    ...(config.timezone ? [`ENV TZ=${config.timezone}`] : []),
    ...(config.environment ? [`ENV ASPNETCORE_ENVIRONMENT=${config.environment}`] : []),
    ...(config.telemetryOptOut ? ['ENV DOTNET_CLI_TELEMETRY_OPTOUT=1'] : []),
    ...(config.gcMode !== 'default' ? [`ENV DOTNET_gcServer=${config.gcMode === 'server' ? '1' : '0'}`] : []),
    `ENV ASPNETCORE_HTTP_PORTS=${port}`,
  ].join('\n')
  function copies(files: string[]): string {
    const groups = new Map<string, string[]>()
    for (const file of files) {
      const directory = file.includes('/') ? `${file.slice(0, file.lastIndexOf('/'))}/` : './'
      groups.set(directory, [...(groups.get(directory) ?? []), file])
    }
    return [...groups].map(([directory, paths]) => `COPY ${JSON.stringify([...paths, directory])}`).join('\n')
  }
  const buildCommands = projectFiles
    ? `${copies(projectFiles.restoreFiles)}
RUN dotnet restore ${JSON.stringify(sourcePath)}
${copies(projectFiles.files.filter(file => !projectFiles.restoreFiles.includes(file)))}
RUN dotnet publish ${JSON.stringify(sourcePath)} -c Release -o /out --no-restore${config.frameworkDependent || options.hardened ? ' --no-self-contained' : ''} /p:UseAppHost=false`
    : `COPY . .
${config.telemetryOptOut || options.hardened ? 'ENV DOTNET_CLI_TELEMETRY_OPTOUT=1\n' : ''}\
RUN dotnet restore ${JSON.stringify(sourcePath)} \\
    && dotnet publish ${JSON.stringify(sourcePath)} -c Release -o /out --no-restore${config.frameworkDependent || options.hardened ? ' --no-self-contained' : ''} /p:UseAppHost=false`
  if (options.hardened) {
    if (version !== '10.0' || options.os !== 'alpine' || options.osVersion !== '3.24') {
      throw new Error('DHI para .NET requiere .NET 10 y Alpine 3.24.')
    }
    if (Number(port) < 1024) throw new Error('Para DHI selecciona un puerto no privilegiado (1024 o superior).')
    const dhi = options.dhiOptions ?? defaultDhiOptions
    if (dhi.environment && !/^[A-Za-z0-9_-]+$/.test(dhi.environment)) throw new Error('Indica un entorno .NET válido sin espacios.')
    if (dhi.dotnetRuntimeEnabled && !['default', 'workstation', 'server'].includes(dhi.dotnetRuntime.gcMode)) throw new Error('Modo de GC .NET no admitido.')
    const settings = dhiConfiguration(dhi, appName)
    const runtimeEnv = dhi.dotnetRuntimeEnabled
      ? `${dhi.dotnetRuntime.telemetryOptOut ? 'ENV DOTNET_CLI_TELEMETRY_OPTOUT=1\n' : ''}${dhi.dotnetRuntime.gcMode !== 'default' ? `ENV DOTNET_gcServer=${dhi.dotnetRuntime.gcMode === 'server' ? '1' : '0'}\n` : ''}`
      : ''
    return `# ${text('Docker Hardened Images: requiere autenticación con docker login dhi.io.', 'Docker Hardened Images: requires authentication with docker login dhi.io.')}
FROM dhi.io/dotnet:10.0-sdk-alpine3.24 AS build
WORKDIR /src
${projectFiles ? 'ENV DOTNET_CLI_TELEMETRY_OPTOUT=1\n' : ''}${buildCommands}

FROM dhi.io/aspnetcore:10.0-alpine3.24 AS runtime
${settings.labels}
WORKDIR /app
COPY --from=build${settings.chown} /out/ ./
${settings.user}${settings.timezone}${dhi.environment ? `ENV ASPNETCORE_ENVIRONMENT=${dhi.environment}\n` : ''}ENV ASPNETCORE_HTTP_PORTS=${port}
${runtimeEnv}\
EXPOSE ${port}
ENTRYPOINT ${JSON.stringify(['dotnet', assembly])}
`
  }
  return `# ${text('Compila desde el contexto del proyecto.', 'Build from the project context.')}
# ${text('Fija las imágenes por digest y actualízalas tras verificarlas.', 'Pin the images by digest and update them after verification.')}
FROM mcr.microsoft.com/dotnet/sdk:${version}${suffix} AS build
WORKDIR /src
${projectFiles && config.telemetryOptOut ? 'ENV DOTNET_CLI_TELEMETRY_OPTOUT=1\n' : ''}${buildCommands}

FROM mcr.microsoft.com/dotnet/aspnet:${version}${suffix} AS runtime
LABEL org.opencontainers.image.title="${appName}"
RUN ${setup.join(' \\\n    && ')}
WORKDIR /app
COPY --from=build --chown=${config.uid}:${config.gid} /out/ ./
USER ${config.uid}:${config.gid}
${env}
EXPOSE ${port}
${options.showVersions !== false ? `RUN printf '${alpine ? text('Versión Alpine:', 'Alpine version:') : text('Versión del sistema:', 'System version:')} ' && cat ${alpine ? '/etc/alpine-release' : '/etc/os-release'} \\
    && printf '${text('Runtimes .NET instalados:', 'Installed .NET runtimes:')}\\n' && dotnet --list-runtimes\n` : ''}\
ENTRYPOINT ${JSON.stringify(['dotnet', assembly])}
`
}
