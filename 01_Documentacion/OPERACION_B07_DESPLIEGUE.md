# SUPERINKA · B07-A y B07-B

Preparación para instalar desde GitHub en Neon, Render y Vercel. Base de trabajo
`50f7959f09d702a6a361d3e45ef249bf5d16146a` en `qa/entrega-diciembre`. Este trabajo
se verificó en local. Los pasos de nube requieren autorización y un ambiente designado.

## Cambios

| Entrega | Archivos y comportamiento |
| --- | --- |
| P01 | `apps/api/scripts/preparar-base.cjs` ejecuta las migraciones y luego reutiliza `apps/api/prisma/carga_datos_iniciales.sql`. Son obligatorios 3 roles, 4 secciones y 16 categorías. El SQL conserva filas existentes. |
| P02 | `apps/api/scripts/primer-superadmin.cjs` conserva la modalidad local y añade un alta remota explícita. Verifica el perfil en Auth0 antes de abrir la conexión de escritura. Conserva el bloqueo transaccional, la auditoría y el rechazo de promociones. |
| P03 | `apps/api/prisma.config.ts`, `apps/api/scripts/destino-postgres.cjs` y `.github/workflows/preparar-base.yml` separan la operación de base del proceso web. Un fallo en migración cancela la carga y el alta. |
| P04 | `vercel.ts` reemplaza `vercel.json`. Valida el origen y conserva los reenvíos, las cabeceras y la exclusión Git de QA. `package.json` y `pnpm-lock.yaml` fijan `@vercel/config`. |
| P05 | `apps/api/src/base-datos/prisma.service.ts` comprueba ambiente, rama Render, base, host directo y TLS. La sesión PostgreSQL conserva UTC y el negocio conserva America/Lima. `.env.example` y el README documentan la separación. `scripts/despliegue-b07.test.cjs` contiene las verificaciones específicas. |

Las rutas de la tabla son relativas a `03_Desarrollo`, excepto el workflow, que
está en la raíz del repositorio.

La configuración mínima ya funciona en una base vacía. La API devuelve el
nombre y lema predeterminados, `America/Lima`, `es-PE` y `PE` en ausencia de una
fila de configuración. El primer Superadmin puede personalizarla desde el panel.
No se añade una fila artificial que requiera un usuario. El paso obligatorio
carece de anuncios, noticias, usuarios, equipos y datos de demostración. El
manifiesto real y las pruebas con datos sintéticos pertenecen a procedimientos separados.

## Ambientes y variables

| Ambiente | Rama de nube | Recursos |
| --- | --- | --- |
| Desarrollo | Local | PostgreSQL local, servidor local, aplicación Auth0 de desarrollo y cuenta multimedia separada. `APP_ENV=desarrollo`. |
| QA | `qa/entrega-diciembre` | Proyecto Neon y base propios, servicio Render y proyecto Vercel propios, tenant Auth0 de QA y credenciales multimedia de QA. `APP_ENV=qa`. |
| Producción | `main` | Otros proyectos, endpoint Neon, base, credenciales, servicio y dominios. `APP_ENV=produccion`. |

