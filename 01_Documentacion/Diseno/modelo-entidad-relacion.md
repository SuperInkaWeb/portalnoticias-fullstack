# Modelo entidad–relación

**Entrega del día 2 actualizada el 11 de noviembre de 2026**

Modelo del núcleo editorial y sus módulos complementarios para PostgreSQL, basado en [Alcance y requisitos](../Analisis/01-alcance-y-requisitos.md). Las entidades y relaciones principales fueron revisadas con el responsable del proyecto. Los nombres de campos, claves y restricciones de este documento son una propuesta técnica para revisar; todavía no constituyen una migración ni una base implementada.

El modelo incorpora hasta tres autores por versión y los banners del prototipo. El registro de visitas y el ranking quedan fuera del lanzamiento.

[Abrir el diagrama SVG](modelo-entidad-relacion.svg).

## Cómo leer el diagrama

PK identifica un registro; FK lo relaciona con otra tabla; UK señala un valor único. `||` significa exactamente uno; `o|`, cero o uno; `o{`, cero o muchos; `|{`, uno o muchos. Una relación admite cero registros cuando el elemento puede existir antes de recibir asociaciones: una sección recién creada, por ejemplo, aún puede no tener categorías.

Se representan 23 entidades principales y tres tablas de unión. Versión–Autor conserva la posición y el crédito público de cada autor.

