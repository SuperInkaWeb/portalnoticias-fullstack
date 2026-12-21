# Contratos de la API

La URL base local es `http://127.0.0.1:3000`.

## Acceso del personal

Para el flujo de Auth0 en desarrollo, usar `http://localhost:3000`. Copiar las variables `AUTH0_*` de `.env.example` a `.env` y completar los valores de la aplicación de desarrollo. Auth0 debe tener registradas la URL de retorno `http://localhost:3000/api/auth/callback` y la de salida `http://localhost:3000`. La acción Post Login exige el rol `acceso_portal` para el Client ID de esta aplicación.

### Primera interfaz de acceso

La aplicación `03_Desarrollo/apps/web` utiliza React, TypeScript y Vite. Sus archivos compilados se entregan desde NestJS en `http://localhost:3000`, compartiendo origen con la API. Compilar mediante `pnpm --filter web run build` desde `03_Desarrollo` antes de iniciar o presentar el conjunto. Las fuentes tipográficas están incluidas en las dependencias locales de la web.

La consolidación del día 18 mantiene esta arquitectura, adelantada para presentar los módulos al cliente, en lugar de crear otra aplicación Next.js. Los clientes de sesión, catálogos, temas, edición y consulta pública comparten `cliente-http.ts`: únicamente admite rutas de `/api/` y `/health` del mismo origen; conserva cancelación, límites de espera y `Cache-Control` de solicitud sin caché. Las peticiones públicas usan `credentials: omit` y las privadas `same-origin`. Cada módulo mantiene sus mensajes y la interpretación de 401/403; el cliente no redirige automáticamente una lectura pública a Auth0. Las credenciales de los proveedores permanecen en el servidor.

La comprobación `pnpm --filter web run comprobar:api` realiza consultas reales a `/health`, `/`, el recurso JavaScript compilado y `/api/publico/noticias?limite=1`; exige respuestas 200 y el formato esperado de salud y listado. Se ejecuta con la web compilada y la API iniciada, sin escribir noticias o modificar sesiones. El día 18 se verificó con 163 pruebas de interfaz aprobadas, compilación correcta y revisión visual del acceso y listado público a 375 px sin desbordamiento horizontal. No incluye una nueva prueba visual de todos los formularios privados autenticados.

La dirección `/` abre el sitio público sin consultar la sesión. **Ingreso del personal** dirige a `/#personal` y el botón de inicio de sesión a `/api/auth/login`. Auth0 presenta los métodos de identificación habilitados y regresa al callback existente, que continúa hacia `/#personal`. La página del personal consulta `/api/auth/sesion` con la cookie HTTP-only y muestra nombre y perfil de Editor, Supervisor o Superadministrador. El cierre utiliza `/api/auth/logout` y regresa al sitio público. La web conserva únicamente el estado visual de la sesión en memoria. La respuesta de consulta de sesión incorpora `Cache-Control: no-store`.

La interfaz muestra mensajes para acceso denegado, fallo de conexión y sesión vencida. Los errores del callback se redirigen a `/?acceso=denegado#personal` o `/?acceso=error#personal`, con mensajes propios de la interfaz y sin reflejar las descripciones técnicas del proveedor. Los parámetros de esa dirección controlan exclusivamente el mensaje visual. La autorización continúa en los guards y la sesión del servidor.

La bienvenida permite comprobar la sesión manualmente. Se avisa después de 28 minutos y se vuelve a consultar al cumplir 30 minutos o al recuperar el foco de la ventana. El usuario puede mantener su sesión desde el aviso. La interfaz aplica el resultado del servidor y evita sondeos periódicos que renueven silenciosamente la inactividad. La vigencia máxima de ocho horas continúa bajo control del servidor.

El día 22 consolida el acceso mediante Auth0 y la navegación protegida del panel. `#personal` y `#inicio` abren el inicio del perfil; Editor utiliza Mis temas, Nueva noticia, Biblioteca y Papelera; Supervisor utiliza Bandeja de revisión; Superadministrador utiliza Catálogos. Las rutas directas ajenas al perfil presentan «Acceso restringido» y las rutas inválidas «Página no disponible», sin montar el módulo ni consultar sus datos. El bloqueo visual complementa los permisos del servidor; no los sustituye. Se conserva la cabecera móvil y la barra lateral de iconos en escritorio. Las credenciales se introducen únicamente en el acceso alojado de Auth0.

La interfaz incluye acceso, bienvenida, catálogos, temas del Editor, formulario, biblioteca de imágenes y vista previa privada, con estilos adaptables y navegación por teclado. El día 14 incorpora propuesta, envío y reenvío a revisión e historial en la API y en la interfaz del Editor. Mis temas conserva los pendientes y permite filtrarlos; la noticia enviada queda en consulta con vista previa e historial. El día 15 incorpora la bandeja y la consulta del Supervisor, devolución con observaciones, aprobación y confirmación de programación, con decisiones e historial.

El 24 de noviembre de 2026 pasaron once pruebas de interfaz, 28 unitarias de backend y 117 pruebas HTTP, incluidas las integraciones reales con PostgreSQL, Cloudinary y YouTube. Se comprobaron compilación de ambas aplicaciones, tipos, ESLint de la API e instalación con lockfile congelado. La auditoría de dependencias de producción no reportó vulnerabilidades conocidas.

Se inspeccionó la presentación a 375 y 1280 píxeles de ancho y el recorrido real hacia Auth0 con regreso tras rechazar la autorización. Las bienvenidas de los tres roles, vencimiento, revocación, reintento y aviso de inactividad se comprobaron con respuestas simuladas en las pruebas de la interfaz. La validación del ingreso interactivo completo con las cuentas reales queda disponible para la revisión de QA y del cliente.

| Método y ruta | Resultado |
| --- | --- |
| `GET /api/auth/login` | Redirige al inicio de sesión de Auth0. |
| `GET /api/auth/callback` | El SDK valida la respuesta de Auth0. Si la identidad está vinculada y activa, el servidor registra la sesión del portal en PostgreSQL. |
| `GET /api/auth/sesion` | `200` con `autenticado`, `nombre` y `rol`. Devuelve `401` si no hay sesión vigente y `403` si la identidad o cuenta interna no está habilitada. |
| `GET /api/auth/logout` | Revoca la sesión local, cierra la sesión de Auth0 y redirige a la raíz. |

La sesión del portal vence tras 30 minutos de inactividad o 8 horas desde el inicio. PostgreSQL guarda el hash que identifica la sesión. El backend comprueba si la cuenta o su rol cambiaron desde que se abrió. Para retirar el acceso de inmediato, desactivar la cuenta o revocar la sesión en el portal. Retirar el rol en Auth0 bloquea los nuevos inicios de sesión. La revocación automática de sesiones ya abiertas tras cambios hechos únicamente en Auth0 queda pendiente de integración.

La desactivación del portal se ejecuta mediante `PATCH /api/usuarios/:id/desactivar`, con sesión de Superadministrador. La operación se describe al final de este contrato.

### Alta individual del personal

Todas las rutas siguientes requieren sesión y permiso `gestionar_usuarios` (Superadministrador):

| Método y ruta | Comportamiento |
| --- | --- |
| `GET /api/usuarios` | Listar nombre, correo, perfil, acceso y estado de invitación. Parámetros `pagina`, `limite` (1–100) y `buscar` por nombre/correo. No exponer identidades, credenciales ni datos internos de procesamiento. |
| `GET /api/usuarios/configuracion-alta` | Indicar si están presentes las variables administrativas y sus nombres faltantes; nunca devolver valores. |
| `POST /api/usuarios/invitaciones` | Recibir `nombre_usuario` (hasta 120), `correo` y `rol` (`editor` o `supervisor`). Normalizar correo, impedir duplicados y crear una invitación de contraseña en Auth0. |
| `POST /api/usuarios/:id/reenviar-invitacion` | Reintentar el envío de la misma cuenta; recuperar su identidad propia sin duplicarla. Esperar al menos un minuto después del último envío aceptado. |

La tabla `invitacion_usuario` conserva destinatario, administrador, estado, intentos, fechas y control temporal del envío. Estados: `pendiente`, `preparando`, `enviada`, `error`, `activada` y `cancelada`. La contraseña inicial es aleatoria, no se conserva ni se comunica. Auth0 envía su correo para establecer contraseña mediante `/dbconnections/change_password`. El servidor solo registra la primera sesión si la invitación está enviada, no vencida y Auth0 confirma `email_verified: true`; al completar este paso registra su activación. El plazo interno es de 24 horas desde el envío aceptado; reenviar renueva el plazo. No se vinculan cuentas por coincidencia de correo, ni se modifican las identidades Google existentes.

Ante configuración ausente responder 503 sin crear usuarios. Ante fallo externo conservar la cuenta inactiva y la invitación para reintentar; el mensaje de éxito solo confirma aceptación del envío por Auth0. La desactivación cancela una invitación pendiente incluso si ya se estaba enviando: un resultado tardío no puede reactivar la cuenta. Las pruebas automatizadas usan un proveedor simulado y una base PostgreSQL temporal; no sustituyen la prueba real del correo y Universal Login tras configurar Auth0. La configuración administrativa se detalla en el README.

En la prueba manual informada el 17 de noviembre de 2026, retirar el permiso de Auth0 conservó el acceso de la sesión abierta. Después de cerrar sesión, el siguiente intento de acceso terminó en el callback con `400` y el mensaje `authorization response from the server is an error`. El resultado es coherente con el rechazo del inicio de sesión por Auth0. El mensaje es genérico y se puede contrastar con los registros de Auth0 para identificar su causa. La revocación inmediata de sesiones abiertas continúa pendiente.

## Rutas públicas

| Método y ruta | Entrada | Respuesta |
| --- | --- | --- |
| `GET /` | — | `200` con el sitio público cuando el frontend está compilado. La API conserva su respuesta inicial si todavía no existe la compilación web. |
| `GET /health` | — | `200` con `{"status":"ok"}`. Comprueba que el servidor responde. |
| `GET /api/catalogos/secciones` | Parámetro opcional `limite`, entero de 1 a 100. | `200` con un arreglo de secciones activas, ordenadas por `orden` y luego por `nombre_seccion`. Cada elemento contiene `id_seccion` (UUID), `nombre_seccion` (texto) y `orden` (entero). Sin límite devuelve todas. Sin resultados devuelve `[]`. |

Un límite inválido o un parámetro desconocido devuelve `400`. NestJS incluye el código HTTP y la lista de problemas. Por ejemplo, para `?limite=0`:

```json
{
  "message": ["limite debe ser un entero entre 1 y 100"],
  "error": "Bad Request",
  "statusCode": 400
}
```

En desarrollo, CORS permite `http://localhost:3000` y `http://127.0.0.1:3000` por defecto. Para usar otro origen, definir `CORS_ORIGINS` con las direcciones exactas separadas por comas en `03_Desarrollo/.env` y reiniciar la API. En producción se requiere una lista explícita para permitir peticiones del navegador desde otro origen. La API habilita credenciales para esos orígenes.

Con PostgreSQL y la API en marcha, ejecutar desde PowerShell:

```powershell
curl.exe -i "http://127.0.0.1:3000/api/catalogos/secciones?limite=2"
curl.exe -i "http://127.0.0.1:3000/api/catalogos/secciones?limite=0"
```

## Autorización del panel

Auth0 comprueba el permiso de entrada `acceso_portal`. En cada ruta interna protegida, NestJS verifica la sesión del portal y consulta el rol asignado en PostgreSQL. Los módulos con rutas protegidas importan `AccesoModule` y aplican `@RequierePermiso(...)` a cada operación. El servicio de cada módulo debe comprobar también las condiciones del recurso, como la propiedad de la noticia y su estado editorial.

| Rol | Editar noticias propias, enviar a revisión, solicitar cambios y enviar a papelera | Resolver revisiones y solicitudes, y despublicar | Gestionar usuarios, catálogos y publicidad |
| --- | --- | --- | --- |
| Editor | Permitido | 403 | 403 |
| Supervisor | 403 | Permitido | 403 |
| Superadministrador | 403 | Permitido (global) | Permitido |

Una sesión ausente o vencida recibe `401`. Un rol desconocido recibe `403`. La consulta de sesión usa el guard en la API actual. Las pruebas HTTP comprueban la matriz con rutas de prueba y una sesión simulada. Los endpoints de escritura editorial y administrativa se integrarán con este control al implementarlos.

## Gestión de secciones y categorías

El Superadministrador administra ambos catálogos mediante el permiso `gestionar_catalogos`. Los listados públicos contienen los elementos disponibles para selección. Las consultas administrativas incluyen activos e inactivos.

| Método y ruta | Acceso | Resultado |
| --- | --- | --- |
| `GET /api/catalogos/secciones` | Público | Secciones activas. Conserva el contrato existente. |
| `GET /api/catalogos/categorias` | Público | Categorías activas cuya sección esté activa. |
| `GET /api/catalogos/administracion/secciones` | Superadmin | Secciones activas e inactivas. |
| `GET /api/catalogos/administracion/categorias` | Superadmin | Categorías activas e inactivas, incluso bajo secciones inactivas. |
| `GET /api/catalogos/secciones/:id` | Superadmin | Detalle de una sección. |
| `GET /api/catalogos/categorias/:id` | Superadmin | Detalle de una categoría. |
| `POST /api/catalogos/secciones` | Superadmin | Crear una sección activa. Devuelve `201`. |
| `POST /api/catalogos/categorias` | Superadmin | Crear una categoría activa en una sección activa. Devuelve `201`. |
| `PATCH /api/catalogos/secciones/:id` | Superadmin | Modificar nombre, orden o estado activo. |
| `PATCH /api/catalogos/categorias/:id` | Superadmin | Modificar nombre, orden o estado activo, conservando su sección. |
| `DELETE /api/catalogos/secciones/:id` | Superadmin | Eliminar sección inactiva sin categorías ni versiones de noticias asociadas. |
| `DELETE /api/catalogos/categorias/:id` | Superadmin | Eliminar categoría inactiva sin versiones de noticias asociadas. |
| `DELETE /api/catalogos/etiquetas/:id` | Superadmin | Eliminar etiqueta inactiva sin asociaciones a versiones. |

