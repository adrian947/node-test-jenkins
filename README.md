# Laboratorio Node.js + Nginx + Jenkins + MongoDB

Un entorno local y pequeño para observar un reverse proxy, practicar cambios de configuración y probar un pipeline de CI/CD. La única dependencia de npm es `mongodb`, el driver oficial.

## Arquitectura

- **Node.js** (`app`): sirve la página de ejemplo, `GET /health` y `GET /events` (guarda un registro en MongoDB) en el puerto interno 3000.
- **Nginx** (`nginx`): recibe las peticiones del host en `http://localhost:8080`, reenvía tráfico a Node y establece encabezados `X-Forwarded-*`. También responde directamente en `/nginx-health`.
- **Jenkins** (`jenkins`): interfaz local en `http://localhost:8081`; prueba, construye y despliega `app` y `nginx` usando el socket de Docker del host. Conserva sus datos en el volumen `jenkins_home`.
- **MongoDB** (`mongo`): base de datos en `mongodb://localhost:27017`, sin autenticación. Conserva sus datos en el volumen `mongo_data`.
- **Mongo Express** (`mongo-express`): interfaz web para ver y editar la base de datos en `http://localhost:8082`, sin contraseña.

### Contenedores y redes

```mermaid
flowchart LR
    browser["Navegador"]
    client["Cliente MongoDB<br/>(mongosh, Compass)"]

    subgraph host["Host (tu máquina)"]
        p8080["127.0.0.1:8080"]
        p8081["127.0.0.1:8081"]
        p8082["127.0.0.1:8082"]
        p27017["127.0.0.1:27017"]

        subgraph net["Red bridge de Compose: node-test_default"]
            nginx["nginx<br/>puerto 80"]
            app["app (Node.js)<br/>puerto 3000, sin publicar"]
            jenkins["jenkins<br/>puerto 8080"]
            express["mongo-express<br/>puerto 8081"]
            mongo[("mongo<br/>puerto 27017")]
        end

        daemon["Docker daemon<br/>/var/run/docker.sock"]
    end

    browser -->|HTTP| p8080
    browser -->|HTTP| p8081
    browser -->|HTTP| p8082
    p8080 -->|"8080:80"| nginx
    p8081 -->|"8081:8080"| jenkins
    p8082 -->|"8082:8081"| express
    app -->|"mongo:27017"| mongo
    express -->|"mongo:27017"| mongo
    client -->|MongoDB| p27017
    p27017 -->|"27017:27017"| mongo
    nginx -->|"proxy_pass<br/>app:3000"| app
    jenkins -.->|"docker-compose<br/>build / up"| daemon
```

Las líneas continuas son tráfico de red (HTTP o el protocolo de MongoDB). La punteada es control: Jenkins le pide al Docker del host que reconstruya y recree `app` y `nginx`.

- **Una sola red.** `compose.yaml` no declara redes, así que Compose crea una de tipo bridge, `<proyecto>_default`, y conecta los cinco servicios.
- **Los servicios se encuentran por nombre.** El DNS interno de Docker resuelve `app` a la IP del contenedor; por eso Nginx usa `app:3000`. Las IP pueden cambiar al recrear contenedores, los nombres no.
- **`localhost` es distinto en cada contenedor.** Dentro de `nginx`, `localhost` es el propio contenedor de Nginx, no Node ni tu máquina.
- **Node no es accesible en `localhost:3000`.** `expose` solo documenta el puerto; `ports` es lo que lo publica en el host. Los demás servicios sí publican puertos, y todos están ligados a `127.0.0.1`, sin acceso desde otros equipos.

### Recorrido de una petición

```mermaid
sequenceDiagram
    participant B as Navegador
    participant D as Docker (127.0.0.1:8080)
    participant N as nginx:80
    participant A as app:3000

    B->>D: GET / (Host: localhost:8080)
    D->>N: Reenvía al puerto 80
    alt /nginx-health
        N-->>B: 200 "nginx ok", sin pasar por Node
    else Archivo oculto (/.env, /.git)
        N-->>B: 403
    else Cualquier otra ruta
        N->>A: proxy_pass + Host, X-Real-IP, X-Forwarded-*
        Note over A: /events guarda antes en mongo:27017
        A-->>N: HTML o JSON
        N-->>B: Respuesta + gzip y encabezados de seguridad
    end
```