```mermaid
erDiagram
    direction LR
    ROL ||--o{ USUARIO : asignado
    ROL ||--o{ ROL_PERMISO : habilita
    PERMISO ||--o{ ROL_PERMISO : integra
    USUARIO ||--o{ NOTICIA : responsable
    NOTICIA ||--|{ VERSION_NOTICIA : conserva
    NOTICIA o|--o| VERSION_NOTICIA : selecciona_publica
    SECCION ||--o{ CATEGORIA : contiene
    SECCION o|--o{ VERSION_NOTICIA : clasifica
    CATEGORIA o|--o{ VERSION_NOTICIA : clasifica
    VERSION_NOTICIA ||--o{ VERSION_ETIQUETA : tiene
    ETIQUETA ||--o{ VERSION_ETIQUETA : identifica
    USUARIO ||--o{ RECURSO_MULTIMEDIA : registra
    VERSION_NOTICIA ||--o{ USO_RECURSO_VERSION : utiliza
    RECURSO_MULTIMEDIA ||--o{ USO_RECURSO_VERSION : aparece
    VERSION_NOTICIA ||--o{ REVISION_EDITORIAL : recibe
    USUARIO ||--o{ REVISION_EDITORIAL : supervisor
    NOTICIA ||--o{ SOLICITUD_EDITORIAL : recibe
    VERSION_NOTICIA o|--o{ SOLICITUD_EDITORIAL : afecta
    USUARIO ||--o{ SOLICITUD_EDITORIAL : solicita
    USUARIO o|--o{ SOLICITUD_EDITORIAL : resuelve
    NOTICIA ||--o{ PROGRAMACION_PUBLICACION : conserva
    VERSION_NOTICIA ||--o{ PROGRAMACION_PUBLICACION : publica
    REVISION_EDITORIAL ||--o{ PROGRAMACION_PUBLICACION : respalda
    USUARIO ||--o{ PROGRAMACION_PUBLICACION : autoriza
    USUARIO o|--o{ EVENTO_HISTORIAL : realiza
    NOTICIA o|--o{ EVENTO_HISTORIAL : registra
    VERSION_NOTICIA o|--o{ EVENTO_HISTORIAL : detalla
    USUARIO ||--o{ SESION_USUARIO : inicia
    USUARIO ||--o{ IDENTIDAD_ACCESO : vincula
    IDENTIDAD_ACCESO ||--o{ SESION_USUARIO : autentica
    USUARIO ||--o{ NOTIFICACION : recibe
    NOTICIA o|--o{ NOTIFICACION : referencia
    REVISION_EDITORIAL o|--o{ NOTIFICACION : comunica
    SOLICITUD_EDITORIAL o|--o{ NOTIFICACION : informa
    USUARIO ||--o{ CONFIGURACION_PORTAL : actualiza
    CONFIGURACION_PORTAL ||--o{ ENLACE_SOCIAL : presenta
    USUARIO ||--o{ ENLACE_SOCIAL : administra
    NOTICIA ||--o{ NOTICIA_DESTACADA : conserva
    USUARIO ||--o{ NOTICIA_DESTACADA : confirma
    NOTICIA ||--o{ REDIRECCION_NOTICIA : recibe
    VERSION_NOTICIA ||--o{ VERSION_AUTOR : acredita
    FIRMA_EDITORIAL ||--o{ VERSION_AUTOR : identifica
    RECURSO_MULTIMEDIA o|--o{ FIRMA_EDITORIAL : foto_perfil
    RECURSO_MULTIMEDIA o|--o{ VERSION_AUTOR : foto_publicada
    USUARIO ||--o{ BANNER_PUBLICITARIO : administra

    USUARIO {
        uuid id_usuario PK
        uuid id_rol FK
        text correo UK

        boolean activo
    }
    IDENTIDAD_ACCESO {
        uuid id_identidad_acceso PK
        uuid id_usuario FK
        text emisor
        text sujeto
        text conexion
        boolean activa
    }
    ROL {
        uuid id_rol PK
        text codigo UK
    }
    PERMISO {
        uuid id_permiso PK
        text codigo UK
    }
    ROL_PERMISO {
        uuid id_rol PK,FK
        uuid id_permiso PK,FK
    }
    NOTICIA {
        uuid id_noticia PK
        uuid id_usuario_editor FK
        text slug UK
        uuid id_version_publica FK
        text estado_publicacion
        timestamptz enviada_papelera_en
    }
    VERSION_NOTICIA {
        uuid id_version_noticia PK
        uuid id_noticia FK
        integer numero
        uuid id_seccion FK
        uuid id_categoria FK
    }
    SECCION {
        uuid id_seccion PK
        text nombre_seccion UK
    }
    CATEGORIA {
        uuid id_categoria PK
        uuid id_seccion FK
        text nombre_categoria
    }
    ETIQUETA {
        uuid id_etiqueta PK
        text nombre_normalizado_etiqueta UK
    }
    VERSION_ETIQUETA {
        uuid id_version_noticia PK,FK
        uuid id_etiqueta PK,FK
    }
    RECURSO_MULTIMEDIA {
        uuid id_recurso_multimedia PK
        uuid id_usuario_registrador FK
        text proveedor
        text identificador_externo
    }
    USO_RECURSO_VERSION {
        uuid id_uso_recurso_version PK
        uuid id_version_noticia FK
        uuid id_recurso_multimedia FK
        text funcion
        integer orden
    }
    FIRMA_EDITORIAL {
        uuid id_firma_editorial PK
        text nombre_publico_firma
        text biografia
        uuid id_recurso_foto FK
    }
    VERSION_AUTOR {
        uuid id_version_noticia PK,FK
        uuid id_firma_editorial PK,FK
        smallint posicion
        text nombre_publico_autor
        uuid id_recurso_foto FK
    }
    BANNER_PUBLICITARIO {
        uuid id_banner_publicitario PK
        uuid id_usuario_actualizador FK
        text ubicacion
        text identificador_externo
        timestamptz inicio_en
        timestamptz fin_en
    }
    REVISION_EDITORIAL {
        uuid id_revision_editorial PK
        uuid id_version_noticia FK
        uuid id_usuario_supervisor FK
        text decision
    }
    SOLICITUD_EDITORIAL {
        uuid id_solicitud_editorial PK
        uuid id_noticia FK
        uuid id_version_noticia FK
        uuid id_usuario_solicitante FK
        uuid id_usuario_supervisor FK
    }
    PROGRAMACION_PUBLICACION {
        uuid id_programacion_publicacion PK
        uuid id_noticia FK
        uuid id_version_noticia FK
        uuid id_revision_editorial FK
        uuid id_usuario_supervisor FK
    }
    EVENTO_HISTORIAL {
        uuid id_evento_historial PK
        uuid id_usuario_actor FK
        uuid id_noticia FK
        uuid id_version_noticia FK
        text accion
    }
    SESION_USUARIO {
        uuid id_sesion_usuario PK
        uuid id_identidad_acceso FK
        uuid id_usuario FK
        text token_hash UK
        timestamptz vence_en
        timestamptz revocada_en
    }
    NOTIFICACION {
        uuid id_notificacion PK
        uuid id_usuario_destinatario FK
        uuid id_noticia FK
        uuid id_revision_editorial FK
        uuid id_solicitud_editorial FK
    }
    CONFIGURACION_PORTAL {
        smallint id_configuracion_portal PK
        text nombre_portal
        text zona_horaria
        uuid id_usuario_actualizador FK
    }
    ENLACE_SOCIAL {
        uuid id_enlace_social PK
        smallint id_configuracion_portal FK
        uuid id_usuario_actualizador FK
        text url
        boolean activo
    }
    NOTICIA_DESTACADA {
        uuid id_noticia_destacada PK
        uuid id_noticia FK
        uuid id_usuario_supervisor FK
        integer posicion
        boolean activo
    }
    REDIRECCION_NOTICIA {
        uuid id_redireccion_noticia PK
        text slug_anterior UK
        uuid id_noticia FK
        timestamptz creada_en
    }
```