Las eliminaciones reciben `{ "nombre_confirmacion": "nombre exacto" }`, validado sin ignorar mayúsculas ni espacios adicionales. Responden `200` con `{id, tipo, eliminado: true}`; confirmación incorrecta `400`, registro activo o en uso `409`, registro inexistente `404`. No se eliminan categorías en cascada. La transacción vuelve a comprobar al Superadministrador activo, bloquea el registro, protege las referencias con FK y conserva `catalogo_eliminado` en la auditoría; si falla el registro del evento se revierte la eliminación. Ninguna prueba ejecuta eliminaciones en los catálogos reales del proyecto.

Los listados aceptan `limite` entre 1 y 100. Los listados de categorías aceptan además `id_seccion` con un UUID. Se ordenan por `orden` ascendente y nombre. Los listados de categorías devuelven `id_categoria`, `id_seccion`, `nombre_categoria`, `orden` y `activo`. Las consultas administrativas y los detalles de secciones devuelven `id_seccion`, `nombre_seccion`, `orden` y `activo`.

### Crear una sección

Enviar un cuerpo JSON como el siguiente a `POST /api/catalogos/secciones`.

```json
{
  "nombre_seccion": "Cultura",
  "orden": 1
}
```

El servidor genera `id_seccion`. Para crear una categoría, copiar ese identificador en `id_seccion` y enviar el cuerpo a `POST /api/catalogos/categorias`.

```json
{
  "id_seccion": "<UUID de la sección>",
  "nombre_categoria": "Artes",
  "orden": 1
}
```

Los nombres se recortan en sus extremos y deben contener texto. El orden debe ser un entero mayor o igual que cero. Se aplica la unicidad existente en PostgreSQL, nombre de sección único y nombre de categoría único dentro de su sección. La comparación de nombres distingue mayúsculas y minúsculas según el esquema actual.

### Modificar y desactivar

Enviar únicamente los campos que se quieren cambiar mediante `PATCH`. Por ejemplo, `{"orden":2}` cambia el orden y `{"activo":false}` desactiva el registro. `{"activo":true}` lo reactiva.

Desactivar conserva los identificadores y relaciones con las noticias existentes. Al desactivar una sección, sus categorías dejan de aparecer en el listado público. Cada categoría conserva su propio indicador de actividad. Al reactivar la sección vuelven a estar disponibles sus categorías activas. Reactivar una categoría requiere que su sección esté activa.

La sección de una categoría se conserva durante la modificación para proteger las relaciones compuestas que utilizan las versiones de noticias. Para clasificar contenido en otra sección, crear o utilizar una categoría de esa sección.

### Respuestas y comprobaciones

La API devuelve `400` para campos desconocidos, UUID inválidos, nombres vacíos, valores nulos o un orden inválido. Devuelve `404` si el registro o sección de destino no existe y `409` por un nombre duplicado o por intentar crear o reactivar una categoría en una sección inactiva. Las rutas administrativas exigen sesión vigente y rol Superadmin, con respuestas `401` y `403` respectivamente.

Las escrituras se realizan en transacciones serializables. Si hay un conflicto entre escrituras concurrentes, el servicio reintenta hasta tres veces antes de devolver `409`.

Para ejecutar las pruebas con la base local, levantar PostgreSQL y ejecutar desde `03_Desarrollo` en PowerShell.

```powershell
docker compose up -d postgres
$env:PRUEBAS_POSTGRES = '1'
$env:NODE_OPTIONS = '--experimental-vm-modules'
pnpm.cmd --filter api run test:e2e --runInBand
Remove-Item Env:PRUEBAS_POSTGRES
Remove-Item Env:NODE_OPTIONS
```

La opción de módulos de Node permite a Jest cargar el motor de Prisma. Las pruebas crean datos identificados con UUID y los retiran al terminar. Simulan la identidad del personal dentro del servidor de pruebas y ejecutan las operaciones del catálogo sobre PostgreSQL real.

Las pruebas HTTP con PostgreSQL comprueban persistencia, modificación, unicidad, relaciones, desactivación, reactivación y restricciones de acceso.

## Gestión de etiquetas

| Método y ruta | Acceso | Resultado |
| --- | --- | --- |
| `GET /api/catalogos/etiquetas` | Público | Etiquetas activas ordenadas por nombre normalizado. |
| `GET /api/catalogos/administracion/etiquetas` | Superadmin | Etiquetas activas e inactivas. |
| `GET /api/catalogos/etiquetas/:id` | Superadmin | Detalle, incluido el estado activo. |
| `POST /api/catalogos/etiquetas` | Superadmin | Crear una etiqueta activa. Devuelve `201`. |
| `PATCH /api/catalogos/etiquetas/:id` | Superadmin | Modificar nombre o estado activo. |

Enviar `{"nombre_etiqueta":"Música urbana"}` para crear y `{"activo":false}` para desactivar. La modificación acepta `nombre_etiqueta` y `activo`. Se devuelven `id_etiqueta`, `nombre_etiqueta`, `nombre_normalizado_etiqueta` y `activo`.

El nombre visible se normaliza con Unicode NFKC, se recortan los extremos y los espacios consecutivos se convierten en uno. La clave de unicidad convierte además las letras a minúsculas. Por ejemplo, `Música urbana` y `  MÚSICA   URBANA ` representan la misma etiqueta. Se conservan tildes y `ñ`. Las etiquetas inactivas conservan su nombre único y pueden reactivarse.

Ambos listados aceptan `limite` entre 1 y 100 y `buscar`, que busca una coincidencia parcial en el nombre normalizado. Por ejemplo, `GET /api/catalogos/etiquetas?buscar=música&limite=10`. Los errores utilizan los mismos códigos que los otros catálogos, incluidos `409` por duplicados, `404` para registros inexistentes y `400` para datos inválidos.

## Carga inicial y pruebas de catálogos

El archivo `03_Desarrollo/apps/api/prisma/carga_datos_iniciales.sql` contiene los tres roles, las cuatro secciones y las 16 categorías del catálogo editorial. Se ejecuta mediante `pnpm.cmd --filter api exec prisma db execute --file prisma/carga_datos_iniciales.sql` desde `03_Desarrollo`. Utiliza una transacción y omite los registros que ya existen. Al repetirlo, conserva identificadores, nombres, orden y estado de los registros existentes. Las etiquetas se incorporan mediante la API según las necesidades editoriales.

Verificación del cierre del día 09, 17 de noviembre de 2026, 24 pruebas HTTP y 2 pruebas unitarias aprobadas, compilación y análisis estático correctos. Las pruebas incluyen creación simultánea de etiquetas equivalentes y rechazo de duplicados. La carga inicial se ejecutó dos veces y se compararon los registros completos, permanecieron tres roles, cuatro secciones y 16 categorías con los mismos datos e identificadores.

### Colección de Postman

Importar `03_Desarrollo/apps/api/test/catalogos.postman_collection.json`. Contiene 36 solicitudes con comprobaciones de estado HTTP y captura automática de los identificadores creados. Su estructura, variables y sintaxis de scripts fueron verificadas. La ejecución manual desde la interfaz de Postman queda disponible para la revisión del usuario.

1. Levantar PostgreSQL y la API. Mantener `base_url` como `http://localhost:3000`.
2. Iniciar sesión en el navegador mediante `http://localhost:3000/api/auth/login`.
3. Abrir `http://localhost:3000/api/auth/sesion` y comprobar el rol. En las herramientas del navegador, pestaña Red o Network, seleccionar esa petición y copiar el valor completo del encabezado de solicitud `Cookie`.
4. Pegar ese valor en la variable local `cookie_sesion` de la colección. La cookie permite usar la sesión del personal. Conservarla localmente y renovar el valor al cerrar o vencer la sesión. El archivo de la colección guarda esta variable vacía.
5. Ejecutar las carpetas `01 - Consultas públicas` y `02 - Personal autenticado`.
6. Con una cuenta Superadmin, ejecutar en orden la carpeta `03 - Superadmin - ejecutar en orden`. Crea registros con un sufijo de prueba, verifica duplicados, filtros y modificaciones, y los desactiva al terminar. Los registros de prueba quedan conservados en la consulta administrativa.
7. Con una cuenta Editor y luego Supervisor, renovar `cookie_sesion` y ejecutar `04 - Editor o Supervisor - accesos denegados`. Se espera `403`.
8. Ejecutar `05 - Sin sesión`. Se espera `401`. Cada solicitud tiene deshabilitadas las cookies automáticas y envía la cookie indicada explícitamente cuando corresponde.

El inicio de sesión se realiza en el navegador. La carpeta de cada rol utiliza su sesión real. Las pruebas HTTP automatizadas simulan la identidad dentro del servidor de pruebas y usan PostgreSQL real para las operaciones del catálogo.

## Multimedia editorial

### Configuración y comprobación

La cuenta de Cloudinary pertenece al proyecto y la administra el Superadministrador. Configurar `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET` en `03_Desarrollo/.env`. El archivo está excluido de Git y `.env.example` conserva esas variables vacías. Las credenciales permanecen en el servidor. Las cargas se firman desde NestJS y no requieren un preset de cargas sin firma.

Desde `03_Desarrollo`, ejecutar:

```powershell
pnpm.cmd --filter api run cloudinary:comprobar
```

El comando realiza un `ping` autenticado de solo lectura, sin subir archivos ni conectar con PostgreSQL. `CloudinaryModule` proporciona el servicio del proveedor por separado; `MultimediaModule` añade autenticación, recepción de archivos y persistencia. Una configuración incompleta impide crear el servicio. Los fallos de comunicación se expresan mediante mensajes controlados sin credenciales ni errores originales del SDK. El tiempo de espera es 10 segundos para el ping y 15 para carga o limpieza.

### Rutas y permisos

| Método y ruta | Acceso | Entrada y resultado |
| --- | --- | --- |
| `POST /api/multimedia/imagenes/preparar` | Retirada en Bloque 01 | 404; no se realiza conversión. |
| `POST /api/multimedia/imagenes` | Editor, permiso `editar_noticias_propias` | `multipart/form-data` con `archivo`, `credito_origen` e `id_operacion` UUID. Devuelve `201` con el recurso registrado. |
| `GET /api/multimedia/imagenes` | Personal, permiso `consultar_multimedia` | Biblioteca personal de imágenes activas subidas por la cuenta autenticada. Admite paginación. |
| `GET /api/multimedia/imagenes/:id` | Personal, permiso `consultar_multimedia` | UUID del recurso. Devuelve `200` o `404` si la imagen no está disponible o pertenece a otra cuenta. |
| `POST /api/multimedia/imagenes/validar` | Editor | Ruta auxiliar conservada durante el desarrollo. Recibe únicamente `archivo`; devuelve `200` con `valida`, formato, tamaño y dimensiones. No contacta al proveedor ni guarda registros. |

La consulta de biblioteca devuelve únicamente los recursos registrados por la cuenta autenticada, incluido el total paginado. Solo Editor puede cargar y validar imágenes. Una sesión ausente o vencida recibe `401`; un rol sin permiso recibe `403`. La identidad del registrador se obtiene de la sesión del servidor. No se acepta desde el formulario. Solo se pueden seleccionar imágenes propias. Se conservan los usos ya vinculados a versiones antes de separar las bibliotecas, pero no se pueden reutilizar imágenes ajenas en otro tema. El Supervisor revisa las imágenes de la noticia mediante la versión, sin consultar la biblioteca del Editor. Las cargas nuevas tienen entrega autenticada mediante la API; la privacidad externa de los recursos heredados requiere migración autorizada.

### Archivo original antes de guardar

El modal compartido muestra el archivo elegido y sus dimensiones, sin alterar sus bytes. Se exige crédito y se solicita la carga con un UUID idempotente. No existe conversión automática ni manual. El detalle definitivo de cuotas y privacidad aparece en **Multimedia y almacenamiento — Bloque 01**.

### Validación y registro

Se aplica RF-018: JPEG, PNG o WebP hasta **2 000 000 bytes** inclusive. Desde el ajuste del 24 de noviembre de 2026, toda nueva carga exige como mínimo **600 píxeles de ancho y 600 de alto**, inclusive. Si cualquiera de las dos dimensiones es menor, tanto la ruta de carga como la de validación devuelven `400` con `La imagen debe medir al menos 600 × 600 píxeles.`, antes de contactar Cloudinary o registrar el recurso. Las imágenes ya registradas se conservan; esta regla no modifica sus archivos ni sus usos históricos. El límite de recepción se comprueba durante la carga; después se detectan formato y dimensiones y se decodifica la imagen con Sharp para detectar contenido dañado. El MIME declarado debe coincidir con el formato detectado. GIF, SVG y vídeos quedan fuera de esta carga; los vídeos editoriales corresponden a YouTube.

`credito_origen` es obligatorio, se recorta y admite hasta 500 caracteres Unicode. Representa al autor o fuente original, diferente del usuario que carga. No se aceptan URL, identificador externo, proveedor, dimensiones ni identidad del registrador aportados por el cliente. Esos datos proceden de la sesión, del archivo validado y de la respuesta comprobada del proveedor.

Cada carga genera un UUID nuevo bajo `portal-noticias/editorial/`, con sobrescritura deshabilitada. El servidor comprueba que el proveedor conserve ese identificador. También verifica formato, tamaño, dimensiones y dirección HTTPS de la cuenta de Cloudinary antes de crear `recurso_multimedia`. El formato `jpg` devuelto por Cloudinary se normaliza a `jpeg` para compararlo con Sharp.

La respuesta incluye `id_recurso_multimedia`, `id_usuario_registrador`, `tipo`, `proveedor`, `ubicacion`, `formato`, `tamano_bytes`, `ancho_px`, `alto_px`, `credito_origen`, `creado_en` y `activo`. Conserva los campos del modelo existente y no contiene credenciales ni la respuesta completa del SDK.

Un archivo ausente, dañado, de formato incorrecto, crédito inválido, campos desconocidos o UUID inválido recibe `400`. Exceder el tamaño recibe `413`. Un fallo de Cloudinary o metadatos inconsistentes recibe `502`; una cuota insuficiente, referencia existente o reintento pendiente recibe `409`. Los resultados inciertos conservan la operación persistente y la reserva hasta confirmar ausencia física. La biblioteca permite eliminación física confirmada cuando no hay referencias, según el contrato definitivo del Bloque 01.

