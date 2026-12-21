# Diccionario de datos v1

**Sprint 1 · Día 5 · 11 de noviembre de 2026 · Esquema inicial**

Este documento detalla las 26 tablas iniciales del [modelo entidad–relación](modelo-entidad-relacion.md) para PostgreSQL y la tabla adicional de invitaciones individuales del personal. Las claves, tipos, códigos internos, valores por defecto e índices son propuestas técnicas de esta jornada. Las decisiones de producto se mantienen en [Alcance y requisitos](../Analisis/01-alcance-y-requisitos.md).

**Lectura.** PK identifica una fila. FK referencia otra tabla. «Nulo» indica si se admite ausencia de valor. Un guion indica que el campo no tiene valor por defecto ni clave propia. Los límites condicionales se explican debajo de las tablas. Las marcas de tiempo son `timestamptz` y se presentan en America/Lima. `date` se reserva para fechas sin hora, como la fecha del hecho.

**Convención de nombres.** Los identificadores usan el prefijo `id_` seguido de la entidad o de la función de la referencia. Por ejemplo, `id_seccion` identifica una sección y `id_usuario_editor` indica qué usuario es responsable de la noticia. Los nombres repetidos incluyen su contexto, como `nombre_seccion` y `nombre_categoria`.

**Actividad 1 del día 3.** Revisar el propósito y el tipo PostgreSQL de cada campo. El primer bloque de revisión es Noticia y Versión de noticia. Noticia identifica la publicación y su dirección. Versión de noticia guarda el contenido que se revisa y puede reemplazarse. El título usa `varchar(140)` por su límite de caracteres. El resumen usa `text` y la aplicación limita su contenido a 300 palabras. El cuerpo de Jodit usa `text`. El número de versión usa `integer` para ordenar correcciones, y el identificador usa `uuid` para relacionar una versión con la noticia y sus revisiones.

## Acceso y permisos

### `rol`

Roles internos.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_rol` | `uuid` | No | PK | Identificador. |
| `codigo` | `text` | No | Único | editor, supervisor o superadmin. |
| `nombre_rol` | `text` | No | — | Nombre visible. |
| `descripcion` | `text` | Sí | — | Responsabilidades del rol. |

### `permiso`

Acciones disponibles dentro de la matriz de acceso.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_permiso` | `uuid` | No | PK | Identificador. |
| `codigo` | `text` | No | Único | Código estable de la acción. |
| `descripcion` | `text` | No | — | Acción autorizada. |
| `activo` | `boolean` | No | true | Desactivación lógica. |

### `rol_permiso`

Asociación entre rol y permiso.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_rol` | `uuid` | No | PK, FK rol.id_rol | Rol asignado. |
| `id_permiso` | `uuid` | No | PK, FK permiso.id_permiso | Permiso asociado. |

### `usuario`

Cuenta del personal del portal.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_usuario` | `uuid` | No | PK | Identificador. |
| `id_rol` | `uuid` | No | FK rol.id_rol | Único rol de la cuenta. |
| `id_supervisor` | `uuid` | Sí | FK usuario.id_usuario, índice | Único Supervisor del Editor. Inicialmente nulo para cuentas existentes; la API exige asignación a un Supervisor activo antes de enviar y restringe gestión al equipo. Solo Superadmin cambia la asignación, con auditoría. |
| `nombre_usuario` | `text` | No | — | Nombre de la persona. |
| `correo` | `text` | Sí | Único | Correo administrativo de la cuenta. El servicio lo normaliza. El acceso usa la identidad vinculada. |
| `activo` | `boolean` | No | — | Habilitación de la cuenta según el flujo de alta. |
| `creado_en` | `timestamptz` | No | now() | Creación. |
| `actualizado_en` | `timestamptz` | No | now() al crear | Última modificación. |

### `invitacion_usuario`

Alta individual por contraseña en Auth0. No contiene contraseñas ni enlaces de activación. Las cuentas anteriores sin invitación mantienen su acceso.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_invitacion_usuario` | `uuid` | No | PK | Identificador de invitación. |
| `id_usuario` | `uuid` | No | Único, FK usuario.id_usuario | Persona invitada. |
| `id_usuario_admin` | `uuid` | No | FK usuario.id_usuario | Administrador que inició el alta. |
| `estado` | `text` | No | pendiente | pendiente, preparando, enviada, error, activada o cancelada. |
| `intentos` | `integer` | No | 0 | Número de intentos de envío. |
| `id_operacion` | `uuid` | Sí | — | Identificador del intento en curso. |
| `procesando_hasta` | `timestamptz` | Sí | — | Reserva temporal que evita envíos simultáneos. |
| `enviada_en` | `timestamptz` | Sí | — | Última aceptación del envío por Auth0. |
| `vence_en` | `timestamptz` | Sí | — | Plazo de 24 horas para completar el alta e ingresar. |
| `activada_en` | `timestamptz` | Sí | — | Primer ingreso con invitación válida y correo verificado. |
| `ultimo_error` | `text` | Sí | — | Código interno de fallo sin secretos del proveedor. |
| `creada_en` | `timestamptz` | No | now() | Fecha de creación. |
| `actualizada_en` | `timestamptz` | No | now(); actualización automática | Última modificación. |

### `identidad_acceso`

Identidad OIDC autorizada de Auth0. La cuenta interna puede tener una identidad de la conexión de contraseña y otra de Google, con el mismo rol e historial.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_identidad_acceso` | `uuid` | No | PK | Identificador interno de la vinculación. |
| `id_usuario` | `uuid` | No | FK usuario.id_usuario | Cuenta titular del portal. |
| `emisor` | `text` | No | Único con sujeto | Claim `iss` validado del tenant de Auth0. |
| `sujeto` | `text` | No | Único con emisor | Claim `sub` validado de la identidad en Auth0. |
| `conexion` | `text` | No | — | Conexión autorizada, como `google-oauth2` o la conexión de contraseña del tenant. |
| `activa` | `boolean` | No | true | Habilitación de esta identidad dentro del portal. |
| `vinculada_en` | `timestamptz` | No | now() | Fecha de vinculación autorizada. |

