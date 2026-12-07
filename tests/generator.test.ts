import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { defaultDhiOptions, defaultDotnetOptions, defaultJavaOptions, generateDockerfile, recommendedDotnetOptions, recommendedJavaOptions, type GeneratorOptions } from '../src/lib/generator.ts'
import { resolveReference, selectDependencies, selectedProjectFiles, type DotnetProject } from '../src/lib/projectDiscovery.ts'
import { improvementAction, prepareImprovements, type Finding } from '../src/lib/dockerfileImprovements.ts'
import { prepareBaseRemediation } from '../src/lib/imageRemediation.ts'

const java: GeneratorOptions = { platform: 'java', appName: 'gateway', sourcePath: 'target/app.jar', assembly: 'App.dll', version: '25', port: '8080' }

test('la propuesta de imagen base agrupa actualizaciones Alpine sin alterar el builder', () => {
  const options: GeneratorOptions = { ...java, os: 'alpine', osVersion: '3.24', javaOptions: { ...defaultJavaOptions, jlink: true } }
  const original = generateDockerfile(options)
  const base = { image: 'alpine:3.24', options, text: original }
  const result = prepareBaseRemediation(base, ['alpine', 'alpine', 'application'])
  assert.equal(result.status, 'added')
  assert.equal(result.text.split('apk upgrade --no-cache').length - 1, 1)
  assert.equal(result.text.split('FROM alpine:3.24 AS runtime')[0], original.split('FROM alpine:3.24 AS runtime')[0])
  assert.match(result.text, /FROM alpine:3\.24 AS runtime[\s\S]*RUN apk upgrade --no-cache/)
  const already = prepareBaseRemediation({ ...base, options: { ...options, javaOptions: { ...defaultJavaOptions, jlink: true, upgradePackages: true } }, text: result.text }, ['alpine'])
  assert.equal(already.status, 'already')
  assert.equal(already.text, result.text)
})

test('la propuesta respeta Ubuntu, dependencias manuales y DHI', () => {
  const options: GeneratorOptions = { ...java, platform: 'dotnet', sourcePath: 'App.csproj', version: '10.0', os: 'ubuntu', osVersion: '24.04', dotnetOptions: defaultDotnetOptions }
  const base = { image: 'mcr.microsoft.com/dotnet/aspnet:10.0-noble', options, text: generateDockerfile(options) }
  const ubuntu = prepareBaseRemediation(base, ['os'])
  assert.equal(ubuntu.status, 'added')
  assert.match(ubuntu.text, /FROM mcr\.microsoft\.com\/dotnet\/aspnet:10\.0-noble AS runtime[\s\S]*apt-get upgrade -y/)
  const alpineOptions: GeneratorOptions = { ...options, os: 'alpine', osVersion: '3.24' }
  const alpine = prepareBaseRemediation({ image: 'mcr.microsoft.com/dotnet/aspnet:10.0-alpine3.24', options: alpineOptions, text: generateDockerfile(alpineOptions) }, ['alpine'])
  assert.equal(alpine.status, 'added')
  assert.match(alpine.text, /FROM mcr\.microsoft\.com\/dotnet\/aspnet:10\.0-alpine3\.24 AS runtime[\s\S]*apk upgrade --no-cache/)
  for (const sources of [['application'], ['unknown'], ['alpine']] as const) {
    const manual = prepareBaseRemediation(base, [...sources])
    assert.equal(manual.status, 'manual')
    assert.equal(manual.text, base.text)
  }
  const dhiOptions: GeneratorOptions = { ...options, os: 'alpine', osVersion: '3.24', hardened: true }
  const dhi = { image: 'dhi.io/aspnetcore:10.0-alpine3.24', options: dhiOptions, text: generateDockerfile(dhiOptions) }
  const result = prepareBaseRemediation(dhi, ['alpine'])
  assert.equal(result.status, 'manual')
  assert.equal(result.text, dhi.text)
  assert.doesNotMatch(result.text, /apk upgrade/)
})