### Recuperación de la biblioteca

`GET /api/multimedia/imagenes` admite `pagina` de 1 a 999999 y `limite` de 1 a 100, con valores iniciales 1 y 20. Rechaza parámetros desconocidos, repetidos o inválidos. Devuelve `pagina`, `limite`, `total`, `total_paginas` y `elementos`, ordenados por fecha de creación descendente y UUID ascendente. El conteo y la página utilizan una transacción de lectura repetible. Una página fuera de rango contiene un arreglo vacío y conserva el total real.

Los listados y detalles se leen desde PostgreSQL sin pedir metadatos a Cloudinary en cada consulta. Excluyen recursos inactivos, vídeos y proveedores distintos de Cloudinary. La dirección `ubicacion` es una ruta interna de la API con comprobación de acceso, sin localizadores del proveedor.

### Asociar imágenes a versiones

| Método y ruta | Resultado |
| --- | --- |
| `GET /api/noticias/:id/versiones/:idVersion/imagenes` | `200` con `id_version_noticia` e `imagenes`, incluyendo los datos del recurso y los metadatos de cada uso. Permite consultar versiones anteriores propias. |
| `PUT /api/noticias/:id/versiones/:idVersion/imagenes` | `200` con el mismo formato. Reemplaza de forma atómica el conjunto de imágenes de la versión indicada. |

Ambas rutas requieren sesión de Editor y el permiso `editar_noticias_propias`. No permiten consultar recursos editoriales de noticias ajenas ni de Papelera. La escritura se limita a la versión más reciente en Borrador o Devuelta, siempre que no sea la versión pública. Las consultas de la biblioteca del personal no habilitan estas rutas a Supervisor ni Superadmin.

Enviar el conjunto completo de imágenes que debe conservar la versión:

```json
{
  "imagenes": [
    {
      "id_recurso_multimedia": "<UUID de una imagen de la biblioteca>",
      "funcion": "portada",
      "texto_alternativo": "Descripción accesible de la escena",
      "credito": "Fotografía: autora o fuente",
      "pie": "Pie editorial opcional"
    }
  ]
}
```

`imagenes` es obligatorio y admite hasta 100 usos por solicitud. Sus funciones son `portada`, `contenido` o `galeria`. Se puede usar el mismo recurso como portada y en otra función, pero no repetirlo con la misma función. `texto_alternativo` y `credito` son obligatorios, se recortan y admiten hasta 1000 y 500 caracteres Unicode, respectivamente. `pie` es opcional, admite nulo y hasta 2000 caracteres. `orden` es un entero positivo de hasta 2147483647; es obligatorio en galería. No se aceptan propiedades desconocidas ni valores nulos para los campos obligatorios.

Solo se asocian imágenes activas de Cloudinary con formato, tamaño y dimensiones válidos. Pueden haber sido cargadas por otro Editor. Sus metadatos técnicos y crédito de origen permanecen en la biblioteca, y texto alternativo, crédito y pie se guardan por separado en `uso_recurso_version`.

Se permite una sola portada por versión y se comprueban ambas dimensiones mínimas de **1280 × 720 con proporción exacta 16:9 píxeles**. Una imagen que cumpla el mínimo general de carga de 600 × 600 pero no el de portada puede usarse en contenido o galería. Los recursos anteriores al ajuste de dimensiones se conservan y no se revalidan retroactivamente al consultar la biblioteca. Una galería admite hasta diez imágenes con posiciones distintas; si la versión tiene formato `galeria`, su portada debe pertenecer a la selección de galería. Un borrador puede guardarse incompleto, incluso sin portada o con una sola imagen de galería. El mínimo de dos imágenes de galería y la obligatoriedad de portada por formato corresponden a los mínimos del envío a revisión de RF-020, que se incorporarán con ese flujo.

Enviar `{"imagenes":[]}` desvincula las imágenes de esa versión editable, conservando los originales en la biblioteca y los usos de versiones anteriores u otras noticias. La sustitución conserva los usos de vídeo existentes. No hay una operación de borrado de originales; las claves foráneas impiden eliminar físicamente recursos asociados.

Los errores de selección, metadatos o portada reciben `400`; una noticia, versión ajena o recurso editorial no disponible recibe `404` en las rutas de versión; versiones anteriores, bloqueadas o públicas reciben `409`. Una imagen inexistente, inactiva o no válida dentro del cuerpo de escritura recibe `400`. Sesión ausente y rol incorrecto reciben `401` y `403`.

La escritura comparte el bloqueo de cuenta con el guardado editorial y bloquea también la noticia. Los futuros cambios de revisión y publicación deben compartir ese bloqueo de noticia. Se reemplazan los usos, se actualizan las fechas de la noticia y versión y se registra `imagenes_version_guardadas` en una transacción. El campo `detalle` del historial conserva los conjuntos anterior y nuevo. Si falla cualquier paso, incluidas la auditoría o las restricciones de PostgreSQL, se revierte toda la operación. Ante escrituras simultáneas, se aplica cada conjunto de forma serial y prevalece el último que termina; no se fusionan conjuntos enviados por dos pestañas.

El detalle y el listado de noticias incluyen ahora `versiones[].usos_multimedia`, con sus recursos y metadatos, para que el futuro formulario pueda recuperar la selección guardada.

### Pruebas y cierre del día 12

El 24 de noviembre de 2026 se cerró el alcance de API del día 12 con **80 pruebas HTTP y nueve unitarias aprobadas**, compilación, comprobación de tipos y análisis estático completos. Las 42 pruebas HTTP del día 11 siguen incluidas. Se agregaron 15 pruebas de biblioteca con PostgreSQL real y Cloudinary simulado, 20 de asociación e historial por versión, y tres de integración con Cloudinary y PostgreSQL reales.

Se comprobaron el límite exacto y excedido de tamaño, formatos y archivos dañados, crédito Unicode, permisos, reutilización propia, aislamiento entre editores, conservación de usos anteriores, páginas, portada con ambas dimensiones, galerías ordenadas, sustitución y desvinculación, versiones antiguas/públicas/bloqueadas, Papelera, UUID en mayúsculas, concurrencia y bloqueo de borrado físico de recursos asociados. La prueba de fallo de auditoría verifica que se reviertan los usos y las fechas ya modificados dentro de la transacción.

La integración real sube JPEG, PNG y WebP, registra sus metadatos, crea un borrador, asocia la imagen como portada, recupera la selección, descarga el archivo y compara sus bytes. Al terminar se retiran archivos, asociaciones, noticias y cuentas temporales. La identidad del personal se simula dentro de los servidores de pruebas, sin incorporar un mecanismo de acceso alternativo en la API normal. El inicio de sesión real del Editor y la recepción/validación desde el navegador también fueron comprobados manualmente durante el desarrollo del 23 de noviembre.

Desde `03_Desarrollo`, ejecutar las pruebas ordinarias con PostgreSQL:

```powershell
$env:PRUEBAS_POSTGRES = '1'
$env:NODE_OPTIONS = '--experimental-vm-modules'
pnpm.cmd --filter api run test:e2e --runInBand
```

Para incluir la integración real, definir también `$env:PRUEBAS_CLOUDINARY = '1'` antes de ejecutar el comando. Esta opción hace cargas reales y las retira al terminar. Sin ella, esas tres pruebas se omiten. Retirar las variables de pruebas de la terminal al finalizar.

Quedan implementadas la configuración, validación, carga, registro, recuperación, asociación a versiones, portada y conservación de metadatos e historial, sin cambios en el esquema de Prisma. El repositorio incluye la API y una primera aplicación web de acceso del personal. La interfaz de biblioteca, el formulario y Jodit corresponden a la construcción de los siguientes recorridos del panel. La publicación y sus mínimos editoriales pertenecen al flujo de revisión posterior.

### Colección de Postman de multimedia

Importar `03_Desarrollo/apps/api/test/multimedia.postman_collection.json`. Sus 12 solicitudes permiten comprobar la sesión, validar/subir una imagen, consultar la biblioteca, crear un borrador, elegir y recuperar su portada y desvincularla conservando el recurso. La estructura JSON y la sintaxis de sus scripts se verificaron; la ejecución desde la interfaz de Postman queda disponible para revisión manual.

Usar una sesión real de Editor y completar `cookie_sesion` localmente con el procedimiento de las colecciones anteriores. Seleccionar un archivo JPEG/PNG/WebP de hasta 2 MB y al menos 1280 × 720 con proporción exacta 16:9 en las solicitudes de formulario. Completar `credito_imagen`. Las respuestas de carga y creación de borrador capturan sus UUID automáticamente. Crear el borrador solo si hay menos de cinco activos; alternativamente, indicar los UUID de un borrador propio existente. La última operación de desvinculación deja el recurso y el borrador de prueba conservados. La colección exportada mantiene vacías las credenciales de sesión.

## Borradores de noticias

El Editor crea y consulta sus propias noticias desde el panel. El guard valida la sesión y el permiso `editar_noticias_propias`. La identidad interna del Editor se obtiene en el servidor a partir de la sesión, y el servidor asigna `id_usuario_editor`.

| Método y ruta | Entrada | Resultado |
| --- | --- | --- |
| `POST /api/noticias/borradores` | `{"titulo":"Título inicial"}` | `201`, noticia sin publicar con su primera versión en Borrador. |
| `GET /api/noticias/borradores` | `pagina`, `limite`, `buscar` y `estado_trabajo` opcionales | `200`, página de noticias propias cuya última versión esté en Borrador o Devuelta, excluyendo Papelera. |
| `GET /api/noticias/:id_noticia` | UUID de la noticia | `200`, detalle propio con la última versión y sus firmas ordenadas. Permite consultar también una versión pendiente de aprobación. |
| `PATCH /api/noticias/:id_noticia/borrador` | Campos que se quieren guardar | `200`, noticia con su versión de trabajo actualizada. |

La creación exige únicamente `titulo`, con texto y hasta 140 caracteres tras recortar los extremos. El servidor genera el slug a partir del título, las fechas de creación y la primera versión. Los demás campos se completan mediante `PATCH`. Los slugs con UUID de noticias creadas durante el avance inicial se conservan.

### Campos editables de la versión

| Campo | Regla de guardado |
| --- | --- |
| `titulo` | Opcional en la modificación. Si se envía, texto no vacío hasta 140 caracteres. |
| `antetitulo` | Texto opcional. `null` permite vaciarlo. |
| `resumen_breve` | Texto opcional hasta 300 palabras, contadas por espacios o saltos de línea. `null` permite vaciarlo. |
| `id_seccion` | UUID de una sección activa al cambiar la selección. Puede quedar vacío mientras se prepara el borrador. |
| `id_categoria` | UUID de una categoría activa perteneciente a la sección seleccionada. Puede quedar vacío. Una categoría seleccionada requiere sección. |
| `fecha_hecho` | Fecha real de calendario con formato `AAAA-MM-DD`. `null` permite vaciarla. Es independiente de las fechas que registra el servidor. |
| `formato` | `nota`, `video`, `galeria` o `columna`. Puede quedar vacío mientras se prepara el borrador inicial. Los cambios de formato requieren Borrador y una noticia sin versión pública. |
| `id_firmas_autoras` | Arreglo de hasta tres UUID distintos de firmas editoriales activas, en orden de aparición. `[]` retira las firmas de la versión de trabajo. |
| `cuerpo_html` | HTML opcional, saneado en el servidor antes de guardar. `null` permite vaciarlo. |
| `fuentes` | Texto opcional de fuentes o referencias. Se recorta; `null` permite vaciarlo. |
| `video_youtube_url` | Referencia principal HTTPS de YouTube, hasta 2048 caracteres. Requiere formato `video`. Se comprueba y normaliza antes de persistir. `null` desvincula el principal. |
| `id_etiquetas` | Hasta 50 UUID distintos de etiquetas activas, asociados a esta versión. `[]` retira la selección. |

Las firmas representan la autoría pública. El usuario Editor identifica a quien gestiona la noticia. La versión guarda el nombre público, biografía y referencia de foto de cada firma seleccionada para conservar esa información aunque después cambie la ficha de la firma. Las firmas deben existir previamente en `firma_editorial`; el día 13 incorpora rutas de consulta y registro de esas identidades públicas.

Enviar únicamente los campos que se quieren modificar. Los campos omitidos conservan su valor. Para cambiar de sección, enviar también una categoría de esa sección o `id_categoria:null`. Se conservan las selecciones históricas inactivas mientras no se cambie la clasificación.

La respuesta incluye los campos de la noticia y `versiones`, un arreglo con la última versión, cuyo arreglo `autores` está ordenado por posición. Mantiene separados `estado_publicacion` y `estado_trabajo`. Las fechas de creación y actualización se registran en el servidor. La respuesta de sesión conserva su contrato público con `autenticado`, `nombre` y `rol`.

### Permisos y consistencia del guardado

Supervisor y Superadmin reciben `403` en estas rutas. Una sesión ausente o vencida recibe `401`. Una noticia ajena, inexistente o en Papelera devuelve `404`. Campos inválidos, UUID incorrectos, fechas imposibles, firmas inválidas o una clasificación incompatible devuelven `400`.

La edición requiere que la última versión esté en `borrador` o `devuelta`. Una versión pendiente, cerrada o seleccionada como versión pública devuelve `409` al intentar modificarla. La creación de un nuevo tema genera una noticia independiente. La corrección de una publicación utilizará el flujo de autorización del Supervisor definido en los requisitos.

Cada Editor puede mantener hasta cinco temas cuya última versión esté en Borrador o Devuelta fuera de Papelera. Alcanzar el límite devuelve `409`. El guardado bloquea la fila del Editor dentro de una transacción, comprueba su cuenta activa y su rol y conserva el límite ante creaciones simultáneas. Los cambios de contenido, las firmas, las fechas y el evento de historial se guardan juntos. Un fallo en una firma o relación revierte la operación completa.

Guardar un borrador modifica la versión de trabajo existente. La creación inicial y cada guardado registran actor, fecha, noticia y versión mediante los eventos `borrador_creado` y `borrador_guardado`.

### Verificación del día 10