| Ubicación | Variables |
| --- | --- |
| Render | `APP_ENV`, `NODE_VERSION=24`, `DATABASE_URL` (rol de ejecución, uso directo), `NEON_HOST_QA` y `NEON_DATABASE_QA` o `NEON_HOST_PROD` y `NEON_DATABASE_PROD`. Render provee `RENDER_GIT_BRANCH` y `PORT`. |
| Render · autenticación | `AUTH0_ISSUER_BASE_URL`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SESSION_SECRET`, `AUTH0_BASE_URL` y `CORS_ORIGINS`. Para invitaciones existentes, configurar por separado `AUTH0_M2M_CLIENT_ID`, `AUTH0_M2M_CLIENT_SECRET`, `AUTH0_DATABASE_CONNECTION` y `AUTH0_ACCESS_ROLE_ID`. |
| Render · multimedia y horario | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `PUBLICACIONES_AUTOMATICAS` según el ambiente. |
| GitHub Actions · variables | `B07_REPOSITORIO` con el nombre calificado `dueño/repositorio`, `B07_AMBIENTE` con un solo ambiente, el par `NEON_HOST_*`/`NEON_DATABASE_*` de ese ambiente y `B07_AUTH0_ISSUER` cuando se autorice el alta. |
| GitHub Actions · secretos | `B07_DATABASE_DIRECT_URL` del rol operador. Para el alta, `B07_AUTH0_CLIENT_ID`, `B07_AUTH0_CLIENT_SECRET` y `B07_ADMIN_IDENTIDAD`. El workflow utiliza el primero como `DATABASE_DIRECT_URL`. |
| Vercel | `APP_ENV`, `BACKEND_ORIGIN` y `BACKEND_QA_ORIGIN` o `BACKEND_PROD_ORIGIN`. Los dos valores de origen del mismo ambiente deben coincidir. Activar la exposición de las variables de sistema de Vercel para `VERCEL_ENV` y `VERCEL_GIT_COMMIT_REF`. |

En Neon, tomar el host directo desde **Connect** con el pool deshabilitado.
Configurar el nombre exacto de la base y usar `sslmode=verify-full` en las URL
guardadas. La preparación adapta esa opción a `sslmode=require&sslaccept=strict`
para el motor Prisma. Se usa un rol de aplicación distinto del rol que ejecuta
DDL. El proceso NestJS usa su propio pool Node sobre la conexión directa para
conservar los ajustes de conexión. Dimensionar el máximo de conexiones con el plan
elegido antes de usar múltiples instancias. El esquema de la app es `public`.
El operador concede al rol de aplicación conexión, uso de esquema y permisos
DML sobre las tablas y secuencias de la aplicación, incluidos los objetos
futuros creados por el rol migrador. El rol de la aplicación no necesita
acceso a `_prisma_migrations` ni permiso de DDL. [Neon con Prisma](https://neon.com/docs/guides/prisma) · [Conexión directa para Prisma Migrate](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql)

## Instalación desde GitHub

1. Seleccionar el SHA aprobado para el ambiente y reservar la URL pública
   estable del frontend antes de crear el servicio Render. Puede ser un dominio
   del portal bajo control del operador. Preparar proyectos separados y
   desactivar los despliegues automáticos de Render mientras se instala.
2. En Neon, crear el proyecto y la base vacía del ambiente. Crear los dos roles
   separados y guardar sus cadenas de conexión en sus destinos respectivos.
   Evitar copiar credenciales de producción a proyectos Preview o QA.
3. En Auth0, crear la aplicación **Regular Web Application** del ambiente.
   Usar como `AUTH0_BASE_URL` y origen autorizado de CORS la URL externa
   estable de Vercel o su dominio propio. Añadir **Allowed Callback URLs**
   con `https://<dominio-publico>/api/auth/callback` y **Allowed Logout URLs**
   con `https://<dominio-publico>/`. Habilitar la conexión de acceso que
   usará el personal. Si el tenant usa una Action que exige `acceso_portal`,
   autorizar la identidad conforme a esa política antes de probar su login.
