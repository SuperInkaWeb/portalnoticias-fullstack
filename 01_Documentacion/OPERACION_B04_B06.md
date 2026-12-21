# Operación local: configuración y datos iniciales

La API usa UTC por conexión PostgreSQL; negocio e interfaz mantienen `America/Lima`.
El panel `#configuracion` y `/api/administracion/configuracion` requieren Superadmin.
La consulta pública expone únicamente identidad del portal, contacto, textos legales,
región y redes. No devuelve configuración de infraestructura ni variables de entorno.
Logo y favicon aceptan URL HTTPS o ruta absoluta del mismo origen; no se cargan
archivos al proveedor desde este módulo. Los textos legales se muestran como texto.

## Primer Superadmin

1. Con un operador autorizado, verificar previamente una identidad OIDC real y su
   correo. La firma de un artículo no acredita una identidad ni concede permisos.
2. Guardar fuera de Git un JSON con las claves `nombre`, `correo`, `emisor` (HTTPS,
   terminado en `/`), `sujeto` y `conexion`. No incluir contraseñas ni tokens.
3. Desde `03_Desarrollo`, compilar API y aplicar migraciones/catálogos en PostgreSQL
   **local** con `DATABASE_URL` del entorno; no copiar sus valores al panel.
4. Ejecutar desde `apps/api`:

   `node scripts/primer-superadmin.cjs "RUTA_ABSOLUTA_JSON_PRIVADO" --confirmar`

El comando no contacta Auth0. La identidad debe ser verificada por el operador antes
de conceder acceso. Bloquea altas concurrentes, no promueve cuentas existentes y
repetir la misma alta no duplica usuarios. Si ya existe otro Superadmin, se detiene.
No habilita una ruta pública de registro ni modifica identidades existentes.

Para crear la primera cuenta en Neon mediante GitHub Actions, seguir el
[procedimiento B07](OPERACION_B07_DESPLIEGUE.md#primer-superadmin).

## Contenido privado

Desde `03_Desarrollo`:

`python scripts/preparar-contenido.py "RUTA_ZIP" "DIRECTORIO_PRIVADO_IGNORADO"`

Requiere Python y Pillow disponibles localmente. Conserva los OOXML originales y
las imágenes sin alterarlos, extrae Word/Excel y produce manifiesto, inventario y
errores privados. No ejecuta instrucciones del contenido ni consulta sus enlaces.
Propuestas y cronogramas no se convierten en noticias. La carpeta de origen
determina sección/categoría, con correspondencia al catálogo existente.
`Tendencias musicales` corresponde a `Tendencias musicales o últimos hits`.
La ausencia de resumen, portada, usuarios o equipos se registra sin inventarlos.
El cronograma conserva valores originales y fechas normalizadas cuando tienen
formato de fecha Excel; nunca programa publicaciones automáticamente.

Desde `apps/api`, revisar sin escribir noticias:

`node scripts/cargar-contenido-inicial.cjs "RUTA_ABSOLUTA_MANIFIESTO" --editor UUID_REAL`

Añadir `--aplicar` únicamente para cargar en PostgreSQL local, tras asignar un Editor
real autorizado y con una identidad de acceso activa mediante el módulo de usuarios
existente. Sin Editor, genera el
informe de pendientes y no inserta noticias. No crea usuarios ni asigna equipos.
Roles, secciones y categorías se preparan con el SQL idempotente existente:
`pnpm --filter api exec prisma db execute --file prisma/carga_datos_iniciales.sql`.

La carga crea solo borradores `nota`, conserva títulos, párrafos, firmas y fuentes,
sin completar resúmenes ni imágenes. Respeta cinco borradores activos por Editor.
La huella del DOCX determina un identificador estable y se registra como procedencia
en el historial; repetir el mismo archivo no duplica ni sobrescribe noticias
editadas/publicadas. Una nueva revisión del DOCX cambia su huella y requiere revisar
el inventario antes de cargarla. No publica, no sube imágenes ni contacta proveedores.
Los archivos privados, usuarios y equipos requieren autorización explícita; no deben
añadirse a Git. Una firma pública y un usuario de acceso son entidades distintas.