El 18 de noviembre de 2026 pasaron 32 pruebas HTTP, incluidas las de catálogos y permisos anteriores, y dos pruebas unitarias. Se verificaron creación, persistencia, consulta, edición, paginación, firmas y orden, validaciones de fecha y texto, rechazo de temas ajenos, bloqueo de versiones pendientes, conservación de la versión pública y exclusión de Papelera. Ocho creaciones simultáneas del mismo Editor produjeron cinco borradores y tres rechazos por límite.

La verificación usa identidades simuladas dentro del servidor de pruebas y PostgreSQL real. Los registros de prueba se retiran al finalizar.

### Colección de Postman para borradores

Importar `03_Desarrollo/apps/api/test/borradores.postman_collection.json`. Es una colección independiente, llamada **Portal de Noticias - Borradores día 10**, que se puede utilizar junto a la colección de catálogos. Contiene 46 solicitudes distribuidas en siete carpetas.

| Carpeta | Sesión y preparación | Comprobaciones |
| --- | --- | --- |
| 01 · Editor, ejecutar en orden | `cookie_editor` con una sesión de Editor y un cupo disponible. | Consultar sesión, crear, clasificar, guardar, volver a consultar, listar y vaciar un campo opcional. Captura automáticamente los UUID de la noticia, versión, sección y categoría. |
| 02 · Editor, después de 01 | Usar el tema creado por 01 y la misma sesión Editor. | Validar título, resumen, fechas, formato, categoría, firmas, propietario, estado, paginación e identificadores. Los rechazos deben conservar el título guardado. |
| 03 · Supervisor | `cookie_supervisor` con sesión Supervisor. | `403` al intentar crear, listar, consultar o editar borradores. |
| 04 · Superadmin | `cookie_superadmin` con sesión Superadmin. | `403` en las cuatro operaciones de borradores. |
| 05 · Sin sesión | Solicitudes sin encabezado Cookie. | `401` en las cuatro operaciones. |
| 06 · Opcional, firma existente | Sesión Editor e `id_firma_editorial` con UUID de una firma activa. | Asignar la firma, consultar su persistencia y retirarla de la versión de prueba. |
| 07 · Opcional, otro Editor | `cookie_otro_editor` con una cuenta Editor distinta de la propietaria. | Comprobar rol y rechazar con `404` la consulta y edición de la noticia ajena. |

Configurar las variables de sesión con el valor completo del encabezado Cookie de cada cuenta, incluido el nombre y todas las partes si la cookie está dividida. Por ejemplo, `appSession=...`. Las variables exportadas están vacías. Los GET carecen de cuerpo y las solicitudes tienen deshabilitadas las cookies automáticas.

Ejecutar por carpetas. En 01, consultar primero la cantidad de borradores y continuar con la creación cuando haya menos de cinco. Cada ejecución de la solicitud de creación agrega un borrador y actualiza los identificadores de esta colección. El borrador de la prueba manual permanece guardado. Las pruebas 02 a 07 utilizan el identificador capturado en 01. Las dos carpetas opcionales requieren sus datos específicos antes de ejecutarlas.

En la verificación adicional se ejecutaron las 46 solicitudes y sus scripts de respuesta mediante el servidor automatizado con identidades simuladas y PostgreSQL real. El conjunto alcanzó 33 pruebas HTTP aprobadas. Esta comprobación incluye la captura y sustitución de variables y las validaciones de contenido de la colección. La ejecución en la interfaz de Postman con las sesiones reales corresponde a la revisión manual.

## Desactivar una cuenta y retirar su acceso al panel

`PATCH /api/usuarios/:id/desactivar` requiere una sesión vigente con permiso `gestionar_usuarios`, correspondiente al Superadministrador. El identificador es el UUID interno `usuario.id_usuario`. La petición se envía sin cuerpo.

La operación desactiva la cuenta interna, revoca sus sesiones abiertas de todas las identidades vinculadas y registra el actor y la acción `usuario_desactivado` en el historial administrativo. Se realiza en una transacción. Conserva los registros de la cuenta, sus identidades, noticias, versiones y firmas. El backend aplica el bloqueo en la siguiente petición protegida. Las operaciones que ya habían sido autorizadas y estaban en ejecución pueden finalizar.

La respuesta `200` contiene `id_usuario`, `activo:false` y `sesiones_revocadas`. Repetir la petición sobre una cuenta ya desactivada mantiene el bloqueo y devuelve la cantidad de sesiones adicionales revocadas, que normalmente será cero. El historial registra la acción cuando se cambia el estado o se revocan sesiones adicionales.

Se devuelve `401` por sesión ausente o vencida, `403` si falta el permiso o la cuenta del actor está inactiva, `400` por UUID inválido, `404` por usuario inexistente y `409` al intentar desactivar al último Superadministrador activo. Un Superadministrador puede desactivar su propia cuenta cuando existe otro Superadministrador activo, y perderá el acceso en la siguiente petición.

El registro de nuevas sesiones comparte el bloqueo de la cuenta con la desactivación y vuelve a comprobar su estado dentro de la transacción. De este modo, un inicio de sesión concurrente con la desactivación termina con la sesión revocada o sin registrar una sesión nueva. Se utiliza el esquema de datos existente.

Esta operación queda disponible en la API para su integración con la pantalla de usuarios. La empresa sigue gestionando el rol de entrada en Auth0. El flujo descrito aquí se ejecuta cuando el Superadministrador desactiva la cuenta mediante la API del portal.

Verificación del 18 de noviembre de 2026, 37 pruebas HTTP y tres pruebas unitarias aprobadas. Las pruebas de desactivación usan PostgreSQL y el servicio real de sesiones del portal, con identidades de autenticación simuladas en el servidor de pruebas. Cubren permisos, revocación de sesiones de dos métodos de acceso, bloqueo posterior, conservación de contenido, repetición segura, inicio de sesión concurrente y protección del último Superadministrador. Las cuentas de prueba se retiran al terminar.

## Validaciones editoriales y listado filtrado del día 11

### Filtros y páginas de borradores

`GET /api/noticias/borradores` mantiene la sesión y los permisos de Editor definidos anteriormente. Consulta exclusivamente sus temas fuera de Papelera y evalúa los filtros sobre la versión más reciente de cada noticia.

| Parámetro | Uso |
| --- | --- |
| `buscar` | Texto no vacío, recortado en sus extremos. Coincidencia parcial en el título de la última versión, sin distinguir mayúsculas y minúsculas. Conserva la distinción de tildes. Los caracteres `%`, `_` y la barra inversa se buscan literalmente. |
| `estado_trabajo` | `borrador` o `devuelta`. Omitirlo incluye ambos estados editables. |
| `pagina` | Entero entre 1 y 999999. Por defecto 1. |
| `limite` | Entero entre 1 y 100. Por defecto 20. |

Por ejemplo, `GET /api/noticias/borradores?buscar=café&estado_trabajo=devuelta&pagina=1&limite=10` consulta los temas devueltos cuyo título incluya ese texto. Los filtros se combinan. Una versión antigua que coincida con el texto o con un estado editable conserva su historial y queda fuera del criterio del listado si la versión actual ya pasó a revisión o se cerró.

La respuesta mantiene `pagina`, `limite`, `total` y `elementos`, y añade `total_paginas`. El total corresponde al conjunto filtrado. Si no hay coincidencias, ambos totales son cero y `elementos` es un arreglo vacío. Una página posterior a la última devuelve un arreglo vacío con el total filtrado real.

Se ordena por última actualización de la noticia descendente y UUID ascendente para resolver empates. El conteo, la selección de página y su lectura comparten una transacción con aislamiento de lectura repetible, por lo que una misma respuesta utiliza una vista coherente de los datos.

### Slugs de noticias nuevas

El slug parte del título, se convierte a minúsculas, se retiran diacríticos y se sustituyen grupos de espacios o signos por un guion. Por ejemplo, `¡Café, niñez y política!` genera `cafe-ninez-y-politica`. Si está ocupado o reservado como dirección histórica, se utilizan sufijos `-2`, `-3` y siguientes. Si el título no produce letras o números latinos, se utiliza `noticia-` seguido de un UUID.

La generación comprueba `noticia.slug` y `redireccion_noticia.slug_anterior` y reserva la dirección dentro de la transacción de creación. Las altas y futuros cambios excepcionales de slug deben compartir el bloqueo transaccional de PostgreSQL con claves `(1110, 1)`, además de las restricciones de unicidad del esquema.

Editar el título conserva el slug de la noticia. Las direcciones de noticias anteriores se mantienen. La generación legible se aplica a las nuevas altas sin migración de datos existentes.

### Evidencia del día 11

El 19 de noviembre de 2026 pasaron 42 pruebas HTTP y tres pruebas unitarias, además del análisis estático y la compilación. La verificación HTTP usa PostgreSQL real e identidades simuladas dentro del servidor de pruebas.

Se comprobaron longitudes exactas y excedidas de título y resumen breve, fechas bisiestas válidas, fechas imposibles y rechazo del año cero; slugs derivados de títulos, altas simultáneas con títulos iguales, direcciones históricas reservadas y estabilidad tras editar. También se comprobaron filtros combinados, búsqueda literal de signos, ausencia de coincidencias, páginas con empates de fecha y páginas fuera de rango.

El límite de cinco borradores se evalúa sobre la última versión de cada tema. Las pruebas verifican que versiones antiguas en Borrador, seguidas por una versión pendiente, permitan crear nuevos borradores y queden fuera del listado editable. Las pruebas anteriores de permisos, temas ajenos, sesiones y colecciones de Postman siguen incluidas en la verificación automatizada.

## Formatos editoriales del día 13

El alcance es exclusivamente backend: modelos, persistencia y validaciones de nota, vídeo, galería y columna. Se utiliza `version_noticia.formato` y las relaciones existentes de autores, etiquetas y multimedia; no se agregan tablas ni se construye una interfaz. El formulario/Jodit y la representación pública se realizarán en sus jornadas de frontend. La corrección de mínimo 600 × 600 en nuevas cargas se incluye en esta rama; la compresión continúa como mejora futura y el máximo de entrada sigue siendo 2 MB.

### Crear, completar y consultar los formatos

`POST /api/noticias/borradores` admite ahora `{"titulo":"Ejemplo","formato":"nota"}`. `formato` es opcional al crear y sus valores válidos son `nota`, `video`, `galeria` y `columna`; si se envía debe ser uno de ellos. Sigue siendo válido crear únicamente con título. Se conservan el slug, el límite de cinco borradores y los permisos anteriores.

`PATCH /api/noticias/:id/borrador` guarda los campos de la tabla de borradores anterior, incluidos cuerpo, fuentes, etiquetas y referencia de vídeo. Un borrador puede seguir incompleto. `GET /api/noticias/:id` y el listado de borradores devuelven los campos persistidos y la última versión con `autores`, `etiquetas[].etiqueta` y `usos_multimedia[].recurso`. Los campos omitidos en PATCH conservan su valor y los nulos permitidos lo vacían.

| Formato | Datos específicos y mínimos de contenido |
| --- | --- |
| `nota` | Cuerpo con texto y firma identificada. Puede no tener portada si es solo texto. |
| `video` | Una referencia principal de YouTube comprobada, firma y portada válida. Cuerpo complementario opcional. |
| `galeria` | De dos a diez imágenes distintas, ordenadas, con metadatos editoriales y portada perteneciente a la selección. Cuerpo complementario opcional. |
| `columna` | Cuerpo con texto y firma identificada, con nombre conservado por versión. Biografía y foto de firma son opcionales en el modelo. Portada cuando hay recursos visuales. |

Se mantienen resumen breve, sección y categoría compatibles y de una a tres firmas como metadatos comunes del contenido completo. La comprobación de mínimos se ejecuta mediante la ruta de validación; no impide guardar un borrador incompleto. No se impone un mínimo editorial de palabras.

Cambiar de formato sigue limitado al Borrador inicial sin versión pública. El cuerpo, las firmas, las etiquetas y las imágenes aprovechables se conservan. Si se abandona el formato vídeo sin enviar una sustitución o desvinculación explícita, el vídeo principal se conserva como complemento. Las versiones devueltas pueden corregir contenido pero no cambiar de formato, y las versiones públicas o bloqueadas permanecen protegidas.

### Firmas y etiquetas

| Método y ruta | Resultado |
| --- | --- |
| `GET /api/noticias/firmas` | `200`, arreglo de firmas activas ordenadas por nombre público y UUID. |
| `POST /api/noticias/firmas` | `201`, firma creada con `nombre_publico_firma` y `biografia` opcional. |

Las rutas requieren Editor. El nombre se recorta, no puede quedar vacío y admite hasta 200 caracteres; la biografía opcional admite hasta 2000 y puede ser nula. Una firma es una identidad pública de autoría, no una cuenta de acceso. No se deduplica automáticamente por nombre, porque dos personas pueden compartirlo. La creación se registra en el historial. La API del día 13 no agrega mantenimiento de fotografías ni edición de perfiles.

Para firmar una noticia, enviar `id_firmas_autoras` al PATCH del borrador. La selección conserva nombre, biografía y foto existentes como una instantánea de esa versión. Las etiquetas se seleccionan mediante `id_etiquetas`, hasta 50 UUID distintos de elementos activos. Cada selección se guarda por versión y `[]` permite retirarla sin borrar el catálogo ni asociaciones anteriores.

### HTML y recursos del cuerpo

El servidor sanea `cuerpo_html` antes de almacenarlo. Conserva párrafos, subtítulos h2–h4, énfasis, listas, citas, enlaces, figuras, imágenes y las inserciones permitidas de YouTube. Elimina scripts, eventos, estilos y atributos fuera de la lista autorizada. Los enlaces no admiten esquemas ejecutables; los que abren otra pestaña incorporan `noopener noreferrer`. La presentación depende de los estilos del futuro portal.

Las imágenes del HTML admiten direcciones HTTPS de `res.cloudinary.com`. Para validar el contenido, cada imagen debe tener `alt` no vacío y `data-recurso-id` correspondiente a un recurso ya asociado a esa versión, con la dirección almacenada del recurso. El texto alternativo y crédito de la asociación se siguen conservando por separado en `uso_recurso_version`. Un cuerpo puede guardarse durante su preparación, pero su validación informa las referencias que aún no están asociadas.