test('las mejoras guiadas solo cambian la etapa o imagen seleccionada con valores válidos', () => {
  const content = 'FROM alpine:3.24 AS build\r\nUSER root\r\nFROM --platform=linux/amd64 alpine:3.24 AS runtime\r\nUSER root\r\n'
  const findings: Finding[] = [
    { status: 'bad', title: 'La etapa final usa root', detail: '', line: 4 },
    { status: 'warn', title: 'Imagen base sin digest', detail: '', line: 3 },
  ]
  const result = prepareImprovements(content, findings, [{ index: 0, value: '10001:10001' }, { index: 1, value: `sha256:${'a'.repeat(64)}` }])
  assert.equal(result.applied, 2)
  assert.deepEqual(result.pending, [])
  assert.ok(result.text.startsWith('FROM alpine:3.24 AS build\r\nUSER root\r\n'))
  assert.ok(result.text.includes(`FROM --platform=linux/amd64 alpine:3.24@sha256:${'a'.repeat(64)} AS runtime\r\nUSER 10001:10001`))
  const invalid = prepareImprovements(content, findings, [{ index: 0, value: 'root' }, { index: 1, value: 'invalid' }])
  assert.equal(invalid.text, content)
  assert.deepEqual(invalid.pending, [0, 1])
})

test('la propuesta conserva revisiones manuales y requiere confirmar el cambio de ADD', () => {
  const content = 'FROM alpine:3.24\nADD files/app.txt /app\n'
  const findings: Finding[] = [
    { status: 'warn', title: 'Uso de ADD', detail: '', line: 2 },
    { status: 'warn', title: 'Sin HEALTHCHECK en el Dockerfile', detail: '', line: null },
    { status: 'bad', title: 'Sin usuario de ejecución', detail: '', line: null },
  ]
  const incomplete = prepareImprovements(content, findings, [{ index: 0, value: '' }, { index: 1, value: '' }])
  assert.equal(incomplete.text, content)
  assert.deepEqual(incomplete.pending, [0, 1])
  const result = prepareImprovements(content, findings, [{ index: 0, value: 'confirmed' }, { index: 2, value: '10001' }])
  assert.equal(result.text, 'FROM alpine:3.24\nCOPY files/app.txt /app\nUSER 10001\n')
  assert.equal(improvementAction(findings[0], 'FROM alpine\nADD https://example.com/archive.tar /app\n'), 'manual')
  assert.equal(improvementAction(findings[2], 'FROM alpine\nRUN echo \\\n'), 'manual')
})

test('Java usa el jar configurado y un usuario no privilegiado', () => {
  const dockerfile = generateDockerfile(java)
  assert.match(dockerfile, /addgroup -S -g 10001 gateway/)
  assert.match(dockerfile, /adduser -S -D -H -u 10001 -G gateway gateway/)
  assert.match(dockerfile, /ENV TZ=America\/Costa_Rica/)
  assert.match(dockerfile, /ENV SPRING_PROFILES_ACTIVE=prod/)
  assert.match(dockerfile, /COPY --chown=10001:10001 \["target\/app.jar","app.jar"\]/)
  assert.match(dockerfile, /USER 10001:10001/)
  assert.match(dockerfile, /ENTRYPOINT \["java", "-jar", "\/app\/app.jar"\]/)
})

test('el perfil predeterminado puede retirarse o cambiarse', () => {
  const withoutProfile = generateDockerfile({ ...java, javaOptions: { ...defaultJavaOptions, profile: '' } })
  assert.doesNotMatch(withoutProfile, /SPRING_PROFILES_ACTIVE/)
  const customProfile = generateDockerfile({ ...java, javaOptions: { ...defaultJavaOptions, profile: 'dev' } })
  assert.match(customProfile, /ENV SPRING_PROFILES_ACTIVE=dev/)
})

