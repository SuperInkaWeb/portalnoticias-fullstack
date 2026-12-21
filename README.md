# Portal de noticias SUPERINKA

Aplicación con sitio público y paneles de Editor, Supervisor y Superadministrador. Backend NestJS, frontend React/Vite, PostgreSQL con Prisma, Auth0 y Cloudinary.

La entrega contiene el código de la versión aprobada `a9024a6071ee04e508ae56ad666844f234191264` del proyecto de origen. Mantiene el historial de este repositorio corporativo e incluye pruebas, diez migraciones, configuración de despliegue y una plantilla de variables de entorno. Las credenciales y los datos privados se suministran mediante las plataformas autorizadas.

## Desarrollo local

Requisitos: Node.js 24, pnpm 11.10.0 y Docker Compose. Ejecutar desde `03_Desarrollo`.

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

Abrir `http://localhost:3000`. La ruta `/health` comprueba la disponibilidad de la API. Configurar la contraseña local y `DATABASE_URL` de acuerdo con `.env.example`.

## Despliegue corporativo

Seguir el Manual de despliegue para el Portal de noticias v1.1. La referencia técnica del repositorio es [Operación B07](01_Documentacion/OPERACION_B07_DESPLIEGUE.md). Utilizar proyectos, cuentas y credenciales propios de la organización.

### PostgreSQL y GitHub Actions

Preparar PostgreSQL 17 en Neon con conexión directa y TLS `sslmode=verify-full`. Configurar en GitHub Actions `B07_REPOSITORIO=SuperInkaWeb/portalnoticias-fullstack`, `B07_AMBIENTE=produccion`, `NEON_HOST_PROD`, `NEON_DATABASE_PROD` y el secreto `B07_DATABASE_DIRECT_URL` correspondiente al rol migrador.

Ejecutar manualmente **Preparar base Neon** desde `main`, seleccionando producción. Aplicará las diez migraciones e inicializará tres roles, cuatro secciones y dieciséis categorías. La creación del primer Superadministrador se habilita únicamente después de configurar y verificar su identidad Auth0. Utilizar un rol PostgreSQL de ejecución independiente para Render.

### Render

Configurar un Web Service vinculado a `main`, raíz `03_Desarrollo`, Node.js 24 y comprobación de salud `/health`.

```text
Build: corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm --filter api exec prisma generate --no-hints && corepack pnpm --filter api run build
Start: corepack pnpm --filter api run start:prod
```

Configurar `APP_ENV=produccion`, `DATABASE_URL`, `NEON_HOST_PROD`, `NEON_DATABASE_PROD` y las variables de Auth0, Cloudinary y publicación descritas en el manual. Mantener las migraciones en GitHub Actions. Durante la instalación, comprobar que Auto-Deploy esté desactivado.

### Vercel

Configurar la raíz `03_Desarrollo` y la rama de producción `main`. El archivo `vercel.ts` proporciona los comandos de instalación, compilación y salida `apps/web/dist`. Establecer `APP_ENV=produccion`, `BACKEND_ORIGIN` y `BACKEND_PROD_ORIGIN` con el mismo origen HTTPS autorizado de Render, y habilitar la exposición de las variables de sistema de Vercel. Seguir el manual para habilitar Corepack. La configuración valida la separación de ambientes y reenvía `/api/*` y `/health`.

### Auth0, Cloudinary y contenido inicial

Configurar una Regular Web Application, su conexión de contraseña autorizada, la Action Post Login limitada al cliente del portal y la aplicación Machine-to-Machine con los permisos aprobados en el manual. Usar el dominio público en `AUTH0_BASE_URL`, las URLs de callback y logout y las autorizaciones de origen. El alta individual utiliza la conexión de contraseña configurada; las identidades de otras conexiones no se vinculan por correo.

Crear el primer Superadministrador mediante el flujo autorizado de GitHub Actions. Configurar el proveedor de correo y Cloudinary con las credenciales corporativas. Para las noticias institucionales, consultar [la operación de importación](01_Documentacion/OPERACION_IMPORTACION_INSTITUCIONAL.md). Suministrar el manifiesto privado desde el panel de Superadministrador cuando se autorice la publicación.

## Verificaciones y documentación

Las pruebas se ejecutan en entornos aislados. Las comprobaciones externas de proveedores requieren configuración y autorización propias. Las instrucciones de instalación y la verificación manual del entorno publicado se encuentran en el manual v1.1.

- [Operación de despliegue](01_Documentacion/OPERACION_B07_DESPLIEGUE.md)
- [Operación de configuración y datos iniciales](01_Documentacion/OPERACION_B04_B06.md)
- [Importación institucional y administración de cuentas](01_Documentacion/OPERACION_IMPORTACION_INSTITUCIONAL.md)
- [Documentación de diseño](01_Documentacion/Diseno/contratos-api.md)