Los iframes se limitan a referencias HTTPS de YouTube y se normalizan a `https://www.youtube.com/embed/<id>`, retirando parámetros arbitrarios. Se admiten hasta diez vídeos complementarios distintos en un cuerpo. Se comprueban antes de guardar y se registran como recursos reutilizables y usos de contenido. Cambiar el cuerpo actualiza esos usos de vídeo de la versión editable; no modifica otras versiones ni los recursos originales. Las imágenes se administran mediante el PUT de asociaciones del día 12.

### Vídeo principal de YouTube

Ejemplo de PATCH para un borrador de formato vídeo:

```json
{
  "video_youtube_url": "https://youtu.be/M7lc1UVf-VE"
}
```

Se aceptan enlaces individuales HTTPS de `youtube.com`, `www.youtube.com`, `m.youtube.com`, `youtu.be` y `www.youtube-nocookie.com`, en las formas watch, enlace corto, embed, shorts o live correspondientes. Se rechazan proveedores ajenos, credenciales en la URL, listas sin vídeo individual e identificadores inválidos. El identificador conserva sus mayúsculas y minúsculas. La dirección se normaliza a `https://www.youtube.com/watch?v=<id>`.

La API consulta el endpoint oficial oEmbed de YouTube, con ocho segundos de espera, sin API key y sin seguir redirecciones. Exige una respuesta de vídeo con una inserción reconocida del mismo identificador. No descarga vídeos ni consulta destinos arbitrarios aportados por el cliente. La consulta externa sucede antes de adquirir los bloqueos de escritura; después se revalidan la propiedad y el estado al guardar. Las referencias iguales reutilizan el recurso global de YouTube sin sobrescribir al registrador original. `video_youtube_url:null` desvincula el principal, conservando el recurso y sus otros usos.

Una referencia mal formada o que el proveedor no ofrece mediante oEmbed recibe `400`; fallos de red, límite del proveedor o respuestas no válidas reciben `502`. No se guarda una referencia sin comprobarla. oEmbed confirma disponibilidad de metadatos e inserción ofrecida en ese momento; no garantiza la reproducción en todos los países, edades o dispositivos ni descarta bloqueos por derechos. El Supervisor deberá comprobar la reproducción en vista previa antes de aprobar, como ya exige el alcance. La disponibilidad puede cambiar después del guardado.

### Comprobar contenido sin enviar a revisión

`GET /api/noticias/:id/validacion-contenido` requiere sesión de Editor y propiedad sobre una noticia fuera de Papelera. Devuelve `200` con `id_noticia`, `id_version_noticia`, `formato`, `contenido_valido`, `errores` y `videos_verificados`. Cada error contiene `campo`, `codigo` y `mensaje`; las referencias verificadas incluyen su identificador y fecha de comprobación. Una noticia ajena o inexistente devuelve `404`.

La validación revisa título, formato, resumen, clasificación activa, firmas, mínimos específicos del tipo, metadatos de imágenes, portada y referencias del cuerpo. Vuelve a comprobar las referencias de YouTube; si ya no están disponibles agrega `VIDEO_NO_DISPONIBLE` y si no se pueden comprobar agrega `VIDEO_NO_VERIFICABLE`. El informe no publica, no envía ni cambia estados, no crea una nueva versión y no escribe eventos. `contenido_valido:true` significa que pasa esta comprobación de contenido, no que esté aprobado. La propuesta editorial se comprueba adicionalmente al enviar a revisión.

### Evidencia y revisión manual

El 24 de noviembre de 2026 se verificaron **112 pruebas HTTP y 28 unitarias**, compilación, tipos, ESLint, validación de Prisma y auditoría de dependencias de producción sin vulnerabilidades reportadas. Las pruebas HTTP incluyen los días anteriores y 16 casos nuevos con PostgreSQL real para los cuatro formatos, saneamiento, autoría conservada, etiquetas, referencias de YouTube, cambio de formato y validación sin transición de estado. Los proveedores se simulan en esos 16 casos. Adicionalmente se ejecutaron tres casos de Cloudinary real y uno con YouTube/oEmbed real y PostgreSQL. La identidad del personal se simula únicamente dentro de los servidores de prueba. Los datos temporales se retiran al terminar.

Los comandos de Jest incorporan ahora la opción de módulos de Node necesaria para Prisma y el saneador HTML. Desde `03_Desarrollo`:

```powershell
pnpm.cmd --filter api run test --runInBand
$env:PRUEBAS_POSTGRES = '1'
pnpm.cmd --filter api run test:e2e --runInBand
```

Para incluir las comprobaciones externas, definir también `PRUEBAS_CLOUDINARY=1` y `PRUEBAS_YOUTUBE=1`. Sin esas opciones se omiten las cuatro pruebas externas. Eliminar las variables de prueba de la terminal al finalizar. Las versiones del saneador y las correcciones transitivas de Multer y Effect quedan fijadas en el lockfile; los límites de imágenes y la ausencia de compresión no cambian.

Importar `03_Desarrollo/apps/api/test/formatos-dia13.postman_collection.json` para revisión con sesión real de Editor. Contiene 22 solicitudes agrupadas en preparación y cuatro formatos. Completar `cookie_sesion` localmente, elegir dos recursos de la biblioteca y completar su crédito. La primera imagen debe cumplir la portada de 1280 × 720 con proporción exacta 16:9 y la segunda el mínimo de carga vigente. La preparación captura categoría y sección y crea una firma de demostración. Cada carpeta crea, guarda, consulta y valida su ejemplo; vídeo y galería incluyen asociaciones de portada. Para cuatro ejemplos simultáneos se necesitan cuatro plazas disponibles dentro del límite de cinco borradores; también puede utilizarse un borrador propio existente omitiendo la creación y completando sus UUID. Los ejemplos manuales permanecen guardados, sin publicación ni envío. La estructura y la sintaxis de los scripts de la colección fueron comprobadas; no se declara ejecutada desde la interfaz de Postman.

## Envío, reenvío e historial del día 14

Estas rutas requieren sesión de Editor. Cada lectura y escritura se limita a sus noticias fuera de Papelera. Supervisor y Superadmin reciben `403`; sesión ausente o vencida, `401`; noticia ajena, inexistente o en Papelera, `404`.

| Método y ruta | Resultado |
| --- | --- |
| `PATCH /api/noticias/:id/borrador` | Guarda también la propuesta editorial en Borrador o Devuelta, sin enviar. |
| `POST /api/noticias/:id/enviar-revision` | `200` con la noticia y su última versión en `pendiente_aprobacion`. Sirve para envío y reenvío. |
| `GET /api/noticias/mis-temas` | Página de temas propios, incluyendo pendientes. Admite `buscar`, `estado_trabajo`, `pagina` y `limite`. |
| `GET /api/noticias/:id/historial` | Página de eventos de la noticia propia. Admite `pagina` y `limite`. |

### Propuesta editorial guardada

| Campo del PATCH | Regla |
| --- | --- |
| `modalidad_propuesta` | `inmediata` significa **Publicar al aprobar**; `programada` propone un horario. Puede quedar nula mientras se prepara el borrador. |
| `publicacion_propuesta_en` | Fecha y hora ISO 8601 con zona explícita, por ejemplo `2030-01-01T10:00:00-05:00`. Obligatoria y futura al enviar una programada. Debe ser nula en modalidad inmediata. |
| `retiro_propuesto_en` | Retiro automático opcional. Al enviar debe ser futuro y, si hay programación, posterior a la publicación propuesta. `null` retira la propuesta de cierre. |
| `destacado_propuesto` | Booleano. Propone destacar la noticia, sin confirmar su orden ni su publicación. |
| `mostrar_portada_en_tarjeta` | Booleano. Preferencia de presentación de la imagen en tarjetas; no elimina la portada. |

Las fechas sin zona, fechas imposibles, campos desconocidos y valores de otro tipo se rechazan con `400`. El servidor conserva los instantes en UTC. Omitir campos mantiene sus valores; los nulos permitidos los vacían. Guardar puede dejar una propuesta incompleta o con horario vencido: el envío comprueba su vigencia. Para pasar de programada a inmediata, enviar también `publicacion_propuesta_en:null`.

Ejemplo de propuesta para publicar al aprobar:

```json
{
  "modalidad_propuesta": "inmediata",
  "publicacion_propuesta_en": null,
  "retiro_propuesto_en": null,
  "destacado_propuesto": false,
  "mostrar_portada_en_tarjeta": true
}
```

### Enviar y reenviar

Enviar mediante `POST /api/noticias/:id/enviar-revision` con el identificador de la última versión guardada:

```json
{
  "id_version_noticia": "UUID_DE_LA_VERSION_ACTUAL"
}
```

Se comprueban título, resumen, clasificación activa, una a tres firmas y los mínimos de los cuatro formatos definidos el día 13. Vídeo y galería, así como cualquier contenido visual, exigen portada válida. Se vuelven a comprobar las referencias de YouTube. Una propuesta o contenido incompleto devuelve `400` con `message` y un arreglo `errores` de objetos `campo`, `codigo` y `mensaje`, sin cambiar el estado.

Solo se admite la última versión en Borrador o Devuelta, siempre que no sea la versión pública. Una versión anterior, pendiente, cerrada o pública recibe `409`. El reenvío usa la misma ruta y se identifica por el estado anterior Devuelta. Enviar establece `enviada_en` y bloquea tanto el PATCH del borrador como el PUT de imágenes. La noticia conserva `estado_publicacion` e `id_version_publica`; no se publica ni se crea una programación autorizada.

La comprobación externa se realiza antes de abrir la transacción. Después se bloquean Editor y noticia, se verifica la cuenta y se comparan los datos con los comprobados. Si el contenido cambió entretanto, se devuelve `409` para consultar y reintentar. Se revalidan clasificación, recursos y vigencia dentro de la transacción. Dos envíos simultáneos dejan una sola transición; el segundo recibe `409`. Un fallo de auditoría revierte estado y fechas.

### Consultar pendientes e historial

`GET /api/noticias/mis-temas?estado_trabajo=pendiente_aprobacion&pagina=1&limite=20` permite consultar los envíos propios. El estado admite `borrador`, `devuelta`, `pendiente_aprobacion` y `cerrada`; omitirlo consulta todas las últimas versiones propias fuera de Papelera. La búsqueda por título mantiene las reglas del día 11. `GET /api/noticias/borradores` conserva su contrato y solo devuelve Borrador o Devuelta.

La respuesta incluye `resumen` con `total`, `borradores`, `en_revision`, `por_corregir` y `publicadas` de todos los temas propios fuera de Papelera. Se calcula sobre la última versión de cada tema, en la misma transacción de lectura del listado, sin aplicar búsqueda, filtro ni paginación. `total` en la raíz sigue indicando las coincidencias de los filtros. Una noticia publicada con corrección en borrador puede contarse en ambas tarjetas; no son categorías excluyentes.

### Papelera del Editor

| Ruta | Comportamiento |
| --- | --- |
| `POST /api/noticias/:id/papelera` | Recibir `id_version_noticia` y `titulo_confirmacion`, comprobar propietario y versión actual, y retirar el tema de Mis temas. |
| `GET /api/noticias/papelera` | Listar solo temas propios enviados a Papelera, con los mismos filtros y paginación de Mis temas. |
| `GET /api/noticias/papelera/:id` | Consultar la última versión conservada, sus firmas, etiquetas y recursos. |
| `GET /api/noticias/papelera/:id/historial` | Consultar el historial conservado con `pagina` y `limite`. |

Requieren sesión y permiso de Editor; Supervisor y Superadministrador reciben `403`. Los temas ajenos reciben `404`. No se permite enviar noticias publicadas, programadas, con programación pendiente o con la última versión pendiente de aprobación (`409`). Una versión obsoleta recibe `409`. La operación conserva los estados, todas las versiones, recursos e historial, cancela solicitudes pendientes con fecha y explicación, y registra `noticia_enviada_papelera`. La repetición sobre la misma versión ya retirada es idempotente y no duplica el evento. Las rutas habituales de consulta, edición y revisión excluyen Papelera. `POST /api/noticias/:id/restaurar` y `DELETE /api/noticias/papelera/:id` reciben el mismo cuerpo de confirmación. El título debe coincidir exactamente con el guardado; omitirlo o escribir otro devuelve `400`. Una versión obsoleta o un tema que ya no está en Papelera devuelve `409`.

Restaurar devuelve el tema a Mis temas, conserva el estado público y no reactiva horarios, solicitudes ni aprobaciones. Requiere un cupo entre los cinco borradores activos. Si la última versión ya era editable, la conserva; si estaba cerrada, copia el contenido, firmas, etiquetas e imágenes a un nuevo borrador conservando la versión anterior, sin reutilizar su aprobación ni sus fechas propuestas. Registra `noticia_restaurada`.

Eliminar definitivamente admite noticias propias desde Papelera, incluso con historial editorial, siempre que no estén publicadas, programadas ni pendientes de revisión, ni tengan programaciones pendientes. Se valida dentro de la transacción. Se eliminan noticia, versiones, asociaciones, revisiones con sus copias, solicitudes, programaciones, destacados, redirecciones, notificaciones y eventos que contengan contenido. Se conservan firmas, etiquetas y recursos reutilizables. Se crea únicamente `noticia_eliminada_definitivamente`, con `id_elemento`, actor, fecha e identificador del Editor, sin título, slug ni cuerpo. Repetir tras eliminar devuelve `404`. Restaurar sigue reservado al Editor propietario.


El historial devuelve `pagina`, `limite`, `total`, `total_paginas` y `elementos`, ordenados por fecha ascendente y UUID para desempatar. Cada evento contiene identificadores de noticia, versión y actor, nombre actual del actor, origen, acción, fecha, motivo y detalle. Envío y reenvío registran `borrador_enviado` o `borrador_reenviado`, los estados anterior y nuevo y una copia del contenido enviado, firmas, etiquetas, recursos y propuesta. Las correcciones posteriores no sobrescriben esas copias.

En ambos listados, `pagina` admite 1–999999 y `limite` 1–100, con valores iniciales 1 y 20. Una página fuera de rango conserva el total y devuelve elementos vacíos. Conteo y página comparten una lectura repetible. Los parámetros inválidos, repetidos o desconocidos reciben `400`.