### `sesion_usuario`

Acceso iniciado por una cuenta.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_sesion_usuario` | `uuid` | No | PK | Identificador interno. |
| `id_usuario` | `uuid` | No | FK usuario.id_usuario | Titular. |
| `id_identidad_acceso` | `uuid` | No | FK compuesta con id_usuario | Identidad con la que se abrió la sesión. Permite revocar solo el método afectado. |
| `token_hash` | `text` | No | Único | Hash del identificador secreto. |
| `iniciada_en` | `timestamptz` | No | now() | Inicio. |
| `ultima_actividad_en` | `timestamptz` | No | — | Última actividad válida. |
| `vence_en` | `timestamptz` | No | — | Límite absoluto de ocho horas desde el inicio. |
| `revocada_en` | `timestamptz` | Sí | — | Cierre o revocación. |
| `motivo_revocacion` | `text` | Sí | — | Motivo cuando corresponda. |

## Noticias y clasificación

### `noticia`

Identidad de la noticia y datos de su publicación vigente o más reciente.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_noticia` | `uuid` | No | PK | Identificador. |
| `id_usuario_editor` | `uuid` | No | FK usuario.id_usuario | Editor responsable. |
| `slug` | `text` | No | Único | Segmento de la URL. Estable después de publicar salvo cambio excepcional. |
| `estado_publicacion` | `text` | No | sin_publicar | sin_publicar, publicada, despublicada o expirada. |
| `enviada_papelera_en` | `timestamptz` | Sí | — | Fecha de traslado a Papelera por el Editor propietario. Nulo mantiene el tema en Mis temas. Conserva estado, versiones e historial. |
| `id_version_publica` | `uuid` | Sí | FK version_noticia.id_version_noticia | Versión pública actual o última seleccionada. Debe pertenecer a esta noticia. |
| `publicada_en` | `timestamptz` | Sí | — | Inicio efectivo de la publicación actual o más reciente. |
| `retiro_programado_en` | `timestamptz` | Sí | — | Fin de vigencia autorizado, también para publicación inmediata. |
| `creada_en` | `timestamptz` | No | now() | Creación. |
| `actualizada_en` | `timestamptz` | No | now() al crear | Última modificación. |

### `version_noticia`

Contenido y propuesta editorial sujetos a revisión.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_version_noticia` | `uuid` | No | PK | Identificador. |
| `id_noticia` | `uuid` | No | FK noticia.id_noticia | Noticia a la que pertenece. |
| `numero` | `integer` | No | Único por noticia | Secuencia positiva. |
| `titulo` | `varchar(140)` | No | — | Texto no vacío, suficiente para guardar borrador. |
| `antetitulo` | `text` | Sí | — | Texto previo al título. |
| `resumen_breve` | `text` | Sí | — | Obligatorio al enviar. |
| `cuerpo_html` | `text` | Sí | — | HTML editorial saneado por la API al guardar; el futuro Jodit consumirá este campo. |
| `formato` | `text` | Sí | — | nota, video, galeria o columna. Obligatorio al enviar. |
| `id_seccion` | `uuid` | Sí | FK seccion.id_seccion | Sección. Obligatoria al enviar. |
| `id_categoria` | `uuid` | Sí | FK categoria.id_categoria | Categoría de la sección elegida. Obligatoria al enviar. |
| `fecha_hecho` | `date` | Sí | — | Fecha del hecho. |
| `fuentes` | `text` | Sí | — | Fuentes y referencias. |
| `estado_trabajo` | `text` | No | borrador | borrador, pendiente_aprobacion, devuelta o cerrada. |
| `modalidad_propuesta` | `text` | Sí | — | inmediata o programada. Obligatoria al enviar. |
| `publicacion_propuesta_en` | `timestamptz` | Sí | — | Hora propuesta para modalidad programada. |
| `retiro_propuesto_en` | `timestamptz` | Sí | — | Vencimiento propuesto. |
| `destacado_propuesto` | `boolean` | No | false | Propuesta del Editor. |
| `mostrar_portada_en_tarjeta` | `boolean` | No | true | Visibilidad de la imagen en la tarjeta. |
| `creada_en` | `timestamptz` | No | now() | Creación de la versión. |
| `actualizada_en` | `timestamptz` | No | now() al crear | Último cambio. |
| `enviada_en` | `timestamptz` | Sí | — | Último envío. Cada envío se conserva también en el historial. |

### `seccion`

Agrupación principal del catálogo.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_seccion` | `uuid` | No | PK | Identificador. |
| `nombre_seccion` | `text` | No | Único | Nombre del catálogo acordado. |
| `orden` | `integer` | No | — | Posición de presentación. |
| `activo` | `boolean` | No | true | Disponibilidad para nuevas selecciones. |