## Datos y claves propuestos

El gráfico muestra solo los campos necesarios para leer las relaciones. Esta tabla completa los datos principales; los tipos, índices y validaciones exhaustivas corresponden al diccionario de datos posterior. UUID es la propuesta para los identificadores, no una decisión previa del usuario.

| Tabla | Datos principales y restricciones propuestas |
| --- | --- |
| Usuario | PK `id_usuario`, FK `id_rol`, nombre, correo administrativo opcional, activo y fechas. Una cuenta tiene un rol y puede vincular varias identidades verificadas. |
| Identidad de acceso | PK `id_identidad_acceso`, FK `id_usuario`, emisor, sujeto, conexión, estado activo y fecha de vinculación. La pareja emisor y sujeto es única. Auth0 gestiona las credenciales. |
| Rol | PK `id_rol`; código único, nombre y descripción. Tres roles internos: Editor, Supervisor y Superadministrador. |
| Permiso | PK `id_permiso`; código único, descripción y activo. Las asociaciones respetan la matriz de responsabilidades aprobada. |
| Rol–Permiso | PK compuesta (`id_rol`, `id_permiso`), ambas FK. Evita asignaciones duplicadas. |
| Noticia | PK `id_noticia`; FK obligatoria `id_usuario_editor`; slug único y estable tras publicar; estado de publicación, fecha de traslado a Papelera, fechas; FK opcional `id_version_publica`. La versión seleccionada debe pertenecer a esta noticia. |
| Versión de noticia | PK `id_version_noticia`, FK `id_noticia` y número único por noticia. Título, antetítulo opcional, resumen breve, cuerpo HTML saneado de Jodit, formato, fecha del hecho y fuentes opcionales. FK de sección y categoría, opcionales en borrador. Estado de trabajo, modalidad, fecha de publicación propuesta y retiro automático propuesto opcional. Los créditos se conservan en Versión–Autor. |
| Sección | PK `id_seccion`; nombre único, orden y activo. Desactivación lógica. |
| Categoría | PK `id_categoria`; FK obligatoria `id_seccion`; nombre único dentro de la sección, orden y activo. |
| Etiqueta | PK `id_etiqueta`; nombre, nombre normalizado único y activo. |
| Versión–Etiqueta | PK compuesta (`id_version_noticia`, `id_etiqueta`), ambas FK. No duplica la misma etiqueta en una versión. |
| Recurso multimedia | PK `id_recurso_multimedia`; FK obligatoria `id_usuario_registrador`; tipo imagen/video, proveedor Cloudinary/YouTube, identificador externo, ubicación, formato, tamaño y dimensiones cuando apliquen; crédito de origen, fecha y activo. Identidad externa única por proveedor y cuenta. El usuario que registra no equivale al autor de la imagen. |
| Uso de recurso en versión | PK `id_uso_recurso_version`; FK obligatorias `id_version_noticia` y `id_recurso_multimedia`; función portada/contenido/galería/video principal, posición, texto alternativo, crédito y pie opcional. Los metadatos utilizados se conservan por versión. El mismo recurso puede tener distintas funciones en una versión. |
| Firma editorial | PK `id_firma_editorial`, nombre público, biografía opcional, FK opcional `id_recurso_foto` y activo. La persona acreditada puede existir sin cuenta del panel. |
| Versión–Autor | PK compuesta (`id_version_noticia`, `id_firma_editorial`), ambas FK. Posición única de 1 a 3 por versión y copia del nombre público. Biografía y fotografía opcionales conservan lo aprobado cuando se muestran. |
| Banner publicitario | PK `id_banner_publicitario`, FK `id_usuario_actualizador`, nombre, ubicación, archivo de Cloudinary, formato, tamaño, texto alternativo, destino HTTPS opcional, inicio, fin y activo. Mantener los archivos publicitarios separados de los recursos editoriales. |
| Revisión editorial | PK `id_revision_editorial`; FK obligatorias `id_version_noticia` y `id_usuario_supervisor`; decisión aprobación/devolución, observaciones, fecha, modalidad/fecha autorizadas y retiro autorizado opcional. Conserva el contenido exacto evaluado mediante una instantánea de revisión; corregir y reenviar no sobrescribe decisiones anteriores. |
| Solicitud editorial | PK `id_solicitud_editorial`; FK obligatorias `id_noticia` y `id_usuario_solicitante`; FK opcionales `id_version_noticia` y `id_usuario_supervisor`; tipo, motivo, cambios propuestos, fecha, estado pendiente/aprobada/rechazada/cancelada, resolución y fecha de resolución. Si señala una versión, esta pertenece a la noticia. |
| Programación de publicación | PK `id_programacion_publicacion`; FK obligatorias `id_noticia`, `id_version_noticia`, `id_revision_editorial` y `id_usuario_supervisor`; fecha autorizada, retiro autorizado opcional, estado pendiente/ejecutada/cancelada/sustituida/expirada y ejecución real. Debe corresponder a la versión aprobada; máximo una programación pendiente por noticia. |
| Evento de historial | PK `id_evento_historial`; FK opcionales `id_usuario_actor`, `id_noticia` y `id_version_noticia`; origen usuario/sistema, acción, fecha, motivo cuando corresponda y detalle administrativo sin secretos. Para eventos administrativos se identifica el elemento afectado; sus FK concretas se completarán al modelar esos módulos. |
| Sesión de usuario | PK `id_sesion_usuario`; FK obligatoria `id_usuario` e identidad de la misma cuenta; hash único del identificador secreto, inicio, última actividad, vencimiento y fecha/motivo de revocación opcionales. Varias sesiones por usuario. No almacenar el token de acceso en texto plano ni copiarlo al historial. |
| Notificación | PK `id_notificacion`; FK obligatoria `id_usuario_destinatario`; tipo, mensaje, creación y lectura opcional; FK opcionales `id_noticia`, `id_revision_editorial` y `id_solicitud_editorial`. Si referencia varios elementos, deben corresponder al mismo asunto. Una fila por destinatario permite lectura independiente. |
| Configuración del portal | PK `id_configuracion_portal`, propuesta fija en 1 para impedir varias configuraciones; nombre, lema, zona horaria y fecha de actualización; FK obligatoria `id_usuario_actualizador`. Zona inicial America/Lima, sin personalización por usuario. Solo Superadministrador modifica. |
| Enlace social | PK `id_enlace_social`; FK obligatorias `id_configuracion_portal` y `id_usuario_actualizador`; título, URL, icono, orden, activo y fecha de actualización. Desactivación lógica y guardado explícito. |
| Noticia destacada | PK `id_noticia_destacada`; FK obligatorias `id_noticia` y `id_usuario_supervisor`; posición de 1 a 5, activo y fechas de confirmación/finalización. Máximo un registro activo por noticia y una noticia por posición activa. Conserva los registros anteriores. |
| Redirección de noticia | PK `id_redireccion_noticia`; slug anterior único, FK obligatoria `id_noticia` y fecha de creación. Resuelve directamente a la dirección vigente de la noticia, sin apuntar a otra redirección. |