La aprobación y devolución se realizan mediante las rutas de supervisión del día 15. La apertura de una corrección de una noticia pública se autoriza mediante la solicitud de modificación del RF-047.

## Supervisión editorial del día 15

Estas rutas requieren una sesión vigente de Supervisor asignado o Superadministrador global. El Editor recibe `403`, y una petición sin sesión recibe `401`. Permiten leer y resolver contenido enviado, sin editar directamente el texto ni crear borradores. El alcance por equipo se comprueba también en el servidor.

| Método y ruta | Resultado |
| --- | --- |
| `GET /api/supervision/noticias` | Bandeja paginada, inicialmente Pendiente de aprobación. |
| `GET /api/supervision/noticias/:id` | Noticia, última versión completa para vista previa privada y arreglo `revisiones` con decisiones, observaciones y copia evaluada. |
| `GET /api/supervision/noticias/:id/historial` | Eventos con actor, fecha, motivo, detalle y paginación. |
| `POST /api/supervision/noticias/:id/devolver` | `200` con noticia, última versión Devuelta y `revision`. |
| `POST /api/supervision/noticias/:id/aprobar` | `200` con noticia, versión Cerrada y `revision`; publica o registra un horario autorizado. |

### Consultar la bandeja

La bandeja admite `buscar` por título, `id_usuario_editor`, `id_seccion`, `estado_publicacion`, `estado_trabajo`, `pagina` y `limite`. Los identificadores deben ser UUID. `estado_trabajo` admite `pendiente_aprobacion` (valor inicial), `devuelta`, `cerrada` o `todos`. `estado_publicacion` admite `sin_publicar`, `programada`, `publicada`, `despublicada` o `expirada`. La búsqueda ignora mayúsculas, distingue tildes y trata `%`, `_` y `\` como texto literal.

La respuesta contiene `pagina`, `limite`, `total`, `total_paginas` y `elementos`. Los elementos incluyen el nombre e identificador del Editor, sin correo ni credenciales. Se ordenan por última actualización ascendente y UUID para desempatar: primero los pendientes que llevan más tiempo esperando. Página y conteo comparten una lectura repetible. `pagina` admite 1–999999 y `limite` 1–100; valores iniciales 1 y 20. El historial se ordena por fecha ascendente y UUID.

Los borradores nunca enviados y los temas en Papelera no aparecen. La consulta individual e historial devuelven `404` cuando el tema no está disponible para supervisión. No son rutas públicas; el contenido recibido se muestra mediante la vista previa privada del Supervisor.

### Devolver con observaciones

```json
{
  "id_version_noticia": "UUID_DE_LA_VERSION_ACTUAL",
  "observaciones": "Aclarar las fuentes antes de volver a enviar."
}
```

`observaciones` es texto obligatorio, se recortan los espacios exteriores y admite hasta 5000 caracteres. Vacío, nulo, compuesto solo por espacios o de otro tipo recibe `400`. Solo se resuelve la última versión enviada y Pendiente de aprobación; una versión anterior, ya resuelta o pública recibe `409`.

La devolución guarda la decisión, Supervisor, fecha, observaciones y una copia del contenido evaluado. Cambia el trabajo a `devuelta`, conserva las fechas de envío anteriores y registra `noticia_devuelta` con el motivo en el historial. El Editor consulta ese historial, corrige mediante su PATCH y reenvía por la ruta del día 14. La noticia pública anterior permanece intacta durante la corrección.

Las respuestas editoriales incluyen en cada versión el arreglo `revisiones` limitado a la última decisión: `decision`, `observaciones`, `decidida_en` y `supervisor.nombre_usuario`. Así el formulario del Editor muestra las observaciones sin recorrer páginas de historial. Este resumen no incluye `contenido_evaluado`; las copias completas permanecen en las decisiones e historial autorizados. La consulta de supervisión conserva además su arreglo general `revisiones` para consultar decisiones anteriores.

### Aprobar y autorizar la publicación

El cuerpo exige `id_version_noticia` y `modalidad_autorizada`. No existe aprobación sin elegir publicación inmediata o programada.

```json
{
  "id_version_noticia": "UUID_DE_LA_VERSION_ACTUAL",
  "modalidad_autorizada": "inmediata",
  "retiro_autorizado_en": null,
  "destacar": false
}
```

Para confirmar una programación:

```json
{
  "id_version_noticia": "UUID_DE_LA_VERSION_ACTUAL",
  "modalidad_autorizada": "programada",
  "publicacion_autorizada_en": "2030-01-01T10:00:00-05:00",
  "retiro_autorizado_en": "2030-01-02T10:00:00-05:00",
  "destacar": true,
  "posicion_destacado": 1
}
```

- `publicacion_autorizada_en`: futura y con zona explícita al programar. Omitirla toma el horario propuesto por el Editor; `null` lo elimina y provoca `400` si se eligió programar. En modalidad inmediata debe omitirse o ser nula. Un horario vencido exige elegir explícitamente inmediata o confirmar otra fecha futura.
- `retiro_autorizado_en`: opcional y posterior a la publicación. Omitirlo conserva la propuesta del Editor; `null` autoriza sin retiro automático. Las fechas se almacenan en UTC.
- `destacar`: booleano; omitirlo conserva la propuesta del Editor. Si es verdadero, `posicion_destacado` es obligatorio y admite 1–5, conforme a las posiciones activas del esquema actual. Si es falso, debe omitirse el orden. En aprobación inmediata, una posición activa ocupada por otra noticia provoca `409`. Para la programación se aplica la regla de ejecución del día 17.

Se comprueban de nuevo contenido, clasificación, firmas, imágenes y referencias de YouTube. Contenido o autorización inválidos reciben `400` con `message` y `errores` (`campo`, `codigo`, `mensaje`). Se rechazan campos desconocidos: el Supervisor no puede modificar el texto aprovechando la aprobación.

La aprobación guarda `revision_editorial` con decisión `aprobada`, actor, fecha, modalidad, horarios y `contenido_evaluado`. Esta copia conserva la versión y sus asociaciones antes de cerrarla y añade `autorizacion` con la elección de destacado y posición, sin alterar la propuesta original. La versión pasa a `cerrada` e inmutable.

En modalidad inmediata se establece `estado_publicacion=publicada`, `id_version_publica`, la fecha efectiva y el retiro autorizado en la misma transacción. Se confirma o retira el destacado de esa noticia. Una corrección reemplaza el puntero público conservando la fecha de inicio del periodo de publicación y la versión anterior; una publicación nueva registra la fecha actual. La consulta pública utiliza las rutas del día 16.

En modalidad programada se crea `programacion_publicacion` pendiente, vinculada a la versión y a su revisión autorizada. Una noticia sin versión pública pasa a `programada`. Si hay una versión pública previa, conserva su estado, puntero, vigencia y destacado hasta ejecutar el reemplazo. El destacado futuro queda registrado en la copia de autorización y no ocupa una posición actual. Una programación ya pendiente debe resolverse antes de autorizar otra. La ejecución de esta autorización corresponde al proceso automático del día 17.

### Atomicidad y revisión manual

Las escrituras vuelven a comprobar cuenta activa y rol dentro de la transacción y comparten el bloqueo de noticia con los guardados y envíos del Editor. Dos decisiones simultáneas producen una sola resolución; la otra recibe `409`. La verificación externa ocurre fuera de la transacción y se compara la copia al recuperar el bloqueo. Un cambio durante la comprobación obliga a consultar de nuevo. Un fallo del historial revierte la decisión, el estado, el puntero público, la programación y el destacado.

El historial registra `noticia_devuelta`, `noticia_aprobada` y `noticia_publicada` o `publicacion_programada`, con actor, fecha e identificador de revisión. Las copias evaluadas sobreviven a correcciones y reenvíos posteriores.

Importar `03_Desarrollo/apps/api/test/supervision-dia15.postman_collection.json`. Contiene 15 solicitudes ordenadas: comprobar sesiones, preparar/enviar, devolver, corregir/reenviar y aprobar. Completar localmente `cookie_editor`, `cookie_supervisor`, `id_seccion`, `id_categoria` compatible e `id_firma`. La colección desactiva su almacén automático de cookies para respetar la cuenta indicada en cada petición. Requiere una plaza de borrador y **termina publicando una nota de demostración en el entorno utilizado**, que permanece guardada. Utilizar el entorno local de pruebas. Sus scripts están comprobados; la prueba automática HTTP se realiza con Jest y PostgreSQL, sin declarar una ejecución desde la interfaz de Postman.

## Publicación y retiro del día 17

El proceso automático consulta PostgreSQL al iniciar la API y cada 30 segundos. No ofrece una ruta HTTP para forzar el reloj. `PUBLICACIONES_AUTOMATICAS=false` lo desactiva en una instancia y `NODE_ENV=test` evita que interfiera con las pruebas. La API debe permanecer en ejecución; si está detenida o suspendida, procesa lo pendiente al volver a arrancar. Los instantes almacenados incluyen zona horaria; los horarios de Perú usan UTC−05:00.

### Publicación programada y caducidad

- Publicar únicamente una programación pendiente cuyo horario llegó, con versión cerrada y revisión aprobada en modalidad programada. Una noticia en papelera o despublicada no se publica automáticamente.
- Actualizar el puntero público y el destacado autorizado, cerrar la programación como ejecutada y registrar `noticia_publicada` con origen `sistema` en la misma transacción. Una corrección vigente conserva el inicio del periodo público.
- Cerrar como expirada una programación cuya ventana completa terminó durante una interrupción, sin publicar contenido ya caducado ni sustituir una versión pública anterior.
- Al alcanzar `retiro_programado_en`, cambiar una publicación a `expirada`, desactivar su destacado y registrar `noticia_expirada`. Conservar el contenido, el puntero público y todas las versiones para consulta interna. La API pública comprueba la vigencia directamente y deja de mostrarla aunque el ciclo todavía no haya registrado la expiración.
- Compartir bloqueos de noticia con las decisiones editoriales y bloquear la programación antes de ejecutarla. Así, varias instancias o un reinicio no repiten publicaciones ni eventos. Un fallo de auditoría revierte toda la transacción y permite reintentar. Los lotes de 50 elementos avanzan aunque una programación falle.
- Si la posición autorizada de destacado está ocupada cuando llega la hora, publicar sin destacar y conservar la posición de la otra noticia. En la misma transacción registrar `destacado_programado_omitido` y avisar al Editor y al responsable de la autorización. La programación queda ejecutada y no se repite.

### Retiro manual exclusivo del Supervisor

El detalle de supervisión devuelve `programaciones` con las 20 autorizaciones más recientes: identificador, versión, estado, publicación y retiro autorizados, ejecución y cierre. Esta información permite distinguir un horario autorizado de una ejecución ya realizada; no se obtiene de la propuesta editable del Editor. El panel muestra los horarios de Perú, permite actualizar el estado a petición del usuario y ofrece el retiro únicamente cuando la noticia figura publicada y vigente. El formulario pide motivo y envía el identificador de la versión pública consultada; conserva el motivo ante errores de conexión y exige consultar de nuevo ante un conflicto de versión o estado. El Editor dispone de consulta del estado e historial, sin el control de retiro del Supervisor.

Validación de la interfaz del día 17: 154 pruebas aprobadas, incluidas 14 sobre publicación y retiro; 71 pruebas de integración de publicaciones y supervisión aprobadas tras incorporar la consulta de programaciones. Ambas aplicaciones compilan correctamente. La interfaz incluye ayuda modal, protección de motivos sin enviar, bloqueo de envíos repetidos y mensajes de sesión o permiso rechazados.

`POST /api/supervision/noticias/:id/despublicar`

```json
{
  "id_version_publica": "UUID de la versión pública consultada",
  "motivo": "Razón del retiro de la noticia"
}
```

Requiere sesión activa y permiso `despublicar`, exclusivo del Supervisor. El motivo se recorta, debe contener texto y admite hasta 5000 caracteres. El identificador de versión debe ser UUID y coincidir con la versión pública actual para evitar retirar una publicación diferente después de un cambio concurrente.

Devuelve `200` con el detalle interno de la noticia: pasa a `despublicada`, conserva sus versiones, libera el destacado y cancela las programaciones pendientes, incluidas las correcciones futuras. Registra `noticia_despublicada` con motivo, actor y fecha. Repetir el retiro sobre esa misma versión ya despublicada devuelve `200` sin duplicar el evento. No envía a papelera ni permite republicar por reloj después del retiro; una republicación requiere una nueva aprobación del Supervisor.

Respuestas: `400` para datos inválidos; `401` sin sesión; `403` para Editor o cuenta no habilitada; `404` si la noticia no está disponible para supervisión; `409` si cambió la versión pública o la noticia no está publicada y vigente. Tras el retiro, el detalle público devuelve `404` y la noticia desaparece del listado.

### Verificación

Las pruebas `publicaciones-dia17-postgres.e2e-spec.ts` comprueban publicación, horarios futuros, caducidad exacta, recuperación, concurrencia, duplicados, permisos, historial y consulta pública. Se ejecutan con `PRUEBAS_POSTGRES=1` sobre una base de pruebas con las migraciones y los roles iniciales cargados. Las pruebas unitarias del proceso comprueban arranque, periodicidad, exclusión de ciclos simultáneos, reintento y cierre.

Validación del backend del 30 de noviembre de 2026: 259 pruebas de integración aprobadas, incluidas 22 del día 17, y 36 pruebas unitarias aprobadas, incluidas cinco del proceso automático. Cuatro pruebas opcionales de servicios externos quedaron omitidas. Compilación de la API y ESLint de los archivos incorporados y modificados correctos. La integración se ejecutó con una base PostgreSQL temporal, migrada y eliminada al terminar; no se modificó la base del proyecto.

### Pruebas de interrupción real

Ejecutar `pnpm --filter api run test:recuperacion` desde `03_Desarrollo` con Docker Desktop disponible. El lanzador compila la API, crea un contenedor PostgreSQL exclusivo con puerto local fijo durante la prueba, aplica migraciones y carga los roles iniciales. Jest inicia un proceso Node independiente con los módulos reales de publicación y consulta pública, lo termina abruptamente y lo vuelve a levantar. No llama al ejecutor manualmente ni altera el reloj del sistema. El contenedor de desarrollo y sus datos no se detienen ni se modifican.

Los cinco casos verifican: publicación pendiente tras recuperar la API; ausencia de publicación cuando toda la vigencia venció durante la caída; caducidad pendiente al volver a levantarla; reconexión y publicación sin reiniciar la API después de detener y arrancar PostgreSQL; y ausencia de eventos duplicados tras tres reinicios. Las comprobaciones incluyen consultas HTTP y estado e historial persistidos en PostgreSQL. El caso de desconexión espera el ciclo real de 30 segundos.

La API temporal solo expone las consultas públicas y omite Auth0 y los controladores privados. Las noticias se preparan directamente en la base temporal con revisiones aprobadas: esta prueba comprueba recuperación del procesamiento, mientras que el flujo completo de usuarios se cubre en las pruebas HTTP editoriales. El lanzador comprueba el nombre y la etiqueta del contenedor antes de eliminarlo junto con su volumen al terminar. La evidencia de Jest se guarda en `.trabajo-local/pruebas-recuperacion`, ignorada por Git.

Resultado de la ejecución del 30 de noviembre de 2026: cinco pruebas aprobadas en 93,7 segundos. Se verificó la recuperación de PostgreSQL conservando el mismo puerto, sin reiniciar el proceso de la API. El contenedor exclusivo y su volumen se eliminaron al finalizar.

## API pública del día 16

### Portada dinámica del día 19

`GET /api/publico/portada` es público y responde con `Cache-Control: no-store`. Devuelve `destacados`, hasta cinco tarjetas con su `posicion`, ordenadas según la confirmación del Supervisor; y `secciones`, bloques con `id_seccion`, `nombre_seccion` y hasta cuatro tarjetas recientes. Las secciones activas se ordenan por su orden configurado y se omiten los bloques sin publicaciones visibles. Una noticia puede aparecer como destacada y en su sección.

Las tarjetas utilizan la misma selección pública que el listado: título, resumen, firmas públicas, clasificación, fecha, slug y portada solo cuando está habilitada para tarjetas. No incluyen usuarios, correo, observaciones ni contenido de revisiones. La consulta comparte una transacción de lectura consistente para bloques y destacados y aplica vigencia, aprobación, estado público y exclusión de papelera. Una corrección pendiente conserva la versión pública anterior. No se requiere una migración adicional.

La raíz `/` muestra estos bloques antes del listado de últimas noticias. `/#publico` y sus filtros mantienen el listado completo. Carga, fallo con reintento y ausencia de publicaciones se muestran sin inventar noticias; el fallo de la portada no impide consultar el listado. Los enlaces de sección conservan su filtro al regresar desde el detalle.