### `categoria`

Clasificación dentro de una sección.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_categoria` | `uuid` | No | PK | Identificador. |
| `id_seccion` | `uuid` | No | FK seccion.id_seccion | Sección contenedora. |
| `nombre_categoria` | `text` | No | Único por sección | Nombre visible. |
| `orden` | `integer` | No | — | Posición dentro de su sección. |
| `activo` | `boolean` | No | true | Disponibilidad para nuevas selecciones. |

### `etiqueta`

Tema opcional para clasificar versiones.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_etiqueta` | `uuid` | No | PK | Identificador. |
| `nombre_etiqueta` | `text` | No | — | Nombre visible. |
| `nombre_normalizado_etiqueta` | `text` | No | Único | Valor normalizado para prevenir equivalentes. |
| `activo` | `boolean` | No | true | Disponibilidad. |

### `version_etiqueta`

Etiquetas asociadas a una versión.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_version_noticia` | `uuid` | No | PK, FK version_noticia.id_version_noticia | Versión clasificada. |
| `id_etiqueta` | `uuid` | No | PK, FK etiqueta.id_etiqueta | Etiqueta asignada. |

## Multimedia y firmas

### `recurso_multimedia`

Archivo de imagen o referencia externa reutilizable.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_recurso_multimedia` | `uuid` | No | PK | Identificador. |
| `id_usuario_registrador` | `uuid` | No | FK usuario.id_usuario | Usuario que registró el recurso. |
| `tipo` | `text` | No | — | imagen o video. |
| `proveedor` | `text` | No | — | cloudinary para imagen o youtube para video. |
| `espacio_proveedor` | `text` | No | — | Cuenta o espacio del proveedor. YouTube usa un espacio global. |
| `identificador_externo` | `text` | No | Único por proveedor y espacio | Identificador estable del recurso externo. |
| `ubicacion` | `text` | Sí | — | Ruta de entrega cuando corresponda. |
| `formato` | `text` | Sí | — | jpeg, png o webp para imágenes. |
| `tamano_bytes` | `integer` | Sí | — | Tamaño de la imagen. |
| `ancho_px` | `integer` | Sí | — | Ancho de la imagen. |
| `alto_px` | `integer` | Sí | — | Alto de la imagen. |
| `credito_origen` | `text` | Sí | — | Autoría o fuente original, distinta del usuario que cargó. |
| `creado_en` | `timestamptz` | No | now() | Registro. |
| `activo` | `boolean` | No | true | Disponibilidad en la biblioteca. |