## Integridad y ciclo editorial

- Crear noticia y primera versión en una misma operación. Una noticia conservada tiene al menos una versión; la pareja (`id_noticia`, `numero`) es única.
- Separar el estado público de Noticia del estado de trabajo de Versión: una noticia puede seguir publicada mientras una corrección está en Borrador, Pendiente de aprobación o Devuelto. No hay un estado indefinido Aprobado sin publicación o programación.
- El enlace a versión pública es opcional y exclusivo de su propia noticia. Conservar ese enlace durante un retiro no basta para hacerla visible: el portal verifica también el estado público y la vigencia. Una corrección devuelta no altera la versión pública.
- La categoría debe pertenecer a la sección de la versión. Propuesta: FK compuesta (`id_categoria`, `id_seccion`) a Categoría (`id_categoria`, `id_seccion`), además de la FK de sección; ambas son obligatorias al enviar, aunque admiten ausencia durante el borrador.
- Solo un uso con función portada y uno con función video principal por versión. El orden de galería no se repite dentro de la versión. El mismo recurso puede ser imagen de galería y portada mediante usos separados.
- Al enviar, exigir título hasta 140 caracteres, resumen breve hasta 300 palabras, clasificación, formato, uno a tres autores, modalidad y mínimos por formato. Portada si utiliza imágenes o video. Galería entre 2 y 10 imágenes. Video principal de YouTube cuando corresponda. El título basta para guardar un borrador.
- Imágenes JPEG/PNG/WebP hasta 2 MB; portada mínima 1200 × 675; texto alternativo y crédito requeridos en sus usos. Cloudinary guarda y entrega archivos; el panel y PostgreSQL controlan permisos, atribución y asociaciones. No sobrescribir ni borrar un original utilizado; una sustitución utiliza otro recurso.
- Cada revisión preserva una instantánea del contenido evaluado, sus asociaciones y su firma. Es una propuesta técnica para conservar lo revisado incluso si la misma versión es devuelta, corregida y reenviada. La representación de esa instantánea se detallará en el diccionario.
- Un Supervisor aprueba una versión concreta; la programación debe apuntar a esa aprobación y a la misma noticia/versión. La aplicación verifica rol, propiedad y estado además de las FK. Superadministrador no adquiere facultades editoriales por administrar permisos.
- Una modificación de horario autorizada sustituye la programación anterior de forma atómica. Una solicitud pendiente no cancela el horario vigente. Modificar contenido programado exige suspensión autorizada y nueva revisión.
- Publicar al aprobar no requiere programación futura: aprobación, cambio público y evento se registran juntos. El retiro automático autorizado también se conserva para una publicación inmediata; un proceso lo ejecuta y registra Expirado. Al recuperarse de una caída no se expone contenido cuyo retiro ya venció.
- Guardar instantes con zona horaria (`timestamptz` propuesto) y presentar/interpretar horarios del portal en America/Lima. Conservar fecha propuesta, autorizada y ejecución efectiva por separado.
- No borrar en cascada usuarios, versiones aprobadas, solicitudes, revisiones, historial ni recursos usados. El único borrado físico editorial permitido es un borrador propio nunca enviado; la implementación comprobará ese caso explícitamente. Las demás bajas son lógicas.