Verificación del 2 de diciembre de 2026: 168 pruebas de interfaz y 46 de API pública con PostgreSQL aprobadas, incluidas cinco y siete nuevas, respectivamente. Ambas aplicaciones compilan. Se comprobó la portada con noticias reales, el enlace al filtro de sección y el ancho móvil de 375 px sin desbordamiento horizontal.

Estas rutas son de solo lectura, no requieren sesión, cookies ni un rol del panel. No consultan Auth0 para autorizar al lector. Publicar sigue siendo una decisión del Supervisor mediante la ruta del día 15; las rutas públicas no permiten crear, editar ni aprobar noticias.

| Método y ruta | Respuesta |
| --- | --- |
| `GET /api/publico/noticias` | `200` con `pagina`, `limite`, `total`, `total_paginas` y `elementos`. |
| `GET /api/publico/noticias/:slug` | `200` con el detalle de la versión pública aprobada, o `404` si no está disponible. |

### Recorrido público del día 20

La interfaz conserva `/#publico?id_seccion=:id&pagina=:numero&limite=10` para las páginas de sección y `/#publico/noticia/:slug` para el detalle. El encabezado identifica la sección elegida; una sección activa sin publicaciones muestra el estado vacío, mientras que una sección desconocida sin publicaciones informa que no está disponible. Si una sección histórica ya no figura en los catálogos activos pero conserva noticias públicas, se utiliza el nombre de la sección incluido en dichas publicaciones. Si fallan los catálogos, la lectura disponible no se bloquea.

La paginación conserva sección, categoría y formato. Los enlaces al artículo incorporan ese contexto para regresar al listado; la ruta de navegación del artículo permite abrir también su sección desde la primera página. Las direcciones públicas no reconocidas muestran una página no disponible sin consultar sesión o mostrar herramientas internas.

La web actualiza título, descripción, `robots`, Open Graph y fecha de publicación según el contenido público recibido. Los errores y noticias no disponibles usan `noindex, nofollow`; al salir del componente se restauran los metadatos anteriores. La descripción inicial del HTML corresponde al sitio público. Se mantiene la arquitectura SPA: no se añade SSR ni una URL HTTP por artículo, por lo que estos cambios no garantizan indexación o tarjetas sociales para clientes que no ejecuten JavaScript. Un estado visual no disponible dentro de la SPA no cambia el código HTTP del documento HTML; el detalle de la API sigue respondiendo `404`.

Verificación del 3 de diciembre de 2026: 176 pruebas de interfaz aprobadas, incluidas ocho de esta actividad, compilación correcta y 46 pruebas de API pública con PostgreSQL aprobadas en una base temporal eliminada al terminar. Recorrido con noticias reales desde portada a sección, detalle y regreso comprobado, junto con metadatos del artículo, ruta inválida y sección a 375 px sin desbordamiento horizontal. No se modifican contratos del backend ni el esquema de la base de datos.

### Visibilidad y vigencia

Listado y detalle comparten estas condiciones, evaluadas con la hora del servidor:

- La noticia está `publicada`, fuera de Papelera y con fecha efectiva de publicación no posterior al instante de consulta.
- Tiene un puntero a una versión pública `cerrada` y una aprobación registrada para esa misma versión, con modalidad inmediata o programada y fechas de aprobación y publicación autorizada no futuras.
- `retiro_programado_en` es nulo o estrictamente posterior al instante de consulta. Al alcanzar el retiro se oculta, incluso antes de que el proceso del día 17 registre la expiración.

No se usa la versión más reciente de trabajo: una corrección en Borrador, Pendiente o Devuelta no reemplaza ni filtra el contenido público anterior. Una noticia programada no se expone por el mero hecho de estar aprobada. El proceso del día 17 publica y retira por reloj; estas lecturas no cambian estados ni crean eventos.

Una noticia oculta o inexistente produce el mismo `404` y el mensaje «La noticia no está disponible». Un slug inválido también devuelve `404`. Las respuestas incorporan `Cache-Control: no-store` para no conservar una respuesta visible después de su retiro. La visibilidad requiere la versión pública aprobada; asignar únicamente el estado `publicada` no convierte un borrador en contenido público.

### Listado público

#### Búsqueda y fechas del día 21

`GET /api/publico/noticias` admite también estos parámetros, sin cambiar la forma de su respuesta paginada:

| Parámetro | Comportamiento |
| --- | --- |
| `q` | Texto no vacío de hasta 200 caracteres. Busca palabras en título, resumen breve y cuerpo de la versión pública. |
| `periodo` | `24h`, `7d` o `30d`, contados hacia atrás desde la hora del servidor. No combinar con `desde` o `hasta`. |
| `desde` | Fecha y hora ISO 8601 con zona explícita. Límite inclusivo sobre la fecha real de publicación. |
| `hasta` | Fecha y hora ISO 8601 con zona explícita. Límite exclusivo sobre la fecha real de publicación. Debe ser posterior a `desde`. |

Ejemplo: `/api/publico/noticias?q=moda&periodo=7d&pagina=1&limite=10`. Se mantienen los filtros por sección, categoría y formato. La consulta usa búsqueda de texto de PostgreSQL en español, normalización de mayúsculas y vocales acentuadas y consultas parametrizadas de Prisma. Prioriza título, después resumen y después cuerpo; los empates se ordenan por fecha descendente e identificador ascendente. Las etiquetas HTML no se buscan como contenido. Las palabras vacías o signos sin términos útiles devuelven una página vacía, no un error SQL. La búsqueda es por palabras, no por fragmentos arbitrarios ni corrección de errores ortográficos.