La API de carga de imágenes exige `credito_origen` no vacío de hasta 500 caracteres, aunque la columna admite nulos para otros recursos. El usuario registrador procede de la sesión; formato, tamaño y dimensiones se comprueban en el servidor. El contrato de carga y recuperación se mantiene en [Multimedia editorial](contratos-api.md#multimedia-editorial).

Desde el día 13, los vídeos se registran como `tipo=video`, `proveedor=youtube`, `espacio_proveedor=global` e identificador externo del vídeo. `ubicacion` conserva la URL canónica de YouTube; no se almacena un archivo de vídeo. El vídeo principal y los complementarios se vinculan mediante `uso_recurso_version`, sin borrar referencias utilizadas por otras versiones. Los campos de cuerpo, fuentes, firmas y etiquetas utilizan las relaciones existentes, sin migración de esquema. Los contratos y la validación de cada formato se describen en [Formatos editoriales del día 13](contratos-api.md#formatos-editoriales-del-día-13).

### `uso_recurso_version`

Recurso utilizado en una posición o función editorial.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_uso_recurso_version` | `uuid` | No | PK | Identificador. |
| `id_version_noticia` | `uuid` | No | FK version_noticia.id_version_noticia | Versión que utiliza el recurso. |
| `id_recurso_multimedia` | `uuid` | No | FK recurso_multimedia.id_recurso_multimedia | Recurso utilizado. |
| `funcion` | `text` | No | — | portada, contenido, galeria o video_principal. |
| `orden` | `integer` | Sí | — | Posición positiva. Obligatoria en galería. |
| `texto_alternativo` | `text` | Sí | — | Obligatorio para imágenes al enviar. |
| `credito` | `text` | Sí | — | Crédito de la imagen al enviar. |
| `pie` | `text` | Sí | — | Pie opcional. |

La API de imágenes permite reemplazar el conjunto de usos de una versión propia editable en una transacción, conservando los originales y los usos de las demás versiones. Exige texto alternativo y crédito al asociar; los límites de entrada y las respuestas se mantienen en [Asociar imágenes a versiones](contratos-api.md#asociar-imágenes-a-versiones). La selección de portada valida 1200 × 675 como mínimo y utiliza el índice parcial existente de una portada por versión. La acción `imagenes_version_guardadas` conserva las selecciones anterior y nueva en `evento_historial.detalle`.

### `firma_editorial`

Identidad pública de autoría sin cuenta de acceso obligatoria.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_firma_editorial` | `uuid` | No | PK | Identificador. |
| `nombre_publico_firma` | `text` | No | — | Nombre de firma. |
| `biografia` | `text` | Sí | — | Descripción pública. |
| `id_recurso_foto` | `uuid` | Sí | FK recurso_multimedia.id_recurso_multimedia | Fotografía opcional de tipo imagen. |
| `activo` | `boolean` | No | true | Disponibilidad para asignaciones. |

### `version_autor`

Crédito público de un autor en una versión concreta. El nombre y apellido pueden guardarse juntos en el nombre público.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_version_noticia` | `uuid` | No | PK, FK version_noticia.id_version_noticia | Versión acreditada. |
| `id_firma_editorial` | `uuid` | No | PK, FK firma_editorial.id_firma_editorial | Identidad pública del autor. |
| `posicion` | `smallint` | No | 1 a 3, única por versión | Orden de presentación. |
| `nombre_publico_autor` | `text` | No | — | Nombre mostrado y conservado en la versión. |
| `biografia` | `text` | Sí | — | Copia de la biografía cuando se muestra. |
| `id_recurso_foto` | `uuid` | Sí | FK recurso_multimedia.id_recurso_multimedia | Imagen usada en la versión, si corresponde. |

## Flujo editorial

### `revision_editorial`

Decisión del Supervisor sobre el contenido evaluado.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_revision_editorial` | `uuid` | No | PK | Identificador. |
| `id_version_noticia` | `uuid` | No | FK version_noticia.id_version_noticia | Versión evaluada. |
| `id_usuario_supervisor` | `uuid` | No | FK usuario.id_usuario | Supervisor responsable. |
| `decision` | `text` | No | — | aprobada o devuelta. |
| `observaciones` | `text` | Sí | — | Obligatorias al devolver. |
| `decidida_en` | `timestamptz` | No | now() | Momento de la decisión. |
| `modalidad_autorizada` | `text` | Sí | — | inmediata o programada en una aprobación. |
| `publicacion_autorizada_en` | `timestamptz` | Sí | — | Horario autorizado en la aprobación programada. |
| `retiro_autorizado_en` | `timestamptz` | Sí | — | Fin de vigencia autorizado. |
| `contenido_evaluado` | `jsonb` | No | — | Copia inmutable de los campos, créditos ordenados y asociaciones evaluados, con los metadatos utilizados. |

### `solicitud_editorial`

Petición del Editor y su resolución.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_solicitud_editorial` | `uuid` | No | PK | Identificador. |
| `id_noticia` | `uuid` | No | FK noticia.id_noticia | Noticia afectada. |
| `id_version_noticia` | `uuid` | Sí | FK version_noticia.id_version_noticia | Versión afectada cuando aplica. |
| `id_usuario_solicitante` | `uuid` | No | FK usuario.id_usuario | Editor solicitante. |
| `id_usuario_supervisor` | `uuid` | Sí | FK usuario.id_usuario | Supervisor que resuelve, si corresponde. |
| `tipo` | `text` | No | — | modificacion, suspension, cambio_horario, cancelacion_programacion, retiro o republicacion. |
| `motivo` | `text` | No | — | Motivo informado por el Editor. |
| `publicacion_propuesta_en` | `timestamptz` | Sí | — | Nuevo horario solicitado cuando aplica. |
| `retiro_propuesto_en` | `timestamptz` | Sí | — | Nuevo cierre al solicitar cambio de horario. Nulo propone dejar la publicación sin retiro automático. |
| `estado` | `text` | No | pendiente | pendiente, aprobada, rechazada o cancelada. |
| `solicitada_en` | `timestamptz` | No | now() | Fecha de solicitud. |
| `resolucion` | `text` | Sí | — | Detalle cuando corresponda. |
| `cerrada_en` | `timestamptz` | Sí | — | Momento de resolución o cancelación. |

### `programacion_publicacion`

Ejecución futura autorizada de una versión aprobada.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_programacion_publicacion` | `uuid` | No | PK | Identificador. |
| `id_noticia` | `uuid` | No | FK noticia.id_noticia | Noticia programada. |
| `id_version_noticia` | `uuid` | No | FK version_noticia.id_version_noticia | Versión exacta que se debe publicar. |
| `id_revision_editorial` | `uuid` | No | FK revision_editorial.id_revision_editorial | Aprobación de contenido que respalda la ejecución. |
| `id_usuario_supervisor` | `uuid` | No | FK usuario.id_usuario | Supervisor que autorizó este horario. |
| `publicacion_autorizada_en` | `timestamptz` | No | — | Horario vigente de esta programación. |
| `retiro_autorizado_en` | `timestamptz` | Sí | — | Fin de vigencia. |
| `estado` | `text` | No | pendiente | pendiente, ejecutada, cancelada, sustituida o expirada. |
| `autorizada_en` | `timestamptz` | No | now() | Momento de autorización de este horario. |
| `ejecutada_en` | `timestamptz` | Sí | — | Publicación real cuando se ejecuta. |
| `cerrada_en` | `timestamptz` | Sí | — | Momento en que dejó de estar pendiente. |

### `evento_historial`

Registro de acciones editoriales y administrativas.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_evento_historial` | `uuid` | No | PK | Identificador. |
| `id_usuario_actor` | `uuid` | Sí | FK usuario.id_usuario | Cuenta que actúa, si el origen es usuario. |
| `id_noticia` | `uuid` | Sí | FK noticia.id_noticia | Noticia vinculada. |
| `id_version_noticia` | `uuid` | Sí | FK version_noticia.id_version_noticia | Versión vinculada. |
| `origen` | `text` | No | — | usuario o sistema. |
| `accion` | `text` | No | — | Código del evento. |
| `ocurrido_en` | `timestamptz` | No | now() | Momento efectivo. |
| `motivo` | `text` | Sí | — | Motivo de la acción cuando aplica. |
| `elemento_tipo` | `text` | Sí | — | Tipo del elemento administrativo afectado. |
| `id_elemento` | `text` | Sí | — | Identificador administrativo trazable, sin credenciales. |
| `detalle` | `jsonb` | Sí | — | Datos relevantes de la acción, como horarios previsto y real. |

### `notificacion`

Aviso individual dentro del panel.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_notificacion` | `uuid` | No | PK | Identificador. |
| `id_usuario_destinatario` | `uuid` | No | FK usuario.id_usuario | Persona que recibe el aviso. |
| `id_noticia` | `uuid` | Sí | FK noticia.id_noticia | Noticia relacionada. |
| `id_revision_editorial` | `uuid` | Sí | FK revision_editorial.id_revision_editorial | Decisión editorial relacionada. |
| `id_solicitud_editorial` | `uuid` | Sí | FK solicitud_editorial.id_solicitud_editorial | Solicitud relacionada. |
| `tipo` | `text` | No | — | devolucion, aprobacion, publicacion, programacion o resolucion_solicitud. |
| `mensaje` | `text` | No | — | Texto breve del aviso. |
| `creada_en` | `timestamptz` | No | now() | Fecha de generación. |
| `leida_en` | `timestamptz` | Sí | — | Fecha de lectura. Nulo indica no leída. |

## Administración del portal

### `configuracion_portal`

Identidad y ajustes generales del portal.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_configuracion_portal` | `smallint` | No | PK, valor 1 | Fila única de configuración. |
| `nombre_portal` | `text` | No | — | Nombre visible. |
| `lema` | `text` | Sí | — | Lema del portal. |
| `zona_horaria` | `text` | No | America/Lima | Zona de publicación y consulta. |
| `id_usuario_actualizador` | `uuid` | No | FK usuario.id_usuario | Superadministrador que guardó los cambios. |
| `actualizada_en` | `timestamptz` | No | now() al crear | Última actualización. |

### `enlace_social`

Enlace del pie de página.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_enlace_social` | `uuid` | No | PK | Identificador. |
| `id_configuracion_portal` | `smallint` | No | FK configuracion_portal.id_configuracion_portal | Portal al que pertenece. |
| `id_usuario_actualizador` | `uuid` | No | FK usuario.id_usuario | Superadministrador responsable. |
| `titulo` | `text` | No | — | Nombre visible. |
| `url` | `text` | No | — | URL HTTP o HTTPS válida. |
| `icono` | `text` | No | — | Identificador del icono. |
| `orden` | `integer` | No | — | Posición. |
| `activo` | `boolean` | No | true | Visibilidad. |
| `actualizado_en` | `timestamptz` | No | now() al crear | Última actualización. |

### `noticia_destacada`

Confirmación de destacado e historial de vigencia.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_noticia_destacada` | `uuid` | No | PK | Identificador. |
| `id_noticia` | `uuid` | No | FK noticia.id_noticia | Noticia destacada. |
| `id_usuario_supervisor` | `uuid` | No | FK usuario.id_usuario | Supervisor que confirma. |
| `posicion` | `integer` | No | 1 a 5 | Posición en el bloque. |
| `activo` | `boolean` | No | true | Confirmación activa. |
| `confirmada_en` | `timestamptz` | No | now() | Momento de confirmación. |
| `finalizada_en` | `timestamptz` | Sí | — | Momento de desactivación. |

### `redireccion_noticia`

Dirección pública anterior de una noticia.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_redireccion_noticia` | `uuid` | No | PK | Identificador. |
| `slug_anterior` | `text` | No | Único | Segmento reservado de una URL anterior. |
| `id_noticia` | `uuid` | No | FK noticia.id_noticia | Noticia de destino. |
| `creada_en` | `timestamptz` | No | now() | Momento del cambio. |

### `banner_publicitario`

Campaña con una única imagen adaptable. Las fechas se introducen en hora de Perú (America/Lima). El archivo se aloja en Cloudinary separado de la biblioteca editorial.

| Campo | Tipo PostgreSQL | Nulo | Clave, límite o valor inicial | Uso |
| --- | --- | --- | --- | --- |
| `id_banner_publicitario` | `uuid` | No | PK | Identificador. |
| `id_usuario_actualizador` | `uuid` | No | FK usuario.id_usuario | Superadministrador que guardó el banner. |
| `nombre_banner` | `text` | No | — | Nombre interno de la campaña. |
| `ubicacion` | `text` | No | — | superior, lateral o inferior para nuevas campañas. |
| `identificador_externo` | `text` | No | — | Identificador del archivo publicitario en Cloudinary. |
| `formato` | `text` | No | — | jpeg, png o webp para nuevas imágenes. |
| `tamano_bytes` | `integer` | No | 1 a 2 000 000 | Límite por archivo publicitario. |
| `texto_alternativo` | `text` | No | — | Descripción accesible del material. |
| `destino_url` | `text` | Sí | HTTPS | Dirección opcional al pulsar el banner. |
| `inicio_en` | `timestamptz` | No | — | Primer instante de vigencia. |
| `fin_en` | `timestamptz` | No | Posterior a inicio | Primer instante fuera de vigencia. |
| `activo` | `boolean` | No | false | Habilitación explícita de la campaña. |
| `actualizado_en` | `timestamptz` | No | now() al crear | Última modificación. |

### espacio_publicitario

Una configuración por ubicación. En ausencia de fila se aplica la modalidad propia.

| Campo | Tipo PostgreSQL | Uso |
| --- | --- | --- |
| ubicacion | text | PK. superior, lateral o inferior. |
| modalidad | text | propia, adsense o desactivada. |
| adsense_cliente | text | ID público de editor de AdSense, obligatorio en modo adsense. |
| adsense_unidad | text | ID público de unidad de AdSense, obligatorio en modo adsense. |

### limpieza_banner

Cola persistente de limpieza de banners en Cloudinary. Contiene el identificador externo como PK y una fecha de próximo intento. El alta o reemplazo reserva el identificador antes de cargar. Guardar la imagen y retirar su reserva ocurre en la misma transacción. Un reemplazo, una eliminación o una carga sin confirmar dejan el recurso pendiente de limpieza.

## Restricciones e índices

**Actividad 2 del día 3.** La columna «Nulo» describe lo que PostgreSQL admite al guardar una fila. Por ejemplo, `titulo` es obligatorio desde el borrador, y `resumen_breve`, `id_seccion` e `id_categoria` pueden completarse antes de enviar. La API comprueba los datos exigidos en cada etapa. PostgreSQL protege las relaciones y la unicidad aunque dos operaciones intenten guardar datos al mismo tiempo.

Las PK y las restricciones únicas ya aportan su índice. Los índices siguientes se proponen para consultas y reglas concretas. La medición de rendimiento y la elección de índices de búsqueda de texto se harán al implementar con datos representativos.

| Área | Restricciones e índices propuestos |
| --- | --- |
| Acceso | Unicidad de códigos de rol y permiso, correo administrativo, pareja `identidad_acceso(emisor, sujeto)` y `sesion_usuario.token_hash`. La FK compuesta de sesión verifica que la identidad pertenezca al usuario. Índices en `usuario(id_rol)`, `rol_permiso(id_permiso)`, `identidad_acceso(id_usuario)` y, en la migración, sesiones sin revocar por usuario. Inicio ≤ última actividad ≤ vencimiento y vencimiento ≤ inicio + 8 h. La API aplica inactividad y revocación según RF-001. |
| Noticia y versión | Slug único. Índice `noticia(id_usuario_editor, enviada_papelera_en, actualizada_en)` para el panel. Unicidad de `version_noticia(id_noticia, numero)` y `version_noticia(id_noticia, id_version_noticia)`. La FK compuesta `noticia(id_noticia, id_version_publica)` apunta a `version_noticia(id_noticia, id_version_noticia)`. Se crea noticia y primera versión en una transacción, con la referencia pública inicialmente nula. Índice parcial por `publicada_en` para noticias publicadas fuera de Papelera. |
| Clasificación | Unicidad de sección por `nombre_seccion`, de categoría por `(id_seccion, nombre_categoria)` y de etiqueta por `nombre_normalizado_etiqueta`. La FK compuesta `version_noticia(id_categoria, id_seccion)` apunta a la clave única `categoria(id_categoria, id_seccion)`. Si hay categoría, exigir sección. La PK de `version_etiqueta(id_version_noticia, id_etiqueta)` evita duplicados. Indexar también `version_etiqueta(id_etiqueta)` para la consulta inversa. |
| Autoría | PK de `version_autor(id_version_noticia, id_firma_editorial)` para evitar repetir un autor. Unicidad de `(id_version_noticia, posicion)` y posición entre 1 y 3. Admitir cero créditos durante el borrador y exigir entre uno y tres al enviar. Índice `version_autor(id_firma_editorial, id_version_noticia)` para «Más de este autor», filtrando por versión pública vigente. |
| Multimedia | Unicidad de `recurso_multimedia(proveedor, espacio_proveedor, identificador_externo)`. Índice en `uso_recurso_version(id_recurso_multimedia)` para verificar asociaciones antes de retirar un recurso. Unicidad parcial por versión para portada y video principal, y por `(id_version_noticia, orden)` para galería. El servicio comprueba tipo de recurso y reglas del formato al enviar. |
| Revisión y solicitudes | Índices `revision_editorial(id_version_noticia, decidida_en)` y `solicitud_editorial(estado, solicitada_en)`. La FK compuesta de solicitud con `(id_noticia, id_version_noticia)` impide referenciar una versión ajena. Revisiones de devolución requieren observaciones. Una solicitud aprobada o rechazada requiere Supervisor y fecha de cierre. Una cancelada puede conservar fecha de cierre sin Supervisor. |
| Programación | Unicidad parcial en `id_noticia` con estado pendiente. Índice parcial por `publicacion_autorizada_en` para buscar programaciones pendientes. FK compuestas de `(id_noticia, id_version_noticia)` a versión y de `(id_version_noticia, id_revision_editorial)` a la clave única `revision_editorial(id_version_noticia, id_revision_editorial)`. El servicio verifica que la revisión sea una aprobación. Cambiar el horario conserva la aprobación de contenido y registra al Supervisor que confirma el nuevo horario. |
| Avisos e historial | Índices `notificacion(id_usuario_destinatario, creada_en)`, `evento_historial(id_noticia, ocurrido_en)` y `evento_historial(id_usuario_actor, ocurrido_en)`. Las referencias de un aviso deben corresponder al mismo asunto. En historial, actor obligatorio si el origen es usuario y ausente si es sistema. Cuando se identifiquen noticia y versión, ambas deben coincidir. |
| Configuración y enlaces | `configuracion_portal.id_configuracion_portal` solo admite 1. Índice `enlace_social(id_configuracion_portal, activo, orden)` para consultar el pie. |
| Destacados | Posiciones de 1 a 5. Unicidad parcial por noticia y por posición con `activo = true`. La consulta pública también exige publicación vigente. |
| Publicidad | `inicio_en < fin_en`. Exigir que los intervalos activos de una ubicación no se solapen, con límites `[inicio_en, fin_en)`. Al habilitar o editar, validar dentro de una transacción que serialice los cambios de esa ubicación. Índice parcial en `(ubicacion, inicio_en, fin_en)` para banners activos. Desactivar conserva la campaña. Eliminar retira el registro y encola la limpieza del archivo propio. |
| Redirecciones | `slug_anterior` único e índice por `id_noticia`. Reservar el slug actual y el anterior en la misma operación de cambio. La comprobación de colisiones entre tablas debe serializarse con las demás altas o cambios de slug. La redirección resuelve a la URL vigente de la misma noticia y respeta su visibilidad. |

Las referencias a usuarios, catálogos, versiones, recursos y registros históricos se conservan con bajas lógicas y FK que impiden borrar filas referenciadas. La eliminación de un borrador propio nunca enviado requiere una operación explícita que compruebe el historial y quite solo sus dependencias descartables. Los recursos compartidos se conservan.

## Estados y fechas

**Actividad 3 del día 3.** Separar el estado de la versión en edición, la visibilidad de la noticia y el estado de su programación. Una noticia publicada puede tener una corrección pendiente de aprobación al mismo tiempo. El público sigue viendo la versión vigente hasta que corresponda publicar su reemplazo.

| Dato | Valores o condición | Efecto |
| --- | --- | --- |
| Trabajo de una versión | Borrador → Pendiente de aprobación → Devuelta o Cerrada | Borrador y Devuelta permiten correcciones según las reglas aprobadas. Pendiente bloquea la edición. Cerrada es un código interno para una versión aprobada e inmutable. |
| Visibilidad de una noticia | Sin publicar, Publicada, Despublicada o Expirada | Una corrección puede estar en borrador o en revisión mientras el público sigue viendo la versión anterior. El panel deriva Programada de una programación pendiente vigente. |
| Papelera | `noticia.enviada_papelera_en` | Solo el Editor propietario mueve temas elegibles. Se excluyen de Mis temas, su búsqueda y exportación. Se conservan el estado, las versiones y el historial. |
| Solicitud | Pendiente → Aprobada, Rechazada o Cancelada | La solicitud y la noticia tienen estados independientes. Un horario pendiente de resolución mantiene el anterior. |
| Programación | Pendiente → Ejecutada, Cancelada, Sustituida o Expirada | Solo se ejecuta una programación vigente y autorizada. Si su retiro ya venció al recuperarse de una caída, se registra expiración sin exponer el contenido. |
| Fecha del hecho | `version_noticia.fecha_hecho` | Dato editorial opcional, independiente de la publicación. |
| Envío y decisión | `version_noticia.enviada_en`, `revision_editorial.decidida_en` | Último envío y fecha de cada decisión. Los envíos anteriores quedan en el historial. |
| Horas propuesta y autorizada | Versión o solicitud → revisión o programación | La propuesta se conserva. La programación guarda el horario aplicable, incluso si cambia después de aprobar el contenido. Si la hora propuesta ya pasó, el Supervisor confirma publicación inmediata o una nueva hora futura. |
| Ejecución y vigencia | `programacion_publicacion.ejecutada_en`, `noticia.publicada_en`, `noticia.retiro_programado_en` | La ejecución guarda la hora real. La visibilidad comienza con la publicación y termina en la hora de retiro autorizada, si existe, o al retirar manualmente. El historial registra cuándo se ejecutó cada acción. |

Al aprobar y publicar inmediatamente, guardar la decisión, la versión pública, su vigencia y el evento en una transacción. Una aprobación programada registra la decisión y el horario sin cambiar todavía la versión pública. La ejecución comprueba autorización, estado y vigencia en una transacción para que un reintento no publique dos veces. Una corrección aprobada reemplaza el contenido público cuando corresponde y conserva la fecha de inicio de esa publicación. Una republicación abre un nuevo periodo de visibilidad.

**Ejemplo.** El Editor propone las 10:00 y el Supervisor autoriza las 10:15. Si el sistema publica a las 10:17, las tres horas quedan registradas y el público ve las 10:17 como hora de publicación. Si el retiro autorizado es a las 18:00, la noticia deja de mostrarse a partir de esa hora. Si el sistema se recupera después de las 18:00 sin haberla publicado, registra la programación como expirada y esa versión queda sin publicar.

Para corregir una versión programada o devolver la noticia a Borrador tras cancelar la programación, conservar la versión aprobada e iniciar un borrador a partir de ella. Esta es una propuesta técnica para mantener íntegro el historial.

## Validaciones del flujo

- **Guardar borrador.** Título no vacío de hasta 140 caracteres. Generar slug único a partir del título al crear la noticia. Mantener el límite de cinco borradores activos por Editor. Cambiar el formato solo en Borrador, conservando el formato en correcciones de una publicación finalizada.
- **Enviar a revisión.** Exigir resumen breve no vacío de hasta 300 palabras, sección y categoría compatibles, formato, de uno a tres autores con nombre público y modalidad. Exigir hora propuesta para modalidad programada. Nota y columna requieren cuerpo. Galería requiere 2 a 10 imágenes ordenadas. Video requiere un enlace de YouTube disponible y apto para inserción como recurso principal. Imágenes o video requieren una portada. Para imágenes, exigir JPEG, PNG o WebP, hasta 2 MB y dimensiones positivas. La portada debe tener al menos 1200 × 675. Validar texto alternativo y crédito de cada imagen utilizada.
- **Revisar y preservar contenido.** El Supervisor resuelve sin editar el texto. `contenido_evaluado` conserva una copia de la versión y sus asociaciones tal como se evaluaron. Las correcciones posteriores no sobrescriben esa copia ni una versión aprobada. La biblioteca conserva los archivos usados por versiones o historial.
- **Publicar, retirar y republicar.** Verificar el estado público, la vigencia y la versión autorizada. El retiro manual requiere Supervisor y conserva noticia e historial. La republicación requiere aprobación y confirmación de vigencia. Un retiro automático autorizado puede aplicarse a publicaciones inmediatas o programadas.
- **Autorizar acciones.** Comprobar rol, permisos y propiedad en el servidor. El Editor actúa sobre sus propias noticias. El Supervisor revisa y controla publicación. El Superadministrador administra el sistema y consulta auditoría, con las restricciones editoriales ya definidas.
- **Vincular identidades.** El Superadministrador autoriza cada identidad tras verificar su titularidad. La API usa el emisor y sujeto del token validado y comprueba el estado de la identidad y la cuenta. Auth0 gestiona la contraseña y el enlace de activación. La coincidencia de correo por sí sola no concede acceso.

## Alcance y comprobaciones de implementación

- **Visitas.** Conteo de visitas y ranking fuera del lanzamiento según RF-044.
- **Acceso y operación.** Integrar Auth0, verificar ambos métodos y el alta inicial del Superadministrador. Configurar Cloudinary y comprobar capacidad, publicación programada y restauración de respaldos.

## Multimedia y almacenamiento — Bloque 01 (incremental)

| Entidad / campo | Tipo y restricciones | Propósito |
| --- | --- | --- |
| `recurso_multimedia.entrega_proveedor` | text NOT NULL, inicial `upload` | Distingue legado público de nuevas cargas `authenticated`; localizador nunca se devuelve al navegador. |
| `cuota_multimedia.id_usuario` | uuid PK/FK usuario | Una asignación por usuario; se conserva al cambiar rol y no se reinicia al regresar a Editor. |
| `limite_bytes` | bigint, inicial 100000000, 0–1000000000000 | Límite individual configurable. |
| `asignada_en` | timestamptz(3), inicial now | Ancla de periodos consecutivos de 30 días. |
| `periodo_multimedia.id_periodo` | uuid PK | Periodo contable. |
| `id_usuario`, `inicio`, `fin` | FK cuota; timestamptz(3); único usuario+inicio; fin>inicio | Periodo [inicio, fin), zona de presentación America/Lima. |
| `consumo_bytes`, `reservado_bytes` | bigint >=0, inicial 0 | Consumo confirmado y reservas pendientes de ese periodo. |
| `operacion_multimedia.id_operacion` | uuid PK | Clave de idempotencia de carga o eliminación. |
| `id_usuario`, `id_periodo` | FK usuario y periodo; periodo opcional | Propietario y periodo que puede devengar/reintegrar consumo. |
| `id_recurso` | uuid opcional, **sin FK**; único tipo+recurso | Recibo retenido incluso después de borrar físicamente el recurso. |
| `tipo`, `estado` | text | carga/eliminacion; reservada, confirmada, limpieza_pendiente, fallida, eliminando, eliminada. |
| `bytes`, `huella` | bigint >=0; SHA-256 opcional | Contabilidad y comprobación de archivo+crédito en reintentos. No contiene bytes ni contenido editorial. |
| `identificador_externo`, `espacio_proveedor`, `entrega_proveedor` | text | Localizador interno recuperable del intento; nunca credenciales. |
| `vence_en`, `creada_en`, `actualizada_en` | timestamptz(3) | Plazo de conciliación/reclamo y trazabilidad. |

Índices por estado+vencimiento y usuario+fecha. El trigger `usuario_cuota_editor` inicializa con `ON CONFLICT DO NOTHING` al insertar/asignar Editor, y el backfill inicializa editores existentes. No hay consumo histórico inicial. El borrado de un usuario sin operaciones puede retirar su asignación/periodos vacíos en cascada; las operaciones conservadas tienen FK restrictivas y bloquean la pérdida de sus recibos. Los eventos de cuota y operaciones identifican al actor, sin almacenar archivos ni secretos. Inventario de portadas y totales se calculan desde las referencias existentes; no duplican metadatos.