## Sesiones, avisos y administración

- Una cuenta puede mantener varias sesiones. Cada una vence como máximo a las ocho horas y se cierra tras 30 minutos de inactividad. El panel avisa para guardar. Cambiar o restablecer la contraseña, el rol, el estado activo o la identidad vinculada revoca las sesiones previas de esa cuenta. El servidor verifica vencimiento, inactividad y revocación en las operaciones protegidas.
- Auth0 autentica al personal con contraseña o Google. El portal conserva el rol, las identidades autorizadas y sus sesiones. Solo el Editor propietario envía temas a Papelera, donde se conservan su estado y su historial.
- Los avisos iniciales son internos al panel: devolución, aprobación/publicación/programación y resolución de solicitudes. Se conservan como leídos o no leídos; las observaciones completas permanecen en la revisión o solicitud. El enlace siempre vuelve a comprobar permisos, incluso si la persona cambió de rol después de recibirlo.
- Configuración y enlaces sociales requieren guardado explícito. Limpiar un formulario no elimina registros. Las modificaciones administrativas dejan evento de historial con el actor y el elemento afectado.
- La propuesta de destacado se conserva en Versión de noticia; Noticia destacada registra únicamente la confirmación del Supervisor. Cambiar el orden es una acción editorial del Supervisor. Solo noticias publicadas y vigentes se muestran, hasta cinco y sin posiciones repetidas. Al retirar o expirar se desactiva el destacado, conservando su historial; republicar no lo reactiva automáticamente sin confirmación.
- El cambio excepcional de slug reserva la dirección anterior y crea la redirección en la misma operación. La unicidad debe comprobarse entre slugs actuales y anteriores; dos restricciones únicas separadas no bastan. No se permite reutilizar una dirección histórica para otra noticia ni crear ciclos. Redirigir nunca da acceso a noticias retiradas, privadas o fuera de vigencia.

## Pendientes y límites de la entrega

**Autoría:** el público ve entre uno y tres nombres en el orden que indica el Editor, como «Por María Pérez y Carlos Ruiz». Versión–Autor conserva esos nombres y el perfil público utilizado. El Editor responsable de gestionar la noticia se registra en Noticia.

**Publicidad:** el Superadministrador gestiona banners en las posiciones superior, lateral superior y lateral inferior. Cada ubicación puede tener campañas sucesivas y admite un solo banner activo para un mismo instante. El fin de una campaña puede coincidir con el inicio de la siguiente.

El gráfico cubre el núcleo editorial, acceso, sesiones, avisos, configuración, enlaces, destacados, redirecciones y publicidad. El [diccionario de datos](diccionario-de-datos.md) detalla sus campos y restricciones.

La biblioteca usa la cuenta de Cloudinary del proyecto bajo gestión del Superadministrador. La configuración y la comprobación de cuotas corresponden al piloto.