La selección de candidatos repite las condiciones de publicación aprobada, vigencia y exclusión de papelera del listado público. No busca borradores ni correcciones privadas; la respuesta se construye con la selección pública existente y no incluye puntuaciones internas, usuarios o historial. Conteo y página se leen en una transacción consistente. No se incorporan extensiones, migraciones ni índices adicionales: los vectores se calculan al consultar, sin afirmar capacidad de carga para un volumen aún no medido. Referencias: [búsqueda de texto PostgreSQL](https://www.postgresql.org/docs/17/textsearch-controls.html) y [consultas parametrizadas Prisma](https://www.prisma.io/docs/orm/prisma-client/using-raw-sql/raw-queries).

La pantalla guarda la consulta en la URL, muestra cantidad y orden, y conserva filtros, fechas y página al abrir y cerrar el detalle. El rango por días convierte el inicio de `Desde` a las 00:00 de Perú y `Hasta` a las 00:00 del día siguiente, incluyendo así el día final completo. Se distinguen errores de conexión de una búsqueda válida sin coincidencias. Las búsquedas por texto se marcan `noindex` en los metadatos del navegador.

Verificación del 4 de diciembre de 2026: 186 pruebas de interfaz y 67 pruebas de API pública con PostgreSQL, incluidas cinco y veintiuna de esta jornada, respectivamente. La integración se ejecuta en una base temporal independiente eliminada al terminar. Compilación de API y web correctas; revisión real de consulta, rango, regreso desde el detalle y resultado vacío; ancho de 375 px sin desbordamiento horizontal.

Ejemplo:

```text
GET /api/publico/noticias?pagina=1&limite=10&id_seccion=UUID_DE_LA_SECCION&formato=nota
```

| Parámetro | Regla |
| --- | --- |
| `pagina` | Entero de 1 a 999999; inicial 1. |
| `limite` | Entero de 1 a 100; inicial 10. |
| `id_seccion` | UUID opcional de la sección de la versión pública. |
| `id_categoria` | UUID opcional de su categoría. Se puede combinar con sección. |
| `formato` | Opcional: `nota`, `video`, `galeria` o `columna`. |

Los filtros se combinan. Se ordena por fecha efectiva de publicación descendente y UUID ascendente para desempatar, con conteo y página en una lectura repetible. Una página fuera de rango conserva los totales y entrega `elementos:[]`. Sin coincidencias se devuelve `total:0`, `total_paginas:0` y un arreglo vacío. Los parámetros inválidos, repetidos o desconocidos reciben `400`.

Cada elemento entrega `id_noticia`, `slug`, `publicada_en`, `titulo`, `antetitulo`, `resumen_breve`, `formato`, `seccion`, `categoria`, `autores`, `mostrar_portada_en_tarjeta` y `portada`. Sección y categoría contienen únicamente sus identificadores y nombres; autores contiene nombres públicos conservados por versión y su posición. La fecha de publicación se recibe en ISO UTC; su presentación en Perú corresponde al cliente. El listado no carga ni entrega el cuerpo completo.

`portada` es nula para una noticia de texto sin imagen o cuando el Editor ocultó su imagen de tarjeta. Una portada válida contiene `url`, dimensiones, función, orden y metadatos editoriales `texto_alternativo`, `credito` y `pie`.

### Detalle y cuatro formatos

Tomar el `slug` del listado y consultar:

```text
GET /api/publico/noticias/slug-de-la-noticia
```

El detalle añade `cuerpo_html`, `fuentes`, `fecha_hecho`, `etiquetas`, `imagenes` y `video_principal`. La autoría incluye biografía y foto opcionales tomadas de la copia de la versión, sin depender del nombre actual de la firma en la biblioteca.

- **Nota:** texto y firmas; portada opcional para una noticia sin contenido visual.
- **Vídeo:** referencia principal de YouTube en `video_principal.url` y dirección segura de inserción en `video_principal.url_insercion`, más portada y contenido complementario guardado.
- **Galería:** imágenes con `funcion=galeria` y orden ascendente, créditos, texto alternativo y pie; la portada se entrega por separado.
- **Columna:** cuerpo y firmas, con biografía y foto cuando estaban disponibles en la versión aprobada.

`imagenes` contiene los usos aprobados de imágenes y su función (`portada`, `contenido` o `galeria`), orden y metadatos; el cliente elige su ubicación por función. Ocultar la portada en tarjeta no la elimina del detalle. Se conservan las referencias públicas a sección y categoría aunque después se desactiven para nuevas noticias; desactivar un catálogo no retira automáticamente una publicación.

Las selecciones de base de datos y el armado de respuestas son independientes del detalle interno. No se entregan datos de cuentas, correos, versiones de trabajo, revisiones, observaciones, propuestas, auditoría ni identificadores de administración del proveedor multimedia. El HTML se vuelve a sanear al responder y las direcciones de imagen y vídeo se restringen a los proveedores permitidos. La lectura no realiza comprobaciones de red contra los proveedores.

### Revisión manual

Importar `03_Desarrollo/apps/api/test/publico-dia16.postman_collection.json`: cinco solicitudes sin cookies para listado, detalle, sección, noticia inexistente y parámetro inválido. Completar `slug_publico` con una noticia que el Supervisor ya haya aprobado/publicado y `id_seccion` para el filtro. Si no hay publicaciones vigentes, el listado vacío es correcto. La colección no crea ni publica ejemplos; no se declara ejecutada desde la interfaz de Postman.

La entrega reutiliza la aprobación inmediata existente y conecta listado y detalle con la interfaz pública de `/`, manteniendo `/#publico` compatible. Los enlaces a `/#publico/noticia/:slug` conservan página y filtros al regresar al listado. La interfaz consume exclusivamente las rutas públicas para leer noticias y no envía cookies; **Ingreso del personal** mantiene el acceso previo al panel y su flujo de Auth0. Se representan los cuatro formatos con HTML saneado, recursos permitidos, metadatos editoriales y galería navegable. Los bloques de inicio y destacados están disponibles desde el día 19; la búsqueda por relevancia y los relacionados se desarrollan en sus actividades correspondientes; el procesamiento de horarios está disponible en el backend del día 17.

### Equipos y administración global (cambio acordado el 10/12/2026)

- `GET /api/usuarios/supervisores`: Supervisores activos, solo Superadmin.
- `PATCH /api/usuarios/:id/supervisor`: `{ "id_supervisor": "UUID" }`, solo Superadmin; el destinatario debe ser Editor y el responsable un Supervisor activo. Registra asignación anterior y nueva. Un único responsable por Editor, sin modificar revisiones históricas.
- Las rutas de Supervisión aplican el equipo tanto en listados y totales como en detalle, historial y decisiones. Una noticia de otro equipo devuelve `404`. Un Editor sin responsable activo no puede enviar a revisión (`409`).
- El Superadmin puede usar las rutas de Supervisión globalmente.
- `GET /api/administracion/noticias` y `GET /api/administracion/noticias/papelera`: listados globales con filtros y paginación; incluyen Editor y Supervisor asignado.
- `POST /api/administracion/noticias/:id/papelera` y `DELETE /api/administracion/noticias/papelera/:id`: mismas confirmaciones y condiciones del flujo propio, con alcance global exclusivo del Superadmin. No habilitan edición del contenido ni restauración global.

- `PATCH /api/usuarios/:id/perfil`: solo Superadmin, cuerpo `{ "rol": "editor" | "supervisor", "id_supervisor"?: "UUID" }`. Un Editor necesita Supervisor activo. Cambiar de perfil exige resolver el trabajo editorial activo y reasignar los editores a cargo; no admite cambiar Superadmin. Registra anterior/nuevo y revoca sesiones cuando cambia el rol.
- Papelera: máximo diez temas Borrador/Devuelta por Editor, Cerrada sin límite. El servidor aplica el cupo antes de retirar y serializa peticiones concurrentes por propietario. Al superar el cupo devuelve `409`; no modifica el tema y explica cómo liberar espacio.

## Multimedia y almacenamiento — Bloque 01

Este contrato sustituye la preparación/conversión anterior. `POST /api/multimedia/imagenes/preparar` se retira (404); no hay ajustes ni porcentajes de calidad. JPEG, PNG y WebP originales, hasta 2 000 000 bytes, mínimo 600 × 600 px. La validación del servidor verifica contenido, MIME e integridad. Portada: al menos 1280 × 720 con proporción exacta 16:9.

| Método y ruta | Permiso / resultado |
| --- | --- |
| `POST /api/multimedia/imagenes` | Editor; multipart `archivo`, `credito_origen` (1–500 caracteres) e `id_operacion` UUID obligatorio. 201 recurso con `ubicacion` interna. Mismo UUID+archivo+crédito confirmado devuelve el mismo recurso sin cobrar otra vez; distinto contenido devuelve 409. Reserva en curso o conciliación pendiente: 409. |
| `GET /api/multimedia/imagenes` | Biblioteca personal, paginada; se conservan `pagina` y `limite`. |
| `GET /api/multimedia/imagenes/:id` | Solo propietario; 404 para recurso ajeno/no disponible. |
| `POST /api/multimedia/imagenes/validar` | Editor; multipart solo `archivo`; valida sin reservar, consumir ni subir. |
| `GET /api/multimedia/almacenamiento` | Editor; límite, consumo, reservas, saldo, bytes almacenados, cantidad, inicio, fin, zona y alerta. |
| `DELETE /api/multimedia/imagenes/:id` | Editor propietario, JSON `{ "confirmacion": "UUID_DE_LA_IMAGEN" }`; 400 si no coincide, 409 si hay referencias, 502 si el proveedor no confirma. Repetir una eliminación confirmada devuelve éxito sin reembolso duplicado. |
| `GET /api/multimedia/imagenes/:id/contenido` | Sesión; propietario o revisión autorizada de su Supervisor, o Superadmin sobre contenido enviado/cerrado. 404 fuera de alcance. Entrega bytes, sin URL firmada en respuesta. |
| `GET /api/publico/imagenes/:id` | Sin sesión; solo referencias de la versión pública aprobada y vigente. 404 tras caducidad/despublicación si no quedan otras referencias públicas. |
| `GET /api/administracion/almacenamiento` | Superadmin; `buscar` (nombre/correo), `filtro=todos/proximos/agotados`, `pagina` (20 filas); totales de almacenamiento de todas las imágenes registradas en Cloudinary, sin importar el rol actual del propietario, y totales de cuota de los editores actuales. Independientes de búsqueda, filtro y página. |
| `PATCH /api/administracion/almacenamiento/:id/cuota` | Superadmin; JSON `{ "limite_bytes": 100000000, "confirmacion_nombre": "Nombre exacto" }`; entero entre 0 y 1 TB. No cambia ancla ni consumo. Se audita actor, fecha, valor anterior y nuevo. |
| `POST /api/administracion/almacenamiento/reconciliar` | Superadmin; procesa hasta 20 operaciones pendientes vencidas. No acepta elegir archivos remotos arbitrarios. |
| `GET /api/administracion/almacenamiento/portadas-incompatibles` | Superadmin; inventario de versiones, noticia, dimensiones y selección pública; no modifica datos. |

Sin sesión: 401; perfil no autorizado: 403. El acceso privado no expone recursos de otro Editor. Se ocultan `identificador_externo`, `espacio_proveedor` y localizadores CDN en respuestas editoriales, incluidas copias históricas y HTML. Las imágenes públicas también usan rutas internas. Respuestas de imagen con `no-store` y `nosniff`.

La cuota predeterminada es 100 000 000 bytes. Renovación cada 30 días desde asignación, no por mes calendario; no acumula saldo. Disponibilidad = máximo(0, límite − consumo − reservas) del periodo vigente. El almacenamiento incluye archivos pendientes de eliminación física. Una reserva de periodo anterior se mantiene en su periodo original y no se cobra al siguiente. Reusar una imagen no carga cuota. El límite configurable no equivale a créditos reales de Cloudinary.

Confirmación y reserva se serializan bloqueando la cuota del Editor en PostgreSQL. Operación persistente por UUID, huella de archivo+crédito y estado; al fallar o interrumpirse se conserva una reserva hasta confirmar la ausencia física. El conciliador trabaja al arrancar/cada minuto y mediante consultas. Se espera 10 minutos tras una carga incierta, con reclamo persistente por plazo; no se acredita ni limpia dos veces. IDs remotos nuevos por intento evitan afectar un reintento posterior con una respuesta tardía. No se transmite el token firmado de descarga al cliente.

### Validación local del bloque

Usar una base **aislada** PostgreSQL 17 en `127.0.0.1:55433`, nombre `portal_bloque01_entrega`; configurar su URL local sin publicarla. Aplicar `pnpm --filter api exec prisma migrate deploy` y los datos iniciales solamente allí. Luego:

```powershell
$env:PRUEBAS_BLOQUE01='1'
$env:PRUEBAS_POSTGRES='1'
pnpm.cmd --filter api test:e2e --runInBand --testPathPatterns=multimedia-bloque01 --testPathPatterns=multimedia-postgres --testPathPatterns=imagenes-version-postgres
pnpm.cmd --filter api test --runInBand cloudinary.service.spec cuotas.spec contenido-html.spec
pnpm.cmd --filter web test CargarImagen.test.tsx Imagenes.test.tsx api-editorial.test.ts
pnpm.cmd --filter api build
pnpm.cmd --filter web build
```

La suite nueva comprueba el destino aislado antes de escribir y sustituye Cloudinary/Auth0 por dobles. No activar `PRUEBAS_CLOUDINARY`. El inventario local de solo lectura se obtiene, tras compilar, con `pnpm --filter api exec node scripts/inventario-portadas.cjs RUTA_LOCAL_SALIDA.json`; rechaza bases remotas y no consulta ni modifica Cloudinary. No ejecutar contra producción.

### Privacidad histórica y despliegue pendiente

No se han movido imágenes reales. Antes del despliegue, autorizar y preparar una migración separada que convierta recursos heredados `upload` a entrega autenticada, actualice sus localizadores en PostgreSQL y compruebe que la URL anterior deja de servir, incluidas cachés/CDN y derivados. Inventariar usos compartidos y conservar referencias. Hacer copia y ensayo en cuenta de prueba. No basta con ocultar una URL que ya era pública. El nuevo proxy depende del acceso de descarga autenticada de la cuenta Cloudinary y genera tráfico a través de la API; verificar esta capacidad con un recurso externo de prueba autorizado. No se incorporaron variables nuevas.


## Solicitudes editoriales (RF-047)

| Ruta | Acceso y uso |
| --- | --- |
| `GET /api/solicitudes-editoriales` | Editor propietario, Supervisor de su equipo o Superadmin global. Lista paginada con `estado=pendiente\|resueltas`, `pagina` y `limite`. |
| `GET /api/noticias/:id/solicitudes` | El mismo listado limitado a la noticia. |
| `GET /api/noticias/:id/solicitudes/opciones` | Editor propietario. Tipos disponibles y si existe programación pendiente. |
| `POST /api/noticias/:id/solicitudes` | Editor propietario. Recibe `tipo`, `motivo` y, cuando corresponde, `publicacion_propuesta_en` y `retiro_propuesto_en` como ISO con zona. |
| `POST /api/solicitudes-editoriales/:id/resolver` | Supervisor asignado o Superadmin. Recibe `estado=aprobada\|rechazada` y `resolucion`. |
| `GET /api/avisos-editoriales` | Últimos 20 avisos propios de solicitudes y conflictos de destacados. |

Se admite una solicitud pendiente por noticia. Crear o rechazar una solicitud no modifica la publicación. La aprobación revalida el estado, la versión y la autorización vigente dentro de la transacción de noticia. La resolución registra actor, motivo y efecto, y avisa al Editor. Enviar a Papelera cancela las solicitudes pendientes y avisa a sus solicitantes. Restaurar no las reactiva.

- `modificacion` copia contenido, firmas y recursos de una versión cerrada a un nuevo borrador, sujeto al cupo. La versión pública vigente conserva su contenido, fecha y destacado hasta la publicación efectiva de la corrección.
- `suspension` y `cancelacion_programacion` cierran la programación pendiente con su estado correspondiente. En ambos casos se abre un borrador para una nueva revisión y se conserva la versión aprobada anterior y su historial.
- `cambio_horario` reemplaza una programación pendiente por una nueva autorización sobre la misma versión, sin alterar el contenido. Para una noticia pública sin programación pendiente, permite modificar la fecha de retiro o dejarla sin retiro automático.
- `retiro` aplica el mismo retiro autorizado de supervisión, incluidas la liberación del destacado y la cancelación de programaciones pendientes.
- `republicacion` confirma una vigencia nueva para la versión conservada de una noticia despublicada. Se comprueba el contenido en la aprobación y se registra la autorización. Puede ser inmediata o programada. Si se aprueba una nueva versión editorial de una noticia retirada por la ruta habitual, la publicación exige además `confirmar_republicacion: true`.

El panel usa America/Lima para las fechas de estos formularios y la API conserva instantes con zona.

## Publicidad — Bloque 03

Las rutas bajo `/api/administracion/publicidad` son exclusivas del Superadmin. La sección **Publicidad** del panel incluye la vista previa en escritorio y móvil.

| Método y ruta relativa | Uso |
| --- | --- |
| `GET /` | Lista anuncios y la modalidad de los tres espacios. |
| `POST /banners` | Crea un anuncio con su imagen mediante `multipart/form-data`. |
| `PATCH /banners/:id` | Actualiza el anuncio. Recibe `actualizado_en` de la consulta anterior y admite reemplazar la imagen. |
| `PATCH /banners/:id/estado` | Activa o desactiva el anuncio mediante `{ activo }`. |
| `DELETE /banners/:id` | Elimina el anuncio si `nombre_banner` coincide exactamente y encola la limpieza de su archivo. |
| `PUT /espacios/:ubicacion` | Guarda `modalidad` y, si es `adsense`, los IDs públicos `adsense_cliente` y `adsense_unidad`. |
| `GET /imagenes/:id` | Entrega la imagen para vista previa, incluso si el anuncio está inactivo o fuera de fecha. |

Cada anuncio requiere `nombre_banner`, `ubicacion`, `texto_alternativo`, `inicio_en` y `fin_en`. `destino_url` es opcional y debe usar HTTPS. Las fechas se editan en America/Lima y se envían como ISO 8601 con zona. Se permiten JPG/JPEG, PNG y WebP estáticos de hasta 2 000 000 bytes, con extensión, MIME y formato real coherentes. Las medidas objetivo son 970 × 250 px en superior e inferior y 300 × 600 px en lateral. Un solapamiento entre campañas activas del mismo espacio devuelve `409`. Dos campañas pueden compartir el instante de transición porque la vigencia incluye el inicio y excluye el fin.

`GET /api/publico/publicidad` devuelve solo las ubicaciones con una campaña propia vigente o una unidad de AdSense configurada para servir de respaldo. En modo `propia` solo se publica la campaña propia. En modo `adsense` se intenta servir la unidad cuando no hay una campaña propia. En modo `desactivada` se oculta el espacio. El modo inicial es `propia` y AdSense queda apagado. La página omite el lateral en móvil, incluida la carga del anuncio.

`GET /api/publico/publicidad/imagenes/:id` comprueba el estado, la vigencia y la modalidad antes de servir el archivo. La API entrega las imágenes mediante rutas del portal y almacena los originales en una carpeta autenticada de Cloudinary separada de la biblioteca editorial. Los archivos heredados fuera de esa carpeta requieren reemplazo para publicarse. Los reintentos de limpieza se conservan en PostgreSQL.

La migración `20261215000300_espacios_publicitarios` crea la configuración y la cola de limpieza. AdSense requiere validar el dominio con Google y configurar sus IDs públicos antes de activarlo. Las pruebas locales simulan los proveedores.

Para QA, preparar una base descartable `portal_bloque03_qa` en PostgreSQL de `127.0.0.1`. Desde `03_Desarrollo`, definir `DATABASE_URL` hacia esa base, aplicar las migraciones con `pnpm --filter api exec prisma migrate deploy` y cargar los roles con `pnpm --filter api exec prisma db execute --file prisma/carga_datos_iniciales.sql`. Definir `PRUEBAS_BLOQUE03=1` y ejecutar `pnpm --filter api test:e2e --runInBand publicidad-bloque03`. Las pruebas web específicas se ejecutan con `pnpm --filter web test Publicidad.test.tsx`.
