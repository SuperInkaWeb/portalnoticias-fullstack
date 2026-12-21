# Importación institucional y administración de cuentas

## Importación desde el panel

El workflow **Preparar base Neon** vuelve a su configuración original para migraciones, catálogos y vinculación del primer Superadministrador. La carga institucional mediante GitHub Actions se retira; la carga local ordinaria de borradores sigue disponible. No se necesita ningún secreto B06 de GitHub Actions para importar noticias desde el panel.

1. Preparar una base QA aislada mediante el procedimiento de despliegue autorizado. Aplicar las diez migraciones, incluida `20261218000100_recuperacion_cuentas`.
2. Utilizar el Superadministrador existente, activo y autenticado. La relación obligatoria `noticia.id_usuario_editor` apunta en esta operación excepcional al propio Superadministrador como propietario interno y responsable. No requiere crear un Editor, Supervisor ni un equipo; no cambia el rol de la cuenta. Conservar las firmas originales de los artículos.
3. Revisar los catorce resúmenes privados. Cada artículo debe tener `resumen_breve` (hasta 300 palabras), `resumen_aprobado: true` y ninguna estructura ambigua. Conservar los títulos, antetítulos, párrafos, autorías, fuentes, clasificación y huellas originales. No cambiar el archivo original hasta completar la revisión.
4. Iniciar sesión como Superadministrador. Abrir **Publicaciones → Importar noticias institucionales**, seleccionar el JSON privado y pulsar **Validar manifiesto**. Revisar el resultado. La validación editorial se ejecuta en una transacción de solo lectura; la comprobación habitual de sesión sigue funcionando.
5. Escribir `PUBLICAR 14 NOTICIAS` y pulsar **Importar y publicar** solo cuando la publicación del lote completo esté autorizada. El servidor vuelve a comprobar el manifiesto, su digest y el Superadministrador en la transacción que publica las quince entradas de historial (14 noticias y un registro de lote).
6. Revisar el listado administrativo de publicaciones, la portada, el detalle y la búsqueda. La carga solo publica notas textuales sin portada. Se conservan los permisos ordinarios de consulta, retiro y gestión; la carga excepcional no concede al propietario permisos de edición de borradores. Repetir con el mismo manifiesto, incluso desde otra cuenta de Superadministrador, conserva al responsable original y no crea duplicados ni vuelve a publicar noticias retiradas; un lote distinto se rechaza.

El manifiesto no se conserva como archivo ni se incorpora a Git. Los campos de noticias se guardan en la base de datos y el historial registra hashes, nombre del archivo de origen y Superadministrador responsable. Conservar los documentos originales y los manifiestos en almacenamiento privado. Utilizar exclusivamente datos sintéticos en la primera prueba QA.

## Cuentas con invitación pendiente

En Superadministrador → Usuarios → Modificar, editar nombre, correo y Supervisor. Si cambia el correo, el portal verifica disponibilidad local y en Auth0, deshabilita las identidades anteriores, revoca las sesiones, bloquea la cuenta de contraseña anterior gestionada por el portal y solicita una nueva invitación. La asociación con el usuario y su historial se conserva. El enlace previo no concede acceso al portal. Si el proveedor falla, el acceso anterior sigue revocado y el estado permite reintentar; no se reanuda la invitación anterior.

Para cancelar, pulsar **Cancelar invitación** y confirmar. La desactivación local es inmediata; si falla el bloqueo del proveedor, quedará una cancelación pendiente que debe reintentarse. Las cuentas externas que el portal no creó (por ejemplo Google) no se bloquean en el proveedor; su vínculo local se revoca cuando se recupera el correo.

## Cuentas activadas

- El personal solicita cambios de nombre o correo desde Inicio → Solicitar actualización de datos. El Supervisor puede canalizar solicitudes de sus Editores asignados. Solo el Superadministrador puede resolverlas. La modificación de nombre conserva el historial y el usuario original.
- El Superadministrador recupera el correo desde Usuarios → Modificar → Recuperar o cambiar correo, registrando una referencia de la comprobación de identidad realizada por un canal autorizado. Ante pérdida de acceso, esta comprobación se hace fuera del portal. La operación requiere un nuevo correo disponible y no permite recuperar el propio Superadministrador bloqueando el último acceso administrativo.
- La cuenta recibe una invitación nueva mediante Auth0; el acceso requiere coincidencia exacta del correo nuevo verificado, una identidad activa y una invitación vigente. El historial y el identificador interno del usuario se conservan. Los accesos previos quedan revocados. Las identidades de contraseña gestionadas anteriores se bloquean y conservan su asociación histórica; no se reciclan sus enlaces ni se vinculan cuentas externas por mera coincidencia de correo.
- La recuperación de contraseña se inicia en el formulario de Auth0. El portal no recoge ni muestra contraseñas. El Superadministrador puede habilitar una cuenta desactivada previamente activada, revocar el acceso o reasignar el Supervisor. Una invitación cancelada no se reactiva mediante el botón de acceso.

## Configuración y pruebas

Se mantienen las variables existentes `AUTH0_ISSUER_BASE_URL`, `AUTH0_CLIENT_ID`, `AUTH0_M2M_CLIENT_ID`, `AUTH0_M2M_CLIENT_SECRET`, `AUTH0_DATABASE_CONNECTION` y `AUTH0_ACCESS_ROLE_ID`. La aplicación M2M necesita `read:users` y `update:users` (comprobar titularidad y bloquear las cuentas anteriores), además de las autorizaciones habituales para alta y asignación de acceso. Validar los permisos y las plantillas de Auth0 en QA antes de probar correos reales. Las pruebas locales utilizan proveedores simulados y PostgreSQL aislado; no prueban la entrega real de correo ni cambian el tenant externo.