test('Java muestra las versiones por defecto con o sin jlink y permite desactivarlas', () => {
  const disabled = generateDockerfile({ ...java, showVersions: false, javaOptions: { ...defaultJavaOptions, jlink: true } })
  assert.doesNotMatch(disabled, /RUN printf 'Versión Alpine:/)
  const singleStage = generateDockerfile({ ...java })
  assert.match(singleStage, /RUN printf 'Versión Alpine:/)
  const enabled = generateDockerfile({ ...java, javaOptions: { ...defaultJavaOptions, jlink: true } })
  const runtime = enabled.slice(enabled.indexOf('FROM alpine:3.22 AS runtime'))
  assert.match(runtime, /RUN printf 'Versión Alpine: ' && cat \/etc\/alpine-release \\\n    && printf 'Versión Java:\\n' && java -version 2>&1/)
  assert.ok(runtime.indexOf('ENV PATH=') < runtime.indexOf("RUN printf 'Versión Alpine:"))
})

test('el idioma cambia comentarios y mensajes generados sin traducir datos del usuario', () => {
  const options: GeneratorOptions = { ...java, os: 'alpine', osVersion: '3.24', javaOptions: { ...defaultJavaOptions, jlink: true }, language: 'en' }
  const result = generateDockerfile(options)
  assert.match(result, /# Spring Boot: compile the JAR before building the image\./)
  assert.match(result, /# Select and test modules with your application/)
  assert.match(result, /echo "Detected modules:/)
  assert.match(result, /printf 'Alpine version: '/)
  assert.match(result, /printf 'Java version:\\n'/)
  assert.doesNotMatch(result, /Módulos detectados|Versión Java|# Selecciona/)
  assert.match(result, /"target\/app\.jar"/)
  const dotnet: GeneratorOptions = { ...options, platform: 'dotnet', sourcePath: 'App.csproj', version: '10.0', os: 'ubuntu', osVersion: '24.04' }
  const net = generateDockerfile(dotnet)
  assert.match(net, /# Build from the project context\./)
  assert.match(net, /printf 'System version: '/)
  assert.match(net, /printf 'Installed \.NET runtimes:\\n'/)
  const dhiOptions = { ...defaultDhiOptions, description: 'Una descripción en español' }
  for (const candidate of [{ ...options, hardened: true, dhiOptions }, { ...dotnet, os: 'alpine' as const, osVersion: '3.24', hardened: true, dhiOptions }]) {
    const dhi = generateDockerfile(candidate)
    assert.match(dhi, /# Docker Hardened Images: requires authentication/)
    assert.match(dhi, /Una descripción en español/)
    assert.doesNotMatch(dhi, /requiere autenticación/)
  }
})

test('.NET muestra el sistema y los runtimes instalados solo en la etapa final', () => {
  for (const [os, osVersion, release] of [['alpine', '3.24', '/etc/alpine-release'], ['ubuntu', '24.04', '/etc/os-release']] as const) {
    const options: GeneratorOptions = { ...java, platform: 'dotnet', sourcePath: 'App.csproj', version: '10.0', os, osVersion }
    const dockerfile = generateDockerfile(options)
    const runtime = dockerfile.split(' AS runtime')[1]
    assert.ok(runtime.includes(`cat ${release}`))
    assert.match(runtime, /dotnet --list-runtimes/)
    assert.doesNotMatch(generateDockerfile({ ...options, showVersions: false }), /dotnet --list-runtimes/)
  }
})

test('.NET genera una etapa de publicación y arranca el ensamblado indicado', () => {
  const dockerfile = generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'src/Api/Api.csproj', assembly: 'Api.dll', version: '10.0' })
  assert.match(dockerfile, /dotnet publish "src\/Api\/Api.csproj"/)
  assert.match(dockerfile, /COPY --from=build --chown=10001:10001/)
  assert.match(dockerfile, /ENTRYPOINT \["dotnet","Api.dll"\]/)
})

test('rechaza rutas y nombres que puedan alterar instrucciones', () => {
  assert.throws(() => generateDockerfile({ ...java, sourcePath: '../secrets.jar' }))
  assert.throws(() => generateDockerfile({ ...java, sourcePath: 'target/app.jar\nUSER root' }))
  assert.throws(() => generateDockerfile({ ...java, port: '65536' }))
  assert.throws(() => generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'App.csproj', assembly: '../App.dll', version: '10.0' }))
})

test('Java configura identidad, entorno y JVM sin fijar el perfil en el entrypoint', () => {
  const dockerfile = generateDockerfile({
    ...java, javaOptions: { ...defaultJavaOptions, user: 'gateway', group: 'services', uid: '12345', gid: '12346',
      timezone: 'America/Costa_Rica', profile: 'cloud,metrics', initialRam: '40', g1: true, gcPause: '150',
      deduplicateStrings: true, upgradePackages: true, removePrivilegeTools: true },
  })
  assert.match(dockerfile, /addgroup -S -g 12346 services/)
  assert.match(dockerfile, /adduser -S -D -H -u 12345 -G services gateway/)
  assert.match(dockerfile, /COPY --chown=12345:12346/)
  assert.match(dockerfile, /USER 12345:12346/)
  assert.match(dockerfile, /ENV TZ=America\/Costa_Rica/)
  assert.match(dockerfile, /ENV SPRING_PROFILES_ACTIVE=cloud,metrics/)
  assert.match(dockerfile, /-XX:InitialRAMPercentage=40 -XX:\+UseG1GC -XX:MaxGCPauseMillis=150 -XX:\+UseStringDeduplication/)
  assert.match(dockerfile, /apk upgrade --no-cache/)
  assert.match(dockerfile, /rm -f \/bin\/su/)
  assert.doesNotMatch(dockerfile, /-Dspring\.profiles\.active/)
})

test('jlink utiliza módulos seleccionados y formatos de compresión según la versión', () => {
  for (const [version, compression] of [['21', '2'], ['25', 'zip-6']]) {
    const dockerfile = generateDockerfile({ ...java, version, javaOptions: { ...defaultJavaOptions, jlink: true, moduleMode: 'manual', modules: 'java.base, jdk.jcmd' } })
    assert.match(dockerfile, new RegExp(`FROM amazoncorretto:${version}-alpine3\\.22 AS jre-builder`))
    assert.match(dockerfile, /jlink --add-modules java\.base,jdk\.jcmd/)
    assert.ok(dockerfile.includes(`--compress=${compression}`))
    assert.match(dockerfile, /FROM alpine:3\.22 AS runtime/)
    assert.match(dockerfile, /COPY --from=jre-builder \/opt\/jre \/opt\/jre/)
    assert.doesNotMatch(dockerfile, /\/opt\/jre\/legal.*-delete/)
  }
})

test('Temurin se selecciona como imagen base y conserva Alpine compatible para jlink', () => {
  for (const version of ['21', '25']) {
    const options = { ...java, version, javaOptions: { ...defaultJavaOptions, distribution: 'temurin' as const } }
    assert.match(generateDockerfile(options), new RegExp(`FROM eclipse-temurin:${version}-jdk-alpine-3\\.22`))
    const jlink = generateDockerfile({ ...options, javaOptions: { ...options.javaOptions, jlink: true } })
    assert.match(jlink, new RegExp(`FROM eclipse-temurin:${version}-jdk-alpine-3\\.22 AS jre-builder`))
    assert.match(jlink, /FROM alpine:3\.22 AS runtime/)
    assert.match(jlink, /jdeps -q --recursive/)
  }
})

test('OpenJDK instala los paquetes Alpine adecuados con y sin jlink', () => {
  for (const version of ['21', '25']) {
    const options = { ...java, version, javaOptions: { ...defaultJavaOptions, distribution: 'openjdk' as const } }
    const singleStage = generateDockerfile(options)
    assert.match(singleStage, /FROM alpine:3\.25\n/)
    assert.match(singleStage, new RegExp(`apk add --no-cache ca-certificates tzdata openjdk${version}-jre`))
    assert.doesNotMatch(singleStage, /-jmods/)

    const jlink = generateDockerfile({ ...options, javaOptions: { ...options.javaOptions, jlink: true } })
    assert.match(jlink, /FROM alpine:3\.25 AS jre-builder/)
    assert.match(jlink, new RegExp(`apk add --no-cache binutils openjdk${version}-jdk openjdk${version}-jmods`))
    assert.match(jlink, /FROM alpine:3\.25 AS runtime/)
    assert.match(jlink, /jdeps -q --recursive/)
    assert.match(jlink, /COPY --from=jre-builder \/opt\/jre \/opt\/jre/)
  }
})

test('el perfil recomendado genera las opciones principales del ejemplo y conserva la distribución', () => {
  const options = recommendedJavaOptions({ ...defaultJavaOptions, distribution: 'openjdk' })
  const dockerfile = generateDockerfile({ ...java, javaOptions: options })
  assert.match(dockerfile, /FROM alpine:3\.25 AS jre-builder/)
  assert.match(dockerfile, /jdeps --ignore-missing-deps -q --recursive/)
  assert.match(dockerfile, /jdk\.crypto\.ec,jdk\.naming\.dns,jdk\.unsupported,jdk\.localedata,jdk\.jcmd/)
  assert.match(dockerfile, /--include-locales=en,es/)
  assert.match(dockerfile, /find \/opt\/jre\/bin -type f ! -name java ! -name jcmd -delete/)
  assert.match(dockerfile, /apk upgrade --no-cache/)
  assert.match(dockerfile, /rm -f \/bin\/su/)
  assert.match(dockerfile, /ENV SPRING_PROFILES_ACTIVE=prod/)
  assert.match(dockerfile, /-XX:MaxRAMPercentage=75 -XX:InitialRAMPercentage=50 -XX:\+UseG1GC -XX:MaxGCPauseMillis=200 -XX:\+UseStringDeduplication -XX:\+ExitOnOutOfMemoryError --enable-native-access=ALL-UNNAMED/)
  assert.match(dockerfile, /RUN printf 'Versión Alpine:/)
  assert.doesNotMatch(dockerfile, /alpine\/edge/)
})

test('Java usa la versión de Alpine elegida en ambas etapas', () => {
  for (const [distribution, builder] of [
    ['corretto', 'amazoncorretto:21-alpine3.24'],
    ['temurin', 'eclipse-temurin:21-jdk-alpine-3.24'],
    ['openjdk', 'alpine:3.24'],
  ] as const) {
    const dockerfile = generateDockerfile({ ...java, version: '21', os: 'alpine', osVersion: '3.24', javaOptions: { ...defaultJavaOptions, distribution, jlink: true } })
    assert.ok(dockerfile.includes(`FROM ${builder} AS jre-builder`))
    assert.match(dockerfile, /FROM alpine:3\.24 AS runtime/)
  }
  assert.throws(() => generateDockerfile({ ...java, os: 'alpine', osVersion: '3.22', javaOptions: { ...defaultJavaOptions, distribution: 'openjdk' } }))
})

test('Temurin Ubuntu usa herramientas y paquetes compatibles y rechaza otras distribuciones', () => {
  const dockerfile = generateDockerfile({ ...java, os: 'ubuntu', osVersion: '24.04', javaOptions: { ...recommendedJavaOptions(defaultJavaOptions), distribution: 'temurin' } })
  assert.match(dockerfile, /FROM eclipse-temurin:25-jdk-noble AS jre-builder/)
  assert.match(dockerfile, /apt-get install -y --no-install-recommends binutils unzip/)
  assert.match(dockerfile, /FROM ubuntu:24\.04 AS runtime/)
  assert.match(dockerfile, /apt-get install -y --no-install-recommends ca-certificates tzdata libstdc\+\+6 zlib1g/)
  assert.match(dockerfile, /useradd -M -u 10001 -g gateway/)
  assert.match(dockerfile, /cat \/etc\/os-release/)
  assert.doesNotMatch(dockerfile, /apk /)
  assert.throws(() => generateDockerfile({ ...java, os: 'ubuntu', osVersion: '24.04' }))
})

test('.NET usa etiquetas compatibles y configura globalización en Alpine', () => {
  const dotnet: GeneratorOptions = { ...java, platform: 'dotnet', sourcePath: 'App.csproj', version: '10.0', os: 'alpine', osVersion: '3.23' }
  const alpine = generateDockerfile(dotnet)
  assert.match(alpine, /FROM mcr\.microsoft\.com\/dotnet\/sdk:10\.0-alpine3\.23/)
  assert.match(alpine, /FROM mcr\.microsoft\.com\/dotnet\/aspnet:10\.0-alpine3\.23/)
  assert.match(alpine, /apk add --no-cache icu-libs icu-data-full tzdata/)
  assert.match(alpine, /DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false/)
  const ubuntu = generateDockerfile({ ...dotnet, os: 'ubuntu', osVersion: '24.04' })
  assert.match(ubuntu, /sdk:10\.0-noble/)
  assert.match(ubuntu, /aspnet:10\.0-noble/)
  assert.doesNotMatch(ubuntu, /apk add/)
  assert.throws(() => generateDockerfile({ ...dotnet, osVersion: 'latest' }))
})

test('.NET permite configurar identidad, entorno y runtime en Alpine y Ubuntu', () => {
  for (const [os, osVersion] of [['alpine', '3.24'], ['ubuntu', '24.04']] as const) {
    const dotnet: GeneratorOptions = { ...java, platform: 'dotnet', sourcePath: 'Api/Api.csproj', assembly: 'Api.dll', version: '10.0', os, osVersion,
      dotnetOptions: { ...defaultDotnetOptions, user: 'service', group: 'services', uid: '12345', gid: '12346', timezone: 'America/Costa_Rica', environment: 'Staging', gcMode: 'server', telemetryOptOut: true, frameworkDependent: true, upgradePackages: true, removePrivilegeTools: true } }
    const dockerfile = generateDockerfile(dotnet)
    assert.match(dockerfile, /COPY \. \./)
    assert.match(dockerfile, /dotnet publish "Api\/Api.csproj" -c Release -o \/out --no-restore --no-self-contained/)
    assert.match(dockerfile, /COPY --from=build --chown=12345:12346/)
    assert.match(dockerfile, /USER 12345:12346/)
    assert.match(dockerfile, /ENV TZ=America\/Costa_Rica/)
    assert.match(dockerfile, /ENV ASPNETCORE_ENVIRONMENT=Staging/)
    assert.match(dockerfile, /ENV DOTNET_gcServer=1/)
    assert.equal(dockerfile.match(/ENV DOTNET_CLI_TELEMETRY_OPTOUT=1/g)?.length, 2)
    assert.match(dockerfile, /rm -f \/bin\/su/)
    assert.match(dockerfile, os === 'alpine' ? /apk upgrade --no-cache/ : /apt-get upgrade -y/)
    assert.match(dockerfile, os === 'alpine' ? /adduser -S -D -H -u 12345 -G services -s \/sbin\/nologin service/ : /useradd -M -u 12345 -g services -s \/usr\/sbin\/nologin service/)
  }
})

test('el perfil recomendado .NET aplica medidas opcionales sin mezclar repositorios', () => {
  const dockerfile = generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'Api.csproj', assembly: 'Api.dll', version: '10.0', os: 'alpine', osVersion: '3.24', dotnetOptions: recommendedDotnetOptions() })
  assert.match(dockerfile, /ENV ASPNETCORE_ENVIRONMENT=Production/)
  assert.match(dockerfile, /ENV DOTNET_gcServer=0/)
  assert.match(dockerfile, /rm -f \/usr\/bin\/wget \/usr\/bin\/nc/)
  assert.match(dockerfile, /find \/ -xdev -perm \/6000 -type f -exec chmod a-s \{\} \+/)
  assert.doesNotMatch(dockerfile, /alpine\/edge|nuget locals all --clear/)
})

test('.NET rechaza identidad y entorno inválidos', () => {
  for (const change of [{ user: 'root' }, { gid: '0' }, { timezone: 'America/../tmp' }, { environment: 'prod\nUSER root' }]) {
    assert.throws(() => generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'Api.csproj', version: '10.0', dotnetOptions: { ...defaultDotnetOptions, ...change } }))
  }
})

test('la selección de proyectos incluye referencias transitivas y excluye proyectos no seleccionados', () => {
  const project = (path: string, references: string[], isTest = false): DotnetProject => ({
    path, directory: path.slice(0, path.lastIndexOf('/')), references, isTest, isApp: !isTest,
    assembly: 'App.dll', unresolved: [],
  })
  const projects = [
    project('Api/Api.csproj', ['Domain/Domain.csproj']),
    project('Domain/Domain.csproj', []),
    project('Api/Tests/Tests.csproj', [], true),
  ]
  const selection = selectDependencies(projects, ['Api/Api.csproj'])
  assert.deepEqual(selection.selected, ['Api/Api.csproj', 'Domain/Domain.csproj'])
  assert.deepEqual(selection.missing, [])
  assert.equal(resolveReference('Api/Api.csproj', '../Domain/Domain.csproj'), 'Domain/Domain.csproj')
  assert.equal(resolveReference('Api/Api.csproj', '../../outside.csproj'), null)
  const files = selectedProjectFiles({ projects, omittedSecrets: [], files: [
    'Api/Api.csproj', 'Api/Program.cs', 'Api/Tests/Tests.csproj', 'Api/Tests/Test.cs',
    'Domain/Domain.csproj', 'Domain/Code.cs', 'Directory.Build.props',
  ] }, selection.selected)
  assert.deepEqual(files.restoreFiles, ['Api/Api.csproj', 'Domain/Domain.csproj', 'Directory.Build.props'])
  assert.ok(!files.files.includes('Api/Tests/Test.cs'))
  const dockerfile = generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'Api/Api.csproj', assembly: 'Api.dll', version: '10.0', dotnetFiles: files })
  assert.ok(dockerfile.indexOf('COPY ["Api/Api.csproj","Api/"]') < dockerfile.indexOf('dotnet restore'))
  assert.ok(dockerfile.indexOf('COPY ["Api/Program.cs","Api/"]') > dockerfile.indexOf('dotnet restore'))
  assert.doesNotMatch(dockerfile, /Tests\/Test\.cs|COPY \. \./)
})