4. Registrar el workflow en la rama predeterminada del repositorio autorizado
   después de la revisión. Configurar una sola combinación repositorio y
   ambiente. En **Actions → Preparar base Neon → Run workflow**, elegir la rama
   correspondiente al ambiente y marcar `crear_superadmin` solo si el operador
   ya autorizó una identidad. Confirmar que los pasos requeridos se ejecutaron
   correctamente para el mismo SHA que se desplegará. GitHub exige que el archivo
   del workflow exista en la rama predeterminada para ofrecer el disparador
   manual. Si aún está solo en QA, usar un repositorio privado de operaciones
   autorizado con esa rama como predeterminada, o esperar la aprobación de la
   rama predeterminada del repositorio habitual. [Disparo manual en GitHub Actions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
5. Crear el **Web Service** de Render solo después de completar el paso de
   base. Seleccionar **Node**, el SHA aprobado de la rama del ambiente,
   **Root Directory** `03_Desarrollo`, **Health Check Path** `/health` y
   **Auto-Deploy Off**. Configurar las variables de ejecución antes del primer
   despliegue. En actualizaciones, mantener la selección manual del mismo
   SHA. [Despliegues y Pre-Deploy en Render](https://render.com/docs/deploys) · [Selección de Node en Render](https://render.com/docs/node-version)
6. Importar el repositorio autorizado en un proyecto de Vercel del mismo
   ambiente. Elegir `03_Desarrollo`, framework Vite, Node.js **24.x** y
   habilitar Corepack con `ENABLE_EXPERIMENTAL_COREPACK=1`. `packageManager`
   fija pnpm **11.10.0**. Poner en `BACKEND_ORIGIN` el origen HTTPS del
   servicio Render recién creado, con su dominio `onrender.com`,
   sin rutas ni credenciales. Definir el mismo origen en la variable de
   autorización del ambiente. Ajustar la rama de producción del proyecto a
   `main` en producción. En QA, conservar la exclusión Git y lanzar un
   despliegue deliberado del SHA aprobado desde el proyecto aislado. La
   configuración de producción rechaza los builds Preview y cualquier rama
   distinta de `main`. La exclusión declarada en `vercel.ts` debe verificarse
   además en Vercel antes de conectar el repositorio corporativo. [Configuración programática](https://vercel.com/docs/project-configuration/vercel-ts) · [Configuración Git](https://vercel.com/docs/project-configuration/git-configuration) · [Corepack en Vercel](https://vercel.com/docs/builds/configure-a-build)
7. Verificar por el dominio público `/health` y
   `/api/publico/configuracion`. Completar login, callback y logout iniciando
   siempre en el mismo dominio. Confirmar que la cookie es del dominio público,
   segura y HTTP-only, que el callback conserva su consulta y que el cierre
   vuelve al portal. Los reenvíos relativos preservan la URL del navegador.
   Conservar el resultado de Actions, el SHA y los resultados de las pruebas
   sin registrar tokens ni cookies. [Reenvíos a orígenes externos en Vercel](https://vercel.com/docs/routing/rewrites)

### Comandos de operador

GitHub Actions ejecuta, desde `03_Desarrollo`, estos pasos en orden.

```sh
corepack pnpm install --frozen-lockfile --prod=false
node apps/api/scripts/preparar-base.cjs --remoto --confirmar
```

El último comando ejecuta internamente `prisma migrate deploy` y
`prisma db execute --file prisma/carga_datos_iniciales.sql`. El segundo paso
solo sucede si terminó el primero. En Neon SQL Editor se puede ejecutar el
mismo archivo de catálogos tras una migración exitosa, usando la base y el
rol autorizados. Repetirlo conserva nombres, orden, estado y configuración.

| Campo Render | Comando desde el directorio raíz del servicio |
| --- | --- |
| Build | `corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm --filter api exec prisma generate --no-hints && corepack pnpm --filter api run build` |
| Start | `corepack pnpm --filter api run start:prod` |
| Pre-Deploy opcional en plan de pago | `node apps/api/scripts/preparar-base.cjs --remoto --confirmar` |

Con Pre-Deploy, suministrar también `DATABASE_DIRECT_URL` de ese ambiente en
Render. Limitar el acceso al servicio porque sus variables están disponibles
para el entorno de ejecución. Preferir Actions cuando se quiera mantener la
credencial de DDL fuera del servicio web. Render gratuito requiere la puerta
manual anterior al despliegue. En ningún plan debe migrarse con el comando de
build o de arranque. Un fallo implica investigar el estado de la migración
antes de desplegar el nuevo SHA. Para mantenimiento local existe
`node apps/api/scripts/preparar-base.cjs --local --confirmar`.

### Primer Superadmin

Crear una identidad autorizada en el tenant Auth0 apropiado y verificar su
correo. Conceder `read:users` en Auth0 Management API a una aplicación
Machine-to-Machine temporal. Usar el issuer canónico de ese tenant, con barra
final, igual al usado por la API en el login. El secreto `B07_ADMIN_IDENTIDAD`
es un JSON con `nombre`, `correo`, `emisor`, `sujeto` y `conexion`. El
sujeto es el `user_id` principal del proveedor que aparecerá en el ID token.
El script consulta ese identificador en el tenant mediante HTTPS y verifica
correo, estado y conexión vinculada. Esta modalidad admite el emisor canónico
`*.auth0.com`. [Consulta de usuarios por ID en Auth0](https://auth0.com/docs/manage-users/user-search/get-users-by-id-or-email)

Marcar el paso de alta del workflow. Ese paso compila la utilidad en el runner
y ejecuta `node apps/api/scripts/primer-superadmin.cjs --remoto --confirmar`.
Para un mismo usuario e identidad verificados, repetir devuelve
`creado: false`. Si hay otro Superadmin, si el correo o la identidad ya están
vinculados o si falta el rol migrado, el alta se detiene. La identidad queda
vinculada con emisor y sujeto y se genera un evento de auditoría. Confirmar el
login y después retirar la autorización de la aplicación temporal, eliminar
`B07_AUTH0_CLIENT_ID`, `B07_AUTH0_CLIENT_SECRET` y `B07_ADMIN_IDENTIDAD` de
GitHub, y rotar o revocar las credenciales de operador que ya no se requieran.

## Planes y secretos

- **GitHub Free privado.** Este workflow utiliza secretos de repositorio. Su
  filtro de repositorio, ambiente y rama protege contra una selección
  accidental. Un colaborador con capacidad de modificar workflows puede
  crear otro que consuma esos secretos. Guardar credenciales de producción
  solo en un repositorio privado de operaciones de acceso restringido y
  dedicado a un único ambiente. En un plan que habilite Environments privados,
  se puede adaptar el job para utilizar un Environment protegido y secretos
  por ambiente. Verificar por separado la disponibilidad de revisores
  obligatorios en el plan elegido. [GitHub Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) · [Secretos de Actions](https://docs.github.com/en/actions/concepts/security/secrets)
- **Render gratuito.** Usa el workflow como puerta manual y puede suspender
  la API durante inactividad. Esa modalidad es adecuada para QA con la
  expectativa de arranque en frío y puede retrasar la ejecución de
  publicaciones programadas. Para producción, validar capacidad y continuidad
  en un plan que no se suspenda y admita Pre-Deploy. [Render y suspensión](https://render.com/docs/faq)
- **Vercel Hobby.** Está reservado para uso personal no comercial. También
  limita la integración con repositorios de organizaciones. Para el portal
  corporativo en el repositorio privado de SUPERINKA, considerar el plan
  Pro o el plan corporativo correspondiente. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Límites de Vercel](https://vercel.com/docs/limits)
- **Neon.** Antes de abrir producción, revisar límites, suspensión, retención y
  restauración del proyecto corporativo. Mantener los proyectos de QA y
  producción independientes. [Planes de Neon](https://neon.com/docs/introduction/plans)

## Verificación y pendientes

- PostgreSQL aislado. Ocho migraciones desde vacío, repetición de la carga de
  catálogos con un registro existente modificado y actualización desde las siete
  migraciones de la versión anterior. Se conservaron identidad, lema y fecha
  del portal anterior mientras se normalizaba su zona a Lima. Una migración
  fallida detuvo el procedimiento antes de cargar catálogos.
- Pruebas específicas. `node --test scripts/despliegue-b07.test.cjs` desde
  `03_Desarrollo`. Pasaron los cinco casos de destino, TLS y rama, identidad
  Auth0 simulada, reenvíos, cabeceras y exclusión Git de QA. Con Auth0
  simulado y PostgreSQL aislado se verificaron también el alta concurrente,
  la idempotencia, el evento de auditoría, la configuración mínima y UTC.
- Compilaciones aprobadas. `pnpm --filter api exec prisma generate --no-hints`,
  `pnpm --filter api run build` y `pnpm --filter web run build`. Se verificaron
  los tipos de `vercel.ts` y la versión 11.10.0 de pnpm con Corepack. Vite emitió
  el aviso de tamaño de bundle y completó la compilación.
- Validación externa pendiente. Ejecutar la preparación en un Neon QA
  autorizado, verificar TLS con el proveedor y permisos de ambos roles,
  confirmar que GitHub exige los controles previstos, probar el build
  programático y la exclusión de Git en Vercel y recorrer el login, callback,
  cookie y logout a través del reenvío real. Verificar fondo editorial,
  entrega multimedia y comportamiento de arranque en frío en el ambiente
  elegido. La regresión integral corresponde al DOT.