En este entorno, `X-Real-IP` suele mostrar la puerta de enlace de la red Docker (por ejemplo, `172.29.0.1`) y no la IP de tu equipo, porque la conexión llega a Nginx a través de Docker.

## Requisitos

- Docker Engine y Docker Compose v2 (`docker compose`).
- Linux. En macOS o Windows puede ser necesario adaptar el montaje del socket y `group_add` a Docker Desktop.

## Iniciar el laboratorio

Desde la raíz del proyecto:

```sh
docker compose up -d
```

Comprueba:

- `http://localhost:8080`: página Node con el hostname y los encabezados recibidos desde Nginx.
- `http://localhost:8080/health`: estado de Node.
- `http://localhost:8080/events`: guarda un registro en MongoDB y lo devuelve.
- `http://localhost:8082`: Mongo Express, para ver los registros guardados.
- `http://localhost:8080/nginx-health`: estado de Nginx, sin pasar por Node.
- `http://localhost:8081`: Jenkins. La primera vez pide completar el asistente inicial (ver [Recrear el job](#recrear-el-job)).

Si el pipeline falla con `permission denied` al usar Docker, el grupo del socket no es el 998 que se usa por defecto. Crea un archivo `.env` con el valor de tu máquina y repite `docker compose up -d`:

```sh
echo "DOCKER_GID=$(stat -c '%g' /var/run/docker.sock)" > .env
```

Comandos útiles:

```sh
docker compose ps
docker compose logs -f
docker compose down
```

`docker compose down` conserva los volúmenes de Jenkins y MongoDB. `docker compose down -v` borra ambos: la configuración y los jobs de Jenkins, y todas las bases de datos.

## MongoDB

### Guardar registros

Cada `GET /events` inserta un documento nuevo en la colección `events` de la base `laboratorio`:

```sh
curl http://localhost:8080/events
# {"uuid":"3f0c…","timestamp":"2026-01-01T12:00:00.000Z"}
```

Responde 201 si lo guardó y 503 si MongoDB no está disponible. Para ver los registros, abre `http://localhost:8082/db/laboratorio/events`. La base aparece después del primer registro.

Un `GET` que escribe datos es práctico para probar desde el navegador, pero en una API real se usaría `POST`: los navegadores y otros clientes pueden repetir o precargar un `GET` por su cuenta.

La conexión se configura con `MONGO_URL` y `MONGO_DB` en `compose.yaml`.

### Conectarse directamente

Para iniciar solo la base de datos:

```sh
docker compose up -d mongo
```

`docker compose ps` la muestra como `healthy` cuando acepta conexiones. Para abrir una consola, sin instalar nada en el host:

```sh
docker compose exec mongo mongosh
```

La dirección depende de dónde se ejecute el cliente:

| Desde | URI |
|---|---|
| Tu máquina (Compass, `mongosh`) | `mongodb://localhost:27017` |
| Otro contenedor del proyecto (por ejemplo, `app`) | `mongodb://mongo:27017` |

Si el puerto 27017 ya está ocupado en tu máquina, cambia el primer número en `ports` de `compose.yaml` (por ejemplo, `127.0.0.1:27018:27017`). La URI entre contenedores no cambia.

## Hacer cambios

Después de editar `server.js` o `nginx/default.conf`, repite el mismo comando. Compose reconstruye las imágenes de `app` y `nginx` y recrea los contenedores necesarios:

```sh
docker compose up -d
```

Para que los cambios se apliquen solos al guardar, usa el modo watch. Ocupa la terminal; `Ctrl+C` detiene los contenedores:

```sh
docker compose up --watch
```

Si cambias `jenkins/Dockerfile`, reconstruye Jenkins de forma explícita:

```sh
docker compose up -d --build jenkins
```

### Probar Nginx

En `nginx/default.conf` puedes cambiar el destino de `proxy_pass`, agregar una ruta `location`, habilitar logs de acceso o experimentar con encabezados. La tabla de la página muestra `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto` y `X-Price` (un encabezado de prueba) tal como llegaron a Node.

Si Nginx no arranca después de un cambio, revisa el error de sintaxis con:

```sh
docker compose logs nginx
```

## Pipeline de Jenkins

El job `node_test_deploy` lee el `Jenkinsfile` de la rama `main` en GitHub. Se inicia a mano con **Build Now**; un `push` no lo dispara. Los cambios locales sin `push` no se despliegan.

```mermaid
flowchart LR
    push["git push"] --> repo["GitHub<br/>rama main"]
    repo --> checkout
    build_now(["Build Now"]) --> checkout
    subgraph jenkins["Jenkins"]
        checkout["Checkout"] --> test["Test<br/>npm ci y npm test"]
        test --> build["Build<br/>imágenes app y nginx"]
        build --> deploy["Deploy<br/>docker-compose up -d"]
    end
    deploy --> running["localhost:8080<br/>actualizado"]
    test -.->|"si falla"| stop["Se detiene:<br/>sigue la versión anterior"]
```

| Etapa | Qué hace |
|---|---|
| Checkout | Descarga el código de la rama `main`. |
| Test | Instala las dependencias (`npm ci`) y ejecuta `npm test` (`node --test`) con el Node instalado en la imagen de Jenkins. |
| Build | Construye las imágenes de `app` y `nginx`, con `server.js` y `default.conf` incluidos. |
| Deploy | Actualiza los contenedores `app` y `nginx`. Jenkins no se actualiza a sí mismo. MongoDB se inicia si no está corriendo (`app` depende de él) y Mongo Express queda fuera del pipeline. |

Si una etapa falla, las siguientes no se ejecutan. El pipeline no comprueba que la aplicación responda después del despliegue ni vuelve atrás automáticamente.

Ten en cuenta:

- **Nombre del proyecto.** `COMPOSE_PROJECT_NAME` en el `Jenkinsfile` (`node-test`) debe coincidir con `name` en `compose.yaml`. Si no coincide, Jenkins intenta crear otro Nginx y falla porque el puerto 8080 ya está ocupado.
- **El despliegue reemplaza lo que está corriendo.** Si tenías cambios locales sin subir, `localhost:8080` pasa a mostrar la versión de GitHub. Para volver a la tuya, ejecuta `docker compose up -d`.
- **Ver las etapas en la página del job.** En **Administrar Jenkins > Appearance**, activa **Show pipeline stages on job page**.

### Recrear el job

Solo hace falta si se borra el volumen `jenkins_home`:

1. Completa el asistente inicial, instala los plugins sugeridos y crea un usuario administrador. La contraseña inicial se obtiene con `docker compose exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword`.
2. Crea un ítem **Pipeline** llamado `node_test_deploy`.
3. En **Pipeline > Definition**, elige **Pipeline script from SCM** y completa:
   - **SCM**: `Git`
   - **Repository URL**: `https://github.com/adrian947/node-test-jenkins.git`
   - **Branch Specifier**: `*/main`
   - **Script Path**: `Jenkinsfile`
4. Guarda y ejecuta **Build Now**.

Este pipeline está pensado para el entorno local del laboratorio. Para un entorno real, cambia los pasos de despliegue y usa credenciales y secretos administrados por Jenkins.

## Pipeline de versión

`Jenkinsfile.version` define un job independiente del despliegue. Cada **Build Now** suma 1 a la versión guardada en la colección `versions` de la base `laboratorio`:

```json
{ "_id": "node-test", "version": 3, "updatedAt": "2026-01-01T12:00:00.000Z" }
```

La primera ejecución crea el documento con `version: 1`. Se guarda solo la versión actual, sin historial, y el número también aparece como nombre del build (`v3`). Para verla, abre `http://localhost:8082/db/laboratorio/versions`.

El contenedor `mongo` debe estar corriendo; si no, el build falla y la versión no cambia.

Para crear el job, sigue los pasos 2 a 4 de [Recrear el job](#recrear-el-job) con el nombre `node_test_version` y **Script Path** `Jenkinsfile.version`. El archivo debe estar subido a `main`.

## Seguridad: solo para aprendizaje local

El acceso al socket Docker permite controlar el daemon y equivale, en la práctica, a privilegios muy altos sobre el host. Jenkins aquí no es un servicio endurecido: mantenlo local, no abras el puerto 8081 a Internet y no uses este montaje de socket ni credenciales de prueba en producción. La contraseña del administrador de Jenkins se establece en el asistente inicial, no está escrita en el repositorio.

MongoDB y Mongo Express no tienen usuario ni contraseña: cualquier proceso de tu máquina o contenedor de la red puede leer y borrar sus datos. No publiques los puertos 27017 y 8082 fuera de `127.0.0.1` y no guardes datos reales. Para un entorno real, habilita la autenticación.