test('las referencias desconocidas se notifican y se rechazan rutas de archivos inseguras', () => {
  const project: DotnetProject = { path: 'Api.csproj', directory: '', assembly: 'Api.dll', isApp: true, isTest: false, references: ['missing.csproj'], unresolved: ['$(Shared)/App.csproj'] }
  assert.deepEqual(selectDependencies([project], [project.path]).missing, ['Api.csproj: $(Shared)/App.csproj', 'missing.csproj'])
  assert.throws(() => generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'Api.csproj', version: '10.0', dotnetFiles: { files: ['Api.csproj', '../secret'], restoreFiles: ['Api.csproj'] } }))
})

test('DHI genera etapas runtime sin shell para Java y .NET', () => {
  const javaDhi = generateDockerfile({ ...java, os: 'alpine', osVersion: '3.24', hardened: true })
  assert.match(javaDhi, /FROM dhi\.io\/amazoncorretto:25-alpine3\.24/)
  assert.doesNotMatch(javaDhi, /^RUN /m)
  const netDhi = generateDockerfile({ ...java, platform: 'dotnet', sourcePath: 'App/App.csproj', assembly: 'App.dll', version: '10.0', os: 'alpine', osVersion: '3.24', hardened: true })
  assert.match(netDhi, /FROM dhi\.io\/dotnet:10\.0-sdk-alpine3\.24 AS build/)
  const runtime = netDhi.split('FROM dhi.io/aspnetcore:10.0-alpine3.24 AS runtime')[1]
  assert.ok(runtime)
  assert.doesNotMatch(runtime, /^RUN /m)
  assert.match(netDhi, /--no-self-contained/)
  assert.throws(() => generateDockerfile({ ...java, hardened: true, os: 'ubuntu', osVersion: '24.04' }))
  assert.throws(() => generateDockerfile({ ...java, hardened: true, os: 'alpine', osVersion: '3.24', port: '80' }))
})

