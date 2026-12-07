# DockGuard

Interfaz local en React para generar Dockerfiles para Spring Boot y ASP.NET Core, revisar Dockerfiles y analizar imágenes con Docker Scout o Trivy. La API usa Python 3 y su biblioteca estándar; no es necesario instalar dependencias Python.

## Inicio

Requisitos: Node.js y npm, Python 3 y, para escanear imágenes, [Docker Scout](https://docs.docker.com/scout/install/) o [Trivy](https://trivy.dev/docs/latest/getting-started/installation/).

```bash
npm install
python3 backend/server.py
```

En otra terminal:

```bash
npm run dev
```

Abre la dirección mostrada por Vite (habitualmente http://127.0.0.1:5173). La API escucha únicamente en `127.0.0.1:8000`; Vite le envía las peticiones mediante un proxy. La protección de origen permite el puerto 5173: si está ocupado, libéralo antes de iniciar la interfaz. Esta configuración es para uso local, no para exponerla en una red.

`localhost` y `127.0.0.1` identifican tu propio equipo: el puerto 5173 corresponde a la interfaz y el 8000 a la API. No son direcciones públicas y, si detienes esos procesos, dejan de responder. Consultar versiones o iniciar un análisis de imagen puede contactar servicios externos, como se explica más abajo.

Vite aplica encabezados de seguridad en desarrollo y vista previa, incluida la prohibición de incrustar el sitio. El modo de desarrollo permite scripts inline para la recarga de React; la vista previa no. Al servir `dist` con otro servidor, configura allí los encabezados de vista previa definidos en `vite.config.ts`; las cabeceras de Vite no se incluyen en los archivos estáticos. No expongas la API local a redes no confiables.

## Uso y límites

La interfaz y los comentarios y mensajes propios del Dockerfile generado cambian entre español e inglés mediante el selector de idioma; los datos introducidos por el usuario no se traducen. / The interface and generated Dockerfile comments and messages support Spanish and English; user-provided data is not translated.

* **Generar:** selecciona Java o .NET, proporciona las rutas relativas al contexto de Docker y descarga el archivo. Java requiere un JAR Spring Boot compilado; .NET compila el proyecto desde el contexto y usa el nombre del ensamblado indicado. Crea un `.dockerignore` adecuado para excluir secretos y archivos innecesarios del contexto. Revisa las versiones y adapta el puerto y las dependencias a tu proyecto.
* **Sistema operativo:** selecciona Alpine o Ubuntu 24.04 LTS para Java y .NET. Alpine 3.25 está disponible para OpenJDK; Corretto y .NET mantienen 3.24 inicialmente porque las etiquetas 3.25 verificadas no estaban publicadas. Consulta el catálogo actualizado para comprobar nuevas combinaciones. Java con Ubuntu requiere Eclipse Temurin; Amazon Corretto y los paquetes OpenJDK se ofrecen con Alpine. El cambio a Ubuntu selecciona Temurin automáticamente. En .NET sobre Alpine se instalan ICU y datos de zonas horarias para mantener la globalización. En una construcción `jlink`, el builder y la etapa final usan la misma familia y versión de sistema.
* **Actualizar versiones:** el botón consulta explícitamente Alpine Linux, Docker Hub y, para .NET, Microsoft Container Registry; el backend debe estar activo y tener acceso HTTPS y certificados TLS configurados. Para Alpine se filtran versiones fuera de soporte y etiquetas no publicadas; en OpenJDK se comprueban además el soporte del repositorio `community` y los paquetes JDK, JMOD y JRE para `x86_64` y `aarch64`. Ubuntu se limita al catálogo mantenido de 24.04 LTS y se comprueba la existencia de las etiquetas; no descubre nuevas versiones de Ubuntu automáticamente. Si falla la consulta, se muestra el error y se conserva el catálogo anterior. El catálogo local puede quedar desactualizado; consultar no verifica CVE, arquitecturas de las imágenes ni soporte de Java o .NET. Si el Python de macOS no encuentra certificados, instala los certificados del intérprete o utiliza `/usr/bin/python3 backend/server.py`.
  La existencia de `alpine:3.25` no implica que existan las etiquetas de Corretto o .NET basadas en esa versión. El selector muestra 3.25 deshabilitado cuando el catálogo no lo ofrece para la combinación actual. Para usar Alpine 3.25 en Java, selecciona la distribución OpenJDK; Corretto y .NET conservan 3.24 hasta que sus etiquetas compatibles estén disponibles.
* **Java avanzado:** elige Amazon Corretto, Eclipse Temurin u OpenJDK; configura usuario, UID/GID, zona horaria, perfiles Spring, porcentajes de heap, G1, deduplicación, salida en OOM y medidas opcionales de paquetes. OpenJDK 21 y 25 se instalan desde los paquetes de Alpine, no desde una imagen oficial de OpenJDK; la construcción necesita acceso a los repositorios de Alpine. Por defecto se usa `gateway`, la zona `America/Costa_Rica` y el perfil `prod`; puedes cambiar o quitar el perfil. Las zonas disponibles dependen del navegador y deben existir en el paquete `tzdata` de la imagen. El perfil se genera como variable de entorno, modificable en ejecución. `JAVA_TOOL_OPTIONS` también puede sobrescribirse al iniciar el contenedor. Establece límites de memoria y deja espacio para memoria nativa.
* **.NET avanzado:** configura usuario, grupo, UID/GID, zona horaria, entorno ASP.NET Core, modo de GC, telemetría de .NET CLI, publicación dependiente del runtime y medidas opcionales de paquetes. Los nombres e identificadores no deben existir ya en la imagen base. La telemetría de CLI no controla la telemetría de la aplicación. Sin carpeta seleccionada se copia el contexto completo. No se limpia la caché NuGet entre `restore` y `publish --no-restore`.
* **Selección de proyectos .NET:** selecciona la carpeta que será el contexto de Docker. El navegador examina localmente los `.csproj`, no sube su contenido y excluye por defecto los posibles proyectos de pruebas. Los proyectos referenciados se seleccionan automáticamente; las referencias dinámicas o no resueltas se advierten. Se emiten `COPY` explícitos para archivos de los proyectos seleccionados y determinados archivos compartidos de configuración. No se admiten varios proyectos en un mismo directorio; recursos compartidos arbitrarios, imports dinámicos y archivos excluidos por `.dockerignore` pueden requerir cambios manuales. Se omiten Dockerfiles existentes y archivos con nombres típicos de secretos o claves, pero esto no detecta todos los secretos: revisa los `COPY` y usa `.dockerignore` apropiado. Los proyectos identificados como pruebas son una estimación y pueden seleccionarse manualmente.
* **Docker Hardened Images:** opción experimental para Corretto 21/25 y .NET 10 sobre Alpine 3.24. Requiere `docker login dhi.io`; algunas variantes y funciones requieren suscripción. Las etapas finales carecen de shell y gestor de paquetes; `jlink`, la creación de usuarios y la instalación o eliminación de paquetes no están disponibles. Las opciones DHI se configuran separadamente: se conserva el usuario de la imagen por defecto o se pueden indicar UID y GID numéricos no root; se asigna la propiedad de los archivos copiados, pero no se crean usuarios ni directorios escribibles. También pueden configurarse etiquetas OCI, `TZ`, el perfil Spring o entorno .NET y opciones de runtime seleccionadas. `TZ` no instala datos de zonas horarias; verifica que la imagen y la aplicación soporten la zona. Java usa el perfil `prod` y .NET `Production` por defecto. No incluyas secretos en etiquetas. Verifica permisos, paquetes, globalización y compatibilidad en tu aplicación; consulta las etiquetas y los CVE en el catálogo oficial y analiza también la imagen final. Las etiquetas pueden cambiar y no fijan un digest.
* **Configuración recomendada:** está activada inicialmente. En Java activa `jlink` con `jdeps`, módulos adicionales, `jcmd`, locales, G1, ajustes de memoria, actualización de paquetes y eliminación de herramientas de cambio de usuario. Permite acceso nativo e ignora dependencias no resueltas: desactiva estas opciones si no las necesitas y prueba la aplicación. En .NET configura Costa Rica, entorno Production, Workstation GC y publicación dependiente del runtime, y activa la actualización de paquetes, la eliminación de utilidades y de bits setuid/setgid. Retirar accesos directos a herramientas de red no bloquea la red ni elimina los applets de BusyBox. Ambos perfiles son personalizables: al desmarcar se restauran las opciones anteriores; si se modifica una opción avanzada, se desmarca y se conservan los cambios. No se añaden repositorios `edge` ni parches específicos de CVE.
* **Apariencia:** usa el botón de la barra superior para cambiar entre modo claro y oscuro. La selección se guarda en el almacenamiento local del navegador y se mantiene al recargar; si está bloqueado, se muestra una advertencia.
* **jlink opcional:** el modo predeterminado usa `jdeps` sobre un JAR ejecutable Spring Boot que contenga `BOOT-INF/classes` y `BOOT-INF/lib`; también puedes seleccionar los módulos manualmente. El selector permite buscar módulos y añadir otros por nombre. Los módulos disponibles pueden variar entre versiones y distribuciones de JDK; compruébalos en la imagen elegida. La detección no es completa: reflexión, ServiceLoader, bibliotecas nativas y diagnósticos pueden requerir módulos o paquetes adicionales. Las dependencias sin resolver detienen `jdeps` salvo que elijas ignorarlas; hacerlo puede producir un runtime incompleto. Puedes limitar locales, conservar `jcmd` y eliminar otros ejecutables. Las licencias del runtime se conservan. Prueba el arranque y todas las funciones de la aplicación real.
* **Versiones del runtime:** la opción independiente está activada por defecto para Java y .NET, con o sin `jlink`, y puede desmarcarse. Imprime el sistema operativo y `java -version` o `dotnet --list-runtimes` en la etapa final durante la construcción, no al iniciar el contenedor; la caché de Docker puede reutilizar la capa sin volver a ejecutar el comando. Las imágenes finales DHI sin shell no admiten esta opción.
* **Acceso nativo:** el perfil recomendado activa `ALL-UNNAMED`, que permite acceso nativo a todos los módulos no nombrados. Desactívalo si tu aplicación no lo necesita.
* **Dockerfile:** sube un archivo de hasta 256 KB o pega su contenido. Los resultados se organizan en pestañas, con «Todos» seleccionado inicialmente; puedes marcar hallazgos, crear una propuesta editable y descargarla. Los cambios guiados permiten indicar un usuario o UID, fijar un digest que hayas verificado y sustituir determinados `ADD` por `COPY` tras comprobar el origen. Las demás revisiones requieren edición manual; no se crean usuarios ni se ajustan permisos automáticamente. El archivo original no se modifica. Las reglas son heurísticas, no comprenden toda la sintaxis de Docker ni garantizan la seguridad: revisa, construye y prueba la propuesta; los resultados pueden contener falsos positivos o negativos.
* **Imagen existente:** selecciona Docker Scout o Trivy e indica una imagen. Docker Scout está limitado a las imágenes base públicas compatibles y puede requerir autenticación; Trivy permite también imágenes locales o de registros accesibles. Ambos pueden consultar servicios externos; Trivy descarga su base de datos. No se ejecuta ni construye la imagen. Los hallazgos se muestran en pestañas por severidad, con «Todos» seleccionado inicialmente. Se muestran hasta 300 hallazgos, priorizados por severidad; las pestañas filtran solo esos resultados, mientras sus contadores reflejan el total completo. Selecciona hallazgos para agrupar las recomendaciones por tipo de paquete; la selección se mantiene al cambiar de pestaña. Si se inició desde «Analizar imagen base» en el generador, puedes crear y descargar una propuesta editable basada en la configuración capturada en ese momento: para hallazgos de paquetes compatibles activa la actualización de paquetes de la etapa final, o indica si ya estaba activada. Las demás correcciones requieren revisión manual; las imágenes DHI sin gestor de paquetes no se modifican automáticamente. `apk upgrade --no-cache` solo actualiza paquetes del sistema disponibles en los repositorios configurados; no corrige dependencias de la aplicación ni garantiza que exista una versión corregida. El botón de análisis de imagen base examina solo la etapa base, no el JRE copiado ni los paquetes o la aplicación añadidos: reconstruye y analiza la imagen final para comprobar las correcciones.
* **Imágenes de Docker:** en «Imagen existente», «Consultar imágenes de Docker» lista hasta 500 imágenes del motor configurado en la CLI, solo al solicitarlo. Requiere Docker instalado y accesible para la API; el contexto de Docker puede apuntar a otro equipo. La lista no se envía a servicios de análisis. Seleccionar una imagen local permite indicar Trivy para analizarla usando exclusivamente el motor Docker, sin buscar la imagen en registros; Trivy puede descargar su base de datos. Docker Scout en DockGuard consulta registros y no analiza esas selecciones locales. Si la API corre dentro de un contenedor, acceder al socket Docker concede amplios privilegios sobre el host, incluso con un montaje de solo lectura.
  Docker Scout sí permite el análisis local desde la terminal con `docker scout cves local://mi-imagen:revision`. Según [Docker](https://docs.docker.com/scout/deep-dive/data-handling/#local-analysis), transmite identificadores de paquetes (PURL) y digests para el análisis, aunque no los almacena de forma persistente. Evalúa esa transmisión antes de usarlo con imágenes sensibles; DockGuard no ejecuta Scout sobre imágenes locales.
* **Construir imagen:** la construcción desde DockGuard está deshabilitada. Para una fuente confiable, revisa el Dockerfile y `.dockerignore`, abre una terminal en la carpeta del proyecto, comprueba el motor con `docker context inspect` y ejecuta `docker build -t mi-imagen:revision .`. `mi-imagen` es un nombre de ejemplo y `revision` es una etiqueta o versión elegida por ti, no necesariamente una revisión de Git; el punto final indica que la carpeta actual es el contexto de construcción. Después consulta la lista de imágenes en «Imagen existente» y selecciona la imagen para analizarla con Trivy. Para Dockerfiles no confiables se requiere una máquina virtual desechable y aislada, sin credenciales, socket ni archivos del anfitrión y con red y recursos restringidos; DockGuard no configura ese aislamiento. El motor y el contexto Docker pueden estar en otro equipo.

Las imágenes generadas usan etiquetas de versión, **no digests**. Fija los digests tras verificar las imágenes, actualízalos regularmente y escanea la imagen resultante. Revisa la versión de soporte de la plataforma, permisos, configuración, dependencias, secretos, salud y restricciones del entorno de ejecución. No se aplican parches específicos de CVE ni se mezclan repositorios Alpine estables con edge automáticamente; investiga las versiones y correcciones para cada imagen. `EXPOSE` documenta el puerto; también debes configurar el despliegue según corresponda.

Los análisis no verifican que una imagen esté libre de vulnerabilidades ni sustituyen un análisis de dependencias, pruebas funcionales o una revisión de seguridad. No pegues secretos en Dockerfiles; el detector de secretos no es exhaustivo.

## Contenedor e intermediario Docker

Cuando la API detecta un contenedor, no accede a Docker automáticamente. La detección es orientativa; para entornos que no proporcionan los indicadores habituales usa `DOCKGUARD_CONTAINER=1`. En el equipo local se utiliza la CLI directamente, salvo que se configure el intermediario. La interfaz indica el entorno y la configuración, pero no garantiza que Docker o el intermediario estén disponibles.

El intermediario `backend/bridge.py` se ejecuta **en el equipo anfitrión**, donde deben estar instalados Docker y una versión actual de Trivy. Solo ofrece listar imágenes y analizarlas con Trivy, sin construir ni ejecutar contenedores. Para imágenes seleccionadas como locales, Trivy se configura para usar únicamente Docker, no consultar API para identificar dependencias, no enviar telemetría y no usar un servidor o caché remotos; puede descargar bases de vulnerabilidades. El intermediario exige TLS y un token, no ejecuta comandos arbitrarios y limita a dos operaciones simultáneas. Aun así, el proceso necesita permisos amplios sobre Docker: un compromiso de ese proceso o del token puede exponer imágenes y resultados. Protege los archivos, restringe el puerto mediante el firewall y úsalo únicamente en un equipo y una red confiables. No montes el socket Docker en DockGuard; incluso un montaje de solo lectura puede dar acceso privilegiado al host.

Ejemplo para macOS y Linux con Docker Desktop o Docker Engine, Python 3, OpenSSL, Docker y Trivy. Crea los secretos **fuera del proyecto**, con permisos exclusivos para tu usuario. El certificado de ejemplo identifica `host.docker.internal`; para otro nombre utiliza un certificado cuyo SAN coincida y ajusta la URL. Un certificado autofirmado requiere distribuirlo como certificado de confianza al contenedor. Rótalo junto con el token cuando corresponda.

```bash
mkdir -p "$HOME/.dockguard"
chmod 700 "$HOME/.dockguard"
umask 077
python3 -c 'import secrets; print(secrets.token_urlsafe(32))' > "$HOME/.dockguard/token"
openssl req -x509 -newkey rsa:3072 -nodes -days 90 \
  -keyout "$HOME/.dockguard/key.pem" -out "$HOME/.dockguard/cert.pem" \
  -subj '/CN=host.docker.internal' -addext 'subjectAltName=DNS:host.docker.internal'
python3 backend/bridge.py --bind 0.0.0.0 \
  --token-file "$HOME/.dockguard/token" --cert "$HOME/.dockguard/cert.pem" --key "$HOME/.dockguard/key.pem"
```

`0.0.0.0` permite conexiones desde el contenedor, pero también puede exponer el puerto 8765 a otras redes: configura primero el firewall para permitir solo el acceso necesario. Si conoces una interfaz accesible desde el contenedor, prefiere su dirección a `0.0.0.0`. El token no se incluye en el comando ni se envía al navegador. No publiques los archivos del token o de la clave privada.

En otra terminal, construye y ejecuta la interfaz y la API como contenedor, con el token y el certificado público montados en solo lectura (no montes `key.pem`):

```bash
docker build -t dockguard-local .
docker run --rm --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  -p 127.0.0.1:8000:8000 \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$HOME/.dockguard/token,dst=/run/dockguard/token,readonly" \
  --mount "type=bind,src=$HOME/.dockguard/cert.pem,dst=/run/dockguard/cert.pem,readonly" \
  -e DOCKGUARD_BRIDGE_URL=https://host.docker.internal:8765 \
  -e DOCKGUARD_BRIDGE_TOKEN_FILE=/run/dockguard/token \
  -e DOCKGUARD_BRIDGE_CA_FILE=/run/dockguard/cert.pem dockguard-local
```

Abre `http://127.0.0.1:8000`. En Linux con Docker Engine añade `--add-host host.docker.internal:host-gateway` a `docker run`. El usuario del contenedor debe poder leer el token y el certificado montados. En Windows, usa Docker Desktop, Python y OpenSSL; genera el token y el certificado equivalentes fuera del proyecto, restringe sus ACL al usuario, ejecuta `py backend/bridge.py` con los mismos argumentos y monta las rutas absolutas desde PowerShell. No es necesario instalar Python dentro del host para el frontend, pero sí para ejecutar el intermediario. Verifica las reglas del firewall y el acceso de lectura a los archivos montados.

El Dockerfile de DockGuard usa etapas separadas, compila el frontend sin root, actualiza paquetes Alpine y ejecuta la API como UID/GID 10001, sin herramientas de cambio de usuario comunes ni bits setuid/setgid. La eliminación de enlaces a utilidades no elimina necesariamente los applets de BusyBox. El sistema y las versiones de Node/Python se imprimen durante la construcción; Docker puede reutilizar la caché. El `.dockerignore` permite solo archivos necesarios para la construcción y excluye nombres habituales de secretos, pero no detecta todos: revisa el contenido antes de construir. Las imágenes base usan etiquetas, no digests; verifica y fija los digests para builds reproducibles, reconstruye periódicamente y analiza la imagen final. `apk upgrade` no garantiza que todas las vulnerabilidades estén corregidas.

El contenedor de DockGuard no incluye Docker Scout ni Trivy. El intermediario permite listar y analizar **imágenes locales** mediante Trivy en el anfitrión; los análisis de registros y Scout requieren las herramientas en el entorno de la API. Sin intermediario, la lista local se rechaza dentro de un contenedor. `DOCKGUARD_DOCKER_ACCESS=direct` permite optar explícitamente por acceso directo si el operador proporciona Docker en ese entorno, pero no es la opción recomendada y no elimina los riesgos del socket.

## Licencia

DockGuard se distribuye bajo la [licencia MIT](./LICENSE). Permite usar, modificar y distribuir el código, incluso comercialmente, conservando el aviso de copyright y la licencia. Las dependencias y las imágenes de contenedor tienen sus propias licencias.

## Estructura

* `src/components/`: componentes de la interfaz; `src/lib/`: generación, descubrimiento y tipos compartidos; `src/services/api.ts`: comunicación con la API. `src/App.tsx` integra la interfaz y `src/i18n.ts` contiene las traducciones.
* `backend/server.py`: API y servidor de la interfaz compilada; `backend/application.py`: casos de uso de análisis; `backend/analysis.py`: reglas de Dockerfile; `backend/catalog.py`: consultas de versiones; `backend/scanning.py`: ejecución de escáneres; `backend/scan_reports.py`: conversión de sus informes. `backend/docker_access.py` selecciona el acceso Docker y `backend/bridge.py` implementa el intermediario en el host.
* `tests/`: pruebas del generador y de la API.

Esta separación es gradual: no implementa todas las capas ni la inversión de dependencias de una arquitectura limpia estricta.

## Comprobaciones

```bash
npm run build
npm run lint
node --test tests/generator.test.ts tests/i18n.test.mjs tests/results.test.mjs
python3 -m unittest discover -s tests -p 'test_*.py'
```
