# Laboratorio Node.js + Nginx + Jenkins

Un entorno local y pequeño para observar un reverse proxy, practicar cambios de configuración y probar un pipeline de CI/CD. Node usa solo módulos nativos; no necesita dependencias de npm.

## Arquitectura

- **Node.js**: sirve la página de ejemplo y `GET /health` en el puerto interno 3000.
- **Nginx**: recibe las peticiones del host en `http://localhost:8080`, reenvía tráfico a Node y establece encabezados `X-Forwarded-*`. También responde directamente en `/nginx-health`.
- **Jenkins**: interfaz local en `http://localhost:8081`; conserva datos en el volumen `jenkins_home` y puede ejecutar Compose usando el socket de Docker del host.

Solo Nginx y Jenkins publican puertos, y ambos están ligados a localhost.

## Requisitos

- Docker Engine y Docker Compose v2 (`docker compose`).
- Linux para los comandos de inicio que consultan el grupo del socket Docker.

## Iniciar el laboratorio

Desde la raíz del proyecto, inicia el modo de desarrollo con recarga automática y el GID del grupo dueño del socket Docker:

```sh
DOCKER_GID=$(stat -c '%g' /var/run/docker.sock) docker compose -f compose.yaml -f compose.dev.yaml up --build -d
```

El override de desarrollo monta `server.js` dentro del contenedor y ejecuta Node con `--watch`. Al guardar cambios en ese archivo, Node reinicia el servidor automáticamente; consulta el resultado en `http://localhost:8080`. No hace falta reconstruir la imagen. También monta la carpeta `nginx/` en `/etc/nginx/conf.d`, aunque Nginx solo aplica los cambios al recargarse (ver [Probar Nginx](#probar-nginx)). Jenkins sigue usando solo `compose.yaml`, así que su despliegue no depende de archivos montados desde la máquina local.

En Linux, si el socket está en otra ruta, ajusta `/var/run/docker.sock` tanto en `compose.yaml` como en el comando. En macOS/Windows puede ser necesario adaptar el montaje del socket y `group_add` al entorno Docker Desktop.

Comprueba:

- `http://localhost:8080`: página Node con el hostname y los encabezados recibidos desde Nginx.
- `http://localhost:8080/health`: estado de Node.
- `http://localhost:8080/nginx-health`: estado de Nginx, sin pasar por Node.
- `http://localhost:8081`: Jenkins.

En la primera apertura de Jenkins, sigue el asistente de configuración y crea un usuario administrador. Los plugins `workflow-aggregator` y `git` ya vienen incluidos.

Comandos útiles:

```sh
docker compose -f compose.yaml -f compose.dev.yaml ps
docker compose -f compose.yaml -f compose.dev.yaml logs -f nginx app jenkins
docker compose -f compose.yaml -f compose.dev.yaml down
```

`docker compose down` conserva el volumen de Jenkins. Para borrar también la configuración y los jobs guardados, usa `docker compose -f compose.yaml -f compose.dev.yaml down -v`.

Para iniciar los servicios sin hot reload (por ejemplo, como en el despliegue de Jenkins), usa únicamente `docker compose -f compose.yaml`.

## Probar Nginx

Edita `nginx/default.conf` y observa el resultado. Por ejemplo, puedes cambiar el destino de `proxy_pass`, agregar una ruta `location`, habilitar logs de acceso o experimentar con encabezados. Después valida la sintaxis y recarga la configuración, sin reconstruir la imagen:

```sh
docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
```

Esto requiere haber iniciado los servicios con `compose.dev.yaml`. Si usas únicamente `compose.yaml` (o si Jenkins volvió a desplegar), la configuración es la copiada en la imagen. Para volver a montar la carpeta local:

```sh
docker compose -f compose.yaml -f compose.dev.yaml up -d nginx
```

Para aplicar los cambios sin el override de desarrollo, reconstruye la imagen:

```sh
docker compose -f compose.yaml up --build -d nginx
```

La tabla de la página muestra `Host`, `X-Real-IP`, `X-Forwarded-For` y `X-Forwarded-Proto` tal como llegaron a Node.

## Configurar el pipeline de Jenkins

1. Inicializa Git en el proyecto y publica el repositorio en un servidor Git al que Jenkins pueda acceder. Si es privado, configura credenciales en Jenkins.
2. En Jenkins, crea un ítem **Pipeline** y selecciona **Pipeline script from SCM**.
3. Elige Git, introduce la URL del repositorio y la rama, y deja `Jenkinsfile` como ruta del script.
4. Guarda el job y ejecútalo con **Build Now**.

El pipeline hace checkout, ejecuta `npm test`, construye las imágenes de `app` y `nginx`, y actualiza esos servicios con el mismo nombre de proyecto Compose. El contenedor Jenkins trae Docker CLI y `docker-compose`.

El pipeline se configura para el entorno Compose local de este laboratorio. Para un entorno real, cambia los pasos de despliegue y usa credenciales/secretos administrados por Jenkins.

## Seguridad: solo para aprendizaje local

El acceso al socket Docker permite controlar el daemon y equivale, en la práctica, a privilegios muy altos sobre el host. Jenkins aquí no es un servicio endurecido: mantenlo local, no abras el puerto 8081 a Internet y no uses este montaje de socket ni credenciales de prueba en producción. La contraseña del administrador de Jenkins se establece en el asistente inicial, no está escrita en el repositorio.
