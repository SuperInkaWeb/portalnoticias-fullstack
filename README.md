# Portal de noticias

Aplicación con sitio público y paneles de Editor, Supervisor y Superadministrador. Backend NestJS, frontend React/Vite, PostgreSQL con Prisma, Auth0 y Cloudinary.

Esta entrega parte de `acaffb5` del proyecto original. Incluye código, pruebas, migraciones y plantilla de configuración; las credenciales y los datos de las bases no forman parte del repositorio.

## Desarrollo local

Requisitos: Node.js 24, pnpm 11.10.0 y Docker Compose. Ejecutar desde `03_Desarrollo`:

```powershell
Copy-Item .env.example .env
# Completar .env antes de continuar.
pnpm install --frozen-lockfile
docker compose up -d postgres
pnpm --filter api exec prisma generate --no-hints
pnpm --filter api exec prisma migrate deploy
pnpm --filter api exec prisma db execute --file prisma/carga_datos_iniciales.sql
pnpm --filter web run build
pnpm --filter api run start:dev
```

Abrir `http://localhost:3000`. La ruta `/health` devuelve `{"status":"ok"}`. Configurar la contraseña local de PostgreSQL y su `DATABASE_URL` según `.env.example`.

## Despliegue

Usar servicios y cuentas controlados por la organización. No reutilizar credenciales del desarrollador.

### PostgreSQL y Render

Crear PostgreSQL persistente (por ejemplo, Neon). Configurar en Render las variables de `.env.example`, incluida `DATABASE_URL` con TLS. Docker Compose se utiliza solo para desarrollo local.

Crear un Web Service conectado a `main`, con directorio raíz `03_Desarrollo`, Node.js 24 y estos comandos:

```text
Build: pnpm install --frozen-lockfile --prod=false && pnpm --filter api exec prisma generate --no-hints && pnpm --filter api run build && pnpm --filter web run build
Start: pnpm --filter api run start:prod
Health check: /health
```

Aplicar `prisma migrate deploy` antes de arrancar la versión que requiere las tablas nuevas, mediante un paso de despliegue o tarea controlada. Ejecutar `carga_datos_iniciales.sql` para cargar catálogos y roles; es reutilizable sin duplicarlos. No usar `migrate reset` en una base con datos.

NestJS también entrega el frontend compilado: se puede empezar usando solo el dominio de Render.

### Vercel opcional

Configurar raíz `03_Desarrollo` y rama de producción `main`. El archivo `vercel.json` contiene `REEMPLAZAR-API.onrender.com`: sustituirlo por el dominio real del backend en las dos reglas antes de desplegar. Publicar el despliegue actual en el dominio principal del proyecto.

### Auth0 y cuentas iniciales

Crear una aplicación Regular Web Application con Google y/o conexión de contraseña. Configurar en el servidor `AUTH0_BASE_URL` con el dominio público elegido. Autorizar en Auth0 ese dominio seguido de `/api/auth/callback` como Callback URL y el dominio sin ruta como Logout URL. Con Vercel, usar su dominio público, no el dominio interno de la API. Mantener `http://localhost:3000` solo para desarrollo.

Exigir el rol de entrada `acceso_portal` mediante una acción Post Login limitada al Client ID de la aplicación. El rol editorial se comprueba además en la base del portal.

El primer Superadministrador requiere un alta controlada: registrar su cuenta interna activa con el rol `superadmin` y vincular el `iss` y `sub` reales de Auth0 en `identidad_acceso`, con su conexión. No vincular automáticamente cuentas por correo ni copiar sesiones. Una base nueva no contiene los usuarios de otro entorno.

Después, desde **Usuarios**, el Superadministrador invita Editores y Supervisores. Configurar las variables `AUTH0_M2M_*`, la conexión de contraseña y el ID de `acceso_portal`. La aplicación Machine-to-Machine requiere `read:users`, `create:users`, `update:users` y `read:roles` sobre Auth0 Management API. Habilitar ambas aplicaciones en la conexión de contraseña. Para correos de producción, configurar un proveedor propio en Auth0.

### Imágenes

Configurar las credenciales de Cloudinary únicamente en el backend. Cada Editor dispone de su biblioteca individual; las imágenes asociadas a noticias conservan sus referencias. Este repositorio no incluye los archivos ni los registros multimedia de otro entorno.

## Verificación

```powershell
pnpm --filter api run test --runInBand
pnpm --filter web run test --maxWorkers=4
pnpm --filter api run build
pnpm --filter web run build
```

Las pruebas HTTP con PostgreSQL requieren una base exclusiva y desechable; no ejecutarlas contra producción. Las comprobaciones externas de proveedores son opcionales. Validar en el entorno publicado el login de los tres roles, el cierre de sesión, los permisos y el envío real de invitaciones antes de entregar acceso al equipo.