test('DHI permite identidad numérica, etiquetas y runtime sin cambiar la imagen por defecto', () => {
  const options: GeneratorOptions = { ...java, os: 'alpine', osVersion: '3.24', hardened: true }
  const original = generateDockerfile(options)
  assert.doesNotMatch(original, /^USER |^ENV TZ=|JAVA_TOOL_OPTIONS/m)
  assert.match(original, /ENV SPRING_PROFILES_ACTIVE=prod/)
  const dhiOptions = { ...defaultDhiOptions, uid: '10002', gid: '10003', timezone: 'America/Costa_Rica', profile: 'cloud,metrics', authors: 'Team', description: 'API segura', imageVersion: '1.2', source: 'https://example.com/app', javaRuntimeEnabled: true, javaRuntime: { ...defaultDhiOptions.javaRuntime, g1: true, deduplicateStrings: true } }
  const result = generateDockerfile({ ...options, dhiOptions })
  assert.match(result, /COPY --chmod=0444 --chown=10002:10003/)
  assert.match(result, /^USER 10002:10003$/m)
  assert.match(result, /^ENV TZ=America\/Costa_Rica$/m)
  assert.match(result, /^ENV SPRING_PROFILES_ACTIVE=cloud,metrics$/m)
  assert.match(result, /^LABEL org\.opencontainers\.image\.description="API segura"$/m)
  assert.match(result, /JAVA_TOOL_OPTIONS=".*-XX:\+UseG1GC.*-XX:\+UseStringDeduplication/)
  assert.doesNotMatch(result, /^RUN /m)
  assert.throws(() => generateDockerfile({ ...options, dhiOptions: { ...dhiOptions, gid: '' } }))
  assert.throws(() => generateDockerfile({ ...options, dhiOptions: { ...dhiOptions, uid: '0' } }))
  assert.throws(() => generateDockerfile({ ...options, dhiOptions: { ...dhiOptions, description: 'value\nUSER root' } }))
  assert.throws(() => generateDockerfile({ ...options, dhiOptions: { ...dhiOptions, source: '$SECRET' } }))
  assert.throws(() => generateDockerfile({ ...options, dhiOptions: { ...dhiOptions, javaRuntime: { ...dhiOptions.javaRuntime, initialRam: '90' } } }))
})

test('DHI .NET aplica opciones solo a runtime y deja pendientes usuarios y tzdata', () => {
  const options: GeneratorOptions = { ...java, platform: 'dotnet', sourcePath: 'App/App.csproj', version: '10.0', os: 'alpine', osVersion: '3.24', hardened: true }
  const dhiOptions = { ...defaultDhiOptions, uid: '10002', gid: '10003', timezone: 'UTC', environment: 'Staging', dotnetRuntimeEnabled: true, dotnetRuntime: { gcMode: 'server' as const, telemetryOptOut: true } }
  const result = generateDockerfile({ ...options, dhiOptions })
  const runtime = result.split('FROM dhi.io/aspnetcore:10.0-alpine3.24 AS runtime')[1]
  assert.match(runtime, /COPY --from=build --chown=10002:10003 \/out\/ \.\//)
  assert.match(runtime, /^USER 10002:10003$/m)
  assert.match(runtime, /^ENV TZ=UTC$/m)
  assert.match(runtime, /^ENV ASPNETCORE_ENVIRONMENT=Staging$/m)
  assert.match(runtime, /^ENV DOTNET_gcServer=1$/m)
  assert.match(runtime, /^ENV DOTNET_CLI_TELEMETRY_OPTOUT=1$/m)
  assert.doesNotMatch(runtime, /^RUN /m)
})

test('jlink con jdeps analiza el JAR, agrega módulos dinámicos y conserva lo seleccionado', () => {
  const dockerfile = generateDockerfile({
    ...java, version: '21',
    javaOptions: { ...defaultJavaOptions, jlink: true, moduleMode: 'jdeps', ignoreMissingDeps: true,
      extraModules: 'jdk.crypto.ec,jdk.naming.dns', locales: 'en, es', keepJcmd: true, removeExtraLaunchers: true, nativeAccess: true },
  })
  assert.match(dockerfile, /COPY \["target\/app.jar","app.jar"\]/)
  assert.match(dockerfile, /unzip -q app.jar -d app/)
  assert.match(dockerfile, /test -d app\/BOOT-INF\/classes/)
  assert.match(dockerfile, /jdeps --ignore-missing-deps -q --recursive --multi-release 21/)
  assert.match(dockerfile, /--class-path 'app\/BOOT-INF\/lib\/\*'/)
  assert.match(dockerfile, /jdk\.crypto\.ec,jdk\.naming\.dns,jdk\.jcmd,jdk\.localedata/)
  assert.match(dockerfile, /--include-locales=en,es/)
  assert.match(dockerfile, /find \/opt\/jre\/bin -type f ! -name java ! -name jcmd -delete/)
  assert.match(dockerfile, /--enable-native-access=ALL-UNNAMED/)
  assert.doesNotMatch(dockerfile, /\/opt\/jre\/legal.*-delete/)
})

test('jdeps no ignora dependencias no resueltas por defecto', () => {
  const dockerfile = generateDockerfile({ ...java, javaOptions: { ...defaultJavaOptions, jlink: true, moduleMode: 'jdeps' } })
  assert.match(dockerfile, /jdeps -q --recursive/)
  assert.doesNotMatch(dockerfile, /--ignore-missing-deps/)
})

test('jdeps permite una lista vacía de módulos adicionales', () => {
  const dockerfile = generateDockerfile({ ...java, javaOptions: { ...defaultJavaOptions, jlink: true, moduleMode: 'jdeps', extraModules: '' } })
  assert.match(dockerfile, /test -n "\$\{MODULES\}"/)
  assert.match(dockerfile, /jlink --add-modules "\$\{MODULES\}"/)
})

test('rechaza entradas avanzadas inválidas o que puedan inyectar instrucciones', () => {
  for (const change of [
    { uid: '0' }, { user: 'root' }, { timezone: 'America/../tmp' },
    { profile: 'cloud\nUSER root' }, { maxRam: '101' }, { initialRam: '80' },
    { deduplicateStrings: true }, { g1: true, gcPause: '0' }, { g1: true, gcPause: '200;id' },
    { jlink: true, moduleMode: 'manual' as const, modules: 'java.base;id' }, { jlink: true, moduleMode: 'manual' as const, modules: '' },
    { jlink: true, moduleMode: 'jdeps' as const, extraModules: 'jdk.jcmd\nRUN id' }, { jlink: true, locales: 'en;id' },
  ]) {
    assert.throws(() => generateDockerfile({ ...java, javaOptions: { ...defaultJavaOptions, ...change } }))
  }
})
