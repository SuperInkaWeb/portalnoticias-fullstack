-- CreateTable
CREATE TABLE "rol" (
    "id_rol" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre_rol" TEXT NOT NULL,
    "descripcion" TEXT,

    CONSTRAINT "rol_pkey" PRIMARY KEY ("id_rol")
);

-- CreateTable
CREATE TABLE "permiso" (
    "id_permiso" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "permiso_pkey" PRIMARY KEY ("id_permiso")
);

-- CreateTable
CREATE TABLE "rol_permiso" (
    "id_rol" UUID NOT NULL,
    "id_permiso" UUID NOT NULL,

    CONSTRAINT "rol_permiso_pkey" PRIMARY KEY ("id_rol","id_permiso")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id_usuario" UUID NOT NULL,
    "id_rol" UUID NOT NULL,
    "nombre_usuario" TEXT NOT NULL,
    "correo" TEXT,
    "activo" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id_usuario")
);

-- CreateTable
CREATE TABLE "identidad_acceso" (
    "id_identidad_acceso" UUID NOT NULL,
    "id_usuario" UUID NOT NULL,
    "emisor" TEXT NOT NULL,
    "sujeto" TEXT NOT NULL,
    "conexion" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "vinculada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "identidad_acceso_pkey" PRIMARY KEY ("id_identidad_acceso")
);

-- CreateTable
CREATE TABLE "sesion_usuario" (
    "id_sesion_usuario" UUID NOT NULL,
    "id_usuario" UUID NOT NULL,
    "id_identidad_acceso" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "iniciada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultima_actividad_en" TIMESTAMPTZ(3) NOT NULL,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "revocada_en" TIMESTAMPTZ(3),
    "motivo_revocacion" TEXT,

    CONSTRAINT "sesion_usuario_pkey" PRIMARY KEY ("id_sesion_usuario")
);

-- CreateTable
CREATE TABLE "noticia" (
    "id_noticia" UUID NOT NULL,
    "id_usuario_editor" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "estado_publicacion" TEXT NOT NULL DEFAULT 'sin_publicar',
    "enviada_papelera_en" TIMESTAMPTZ(3),
    "id_version_publica" UUID,
    "publicada_en" TIMESTAMPTZ(3),
    "retiro_programado_en" TIMESTAMPTZ(3),
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "noticia_pkey" PRIMARY KEY ("id_noticia")
);

-- CreateTable
CREATE TABLE "version_noticia" (
    "id_version_noticia" UUID NOT NULL,
    "id_noticia" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "titulo" VARCHAR(140) NOT NULL,
    "antetitulo" TEXT,
    "resumen_breve" VARCHAR(300),
    "cuerpo_html" TEXT,
    "formato" TEXT,
    "id_seccion" UUID,
    "id_categoria" UUID,
    "fecha_hecho" DATE,
    "fuentes" TEXT,
    "estado_trabajo" TEXT NOT NULL DEFAULT 'borrador',
    "modalidad_propuesta" TEXT,
    "publicacion_propuesta_en" TIMESTAMPTZ(3),
    "retiro_propuesto_en" TIMESTAMPTZ(3),
    "destacado_propuesto" BOOLEAN NOT NULL DEFAULT false,
    "mostrar_portada_en_tarjeta" BOOLEAN NOT NULL DEFAULT true,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviada_en" TIMESTAMPTZ(3),

    CONSTRAINT "version_noticia_pkey" PRIMARY KEY ("id_version_noticia")
);

-- CreateTable
CREATE TABLE "seccion" (
    "id_seccion" UUID NOT NULL,
    "nombre_seccion" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "seccion_pkey" PRIMARY KEY ("id_seccion")
);

-- CreateTable
CREATE TABLE "categoria" (
    "id_categoria" UUID NOT NULL,
    "id_seccion" UUID NOT NULL,
    "nombre_categoria" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categoria_pkey" PRIMARY KEY ("id_categoria")
);

-- CreateTable
CREATE TABLE "etiqueta" (
    "id_etiqueta" UUID NOT NULL,
    "nombre_etiqueta" TEXT NOT NULL,
    "nombre_normalizado_etiqueta" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "etiqueta_pkey" PRIMARY KEY ("id_etiqueta")
);

-- CreateTable
CREATE TABLE "version_etiqueta" (
    "id_version_noticia" UUID NOT NULL,
    "id_etiqueta" UUID NOT NULL,

    CONSTRAINT "version_etiqueta_pkey" PRIMARY KEY ("id_version_noticia","id_etiqueta")
);

-- CreateTable
CREATE TABLE "recurso_multimedia" (
    "id_recurso_multimedia" UUID NOT NULL,
    "id_usuario_registrador" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "proveedor" TEXT NOT NULL,
    "espacio_proveedor" TEXT NOT NULL,
    "identificador_externo" TEXT NOT NULL,
    "ubicacion" TEXT,
    "formato" TEXT,
    "tamano_bytes" INTEGER,
    "ancho_px" INTEGER,
    "alto_px" INTEGER,
    "credito_origen" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "recurso_multimedia_pkey" PRIMARY KEY ("id_recurso_multimedia")
);

-- CreateTable
CREATE TABLE "uso_recurso_version" (
    "id_uso_recurso_version" UUID NOT NULL,
    "id_version_noticia" UUID NOT NULL,
    "id_recurso_multimedia" UUID NOT NULL,
    "funcion" TEXT NOT NULL,
    "orden" INTEGER,
    "texto_alternativo" TEXT,
    "credito" TEXT,
    "pie" TEXT,

    CONSTRAINT "uso_recurso_version_pkey" PRIMARY KEY ("id_uso_recurso_version")
);

-- CreateTable
CREATE TABLE "firma_editorial" (
    "id_firma_editorial" UUID NOT NULL,
    "nombre_publico_firma" TEXT NOT NULL,
    "biografia" TEXT,
    "id_recurso_foto" UUID,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "firma_editorial_pkey" PRIMARY KEY ("id_firma_editorial")
);

-- CreateTable
CREATE TABLE "version_autor" (
    "id_version_noticia" UUID NOT NULL,
    "id_firma_editorial" UUID NOT NULL,
    "posicion" SMALLINT NOT NULL,
    "nombre_publico_autor" TEXT NOT NULL,
    "biografia" TEXT,
    "id_recurso_foto" UUID,

    CONSTRAINT "version_autor_pkey" PRIMARY KEY ("id_version_noticia","id_firma_editorial")
);

-- CreateTable
CREATE TABLE "revision_editorial" (
    "id_revision_editorial" UUID NOT NULL,
    "id_version_noticia" UUID NOT NULL,
    "id_usuario_supervisor" UUID NOT NULL,
    "decision" TEXT NOT NULL,
    "observaciones" TEXT,
    "decidida_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modalidad_autorizada" TEXT,
    "publicacion_autorizada_en" TIMESTAMPTZ(3),
    "retiro_autorizado_en" TIMESTAMPTZ(3),
    "contenido_evaluado" JSONB NOT NULL,

    CONSTRAINT "revision_editorial_pkey" PRIMARY KEY ("id_revision_editorial")
);

-- CreateTable
CREATE TABLE "solicitud_editorial" (
    "id_solicitud_editorial" UUID NOT NULL,
    "id_noticia" UUID NOT NULL,
    "id_version_noticia" UUID,
    "id_usuario_solicitante" UUID NOT NULL,
    "id_usuario_supervisor" UUID,
    "tipo" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "publicacion_propuesta_en" TIMESTAMPTZ(3),
    "retiro_propuesto_en" TIMESTAMPTZ(3),
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "solicitada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolucion" TEXT,
    "cerrada_en" TIMESTAMPTZ(3),

    CONSTRAINT "solicitud_editorial_pkey" PRIMARY KEY ("id_solicitud_editorial")
);

-- CreateTable
CREATE TABLE "programacion_publicacion" (
    "id_programacion_publicacion" UUID NOT NULL,
    "id_noticia" UUID NOT NULL,
    "id_version_noticia" UUID NOT NULL,
    "id_revision_editorial" UUID NOT NULL,
    "id_usuario_supervisor" UUID NOT NULL,
    "publicacion_autorizada_en" TIMESTAMPTZ(3) NOT NULL,
    "retiro_autorizado_en" TIMESTAMPTZ(3),
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "autorizada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ejecutada_en" TIMESTAMPTZ(3),
    "cerrada_en" TIMESTAMPTZ(3),

    CONSTRAINT "programacion_publicacion_pkey" PRIMARY KEY ("id_programacion_publicacion")
);

-- CreateTable
CREATE TABLE "evento_historial" (
    "id_evento_historial" UUID NOT NULL,
    "id_usuario_actor" UUID,
    "id_noticia" UUID,
    "id_version_noticia" UUID,
    "origen" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "ocurrido_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "motivo" TEXT,
    "elemento_tipo" TEXT,
    "id_elemento" TEXT,
    "detalle" JSONB,

    CONSTRAINT "evento_historial_pkey" PRIMARY KEY ("id_evento_historial")
);

-- CreateTable
CREATE TABLE "notificacion" (
    "id_notificacion" UUID NOT NULL,
    "id_usuario_destinatario" UUID NOT NULL,
    "id_noticia" UUID,
    "id_revision_editorial" UUID,
    "id_solicitud_editorial" UUID,
    "tipo" TEXT NOT NULL,
    "mensaje" TEXT NOT NULL,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leida_en" TIMESTAMPTZ(3),

    CONSTRAINT "notificacion_pkey" PRIMARY KEY ("id_notificacion")
);

-- CreateTable
CREATE TABLE "configuracion_portal" (
    "id_configuracion_portal" SMALLINT NOT NULL,
    "nombre_portal" TEXT NOT NULL,
    "lema" TEXT,
    "zona_horaria" TEXT NOT NULL DEFAULT 'America/Guayaquil',
    "id_usuario_actualizador" UUID NOT NULL,
    "actualizada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "configuracion_portal_pkey" PRIMARY KEY ("id_configuracion_portal")
);

-- CreateTable
CREATE TABLE "enlace_social" (
    "id_enlace_social" UUID NOT NULL,
    "id_configuracion_portal" SMALLINT NOT NULL,
    "id_usuario_actualizador" UUID NOT NULL,
    "titulo" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "icono" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enlace_social_pkey" PRIMARY KEY ("id_enlace_social")
);

-- CreateTable
CREATE TABLE "noticia_destacada" (
    "id_noticia_destacada" UUID NOT NULL,
    "id_noticia" UUID NOT NULL,
    "id_usuario_supervisor" UUID NOT NULL,
    "posicion" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "confirmada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizada_en" TIMESTAMPTZ(3),

    CONSTRAINT "noticia_destacada_pkey" PRIMARY KEY ("id_noticia_destacada")
);

-- CreateTable
CREATE TABLE "redireccion_noticia" (
    "id_redireccion_noticia" UUID NOT NULL,
    "slug_anterior" TEXT NOT NULL,
    "id_noticia" UUID NOT NULL,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redireccion_noticia_pkey" PRIMARY KEY ("id_redireccion_noticia")
);

-- CreateTable
CREATE TABLE "banner_publicitario" (
    "id_banner_publicitario" UUID NOT NULL,
    "id_usuario_actualizador" UUID NOT NULL,
    "nombre_banner" TEXT NOT NULL,
    "ubicacion" TEXT NOT NULL,
    "identificador_externo" TEXT NOT NULL,
    "formato" TEXT NOT NULL,
    "tamano_bytes" INTEGER NOT NULL,
    "texto_alternativo" TEXT NOT NULL,
    "destino_url" TEXT,
    "inicio_en" TIMESTAMPTZ(3) NOT NULL,
    "fin_en" TIMESTAMPTZ(3) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT false,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banner_publicitario_pkey" PRIMARY KEY ("id_banner_publicitario")
);

-- CreateIndex
CREATE UNIQUE INDEX "rol_codigo_key" ON "rol"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "permiso_codigo_key" ON "permiso"("codigo");

-- CreateIndex
CREATE INDEX "rol_permiso_id_permiso_idx" ON "rol_permiso"("id_permiso");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_correo_key" ON "usuario"("correo");

-- CreateIndex
CREATE INDEX "usuario_id_rol_idx" ON "usuario"("id_rol");

-- CreateIndex
CREATE INDEX "identidad_acceso_id_usuario_idx" ON "identidad_acceso"("id_usuario");

-- CreateIndex
CREATE UNIQUE INDEX "identidad_acceso_emisor_sujeto_key" ON "identidad_acceso"("emisor", "sujeto");

-- CreateIndex
CREATE UNIQUE INDEX "identidad_acceso_id_usuario_id_identidad_acceso_key" ON "identidad_acceso"("id_usuario", "id_identidad_acceso");

-- CreateIndex
CREATE UNIQUE INDEX "sesion_usuario_token_hash_key" ON "sesion_usuario"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "noticia_slug_key" ON "noticia"("slug");

-- CreateIndex
CREATE INDEX "noticia_id_usuario_editor_enviada_papelera_en_actualizada_e_idx" ON "noticia"("id_usuario_editor", "enviada_papelera_en", "actualizada_en");

-- CreateIndex
CREATE UNIQUE INDEX "version_noticia_id_noticia_numero_key" ON "version_noticia"("id_noticia", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "version_noticia_id_noticia_id_version_noticia_key" ON "version_noticia"("id_noticia", "id_version_noticia");

-- CreateIndex
CREATE UNIQUE INDEX "seccion_nombre_seccion_key" ON "seccion"("nombre_seccion");

-- CreateIndex
CREATE UNIQUE INDEX "categoria_id_seccion_nombre_categoria_key" ON "categoria"("id_seccion", "nombre_categoria");

-- CreateIndex
CREATE UNIQUE INDEX "categoria_id_categoria_id_seccion_key" ON "categoria"("id_categoria", "id_seccion");

-- CreateIndex
CREATE UNIQUE INDEX "etiqueta_nombre_normalizado_etiqueta_key" ON "etiqueta"("nombre_normalizado_etiqueta");

-- CreateIndex
CREATE INDEX "version_etiqueta_id_etiqueta_idx" ON "version_etiqueta"("id_etiqueta");

-- CreateIndex
CREATE UNIQUE INDEX "recurso_multimedia_proveedor_espacio_proveedor_identificado_key" ON "recurso_multimedia"("proveedor", "espacio_proveedor", "identificador_externo");

-- CreateIndex
CREATE INDEX "uso_recurso_version_id_recurso_multimedia_idx" ON "uso_recurso_version"("id_recurso_multimedia");

-- CreateIndex
CREATE INDEX "version_autor_id_firma_editorial_id_version_noticia_idx" ON "version_autor"("id_firma_editorial", "id_version_noticia");

-- CreateIndex
CREATE UNIQUE INDEX "version_autor_id_version_noticia_posicion_key" ON "version_autor"("id_version_noticia", "posicion");

-- CreateIndex
CREATE INDEX "revision_editorial_id_version_noticia_decidida_en_idx" ON "revision_editorial"("id_version_noticia", "decidida_en");

-- CreateIndex
CREATE UNIQUE INDEX "revision_editorial_id_version_noticia_id_revision_editorial_key" ON "revision_editorial"("id_version_noticia", "id_revision_editorial");

-- CreateIndex
CREATE INDEX "solicitud_editorial_estado_solicitada_en_idx" ON "solicitud_editorial"("estado", "solicitada_en");

-- CreateIndex
CREATE INDEX "evento_historial_id_noticia_ocurrido_en_idx" ON "evento_historial"("id_noticia", "ocurrido_en");

-- CreateIndex
CREATE INDEX "evento_historial_id_usuario_actor_ocurrido_en_idx" ON "evento_historial"("id_usuario_actor", "ocurrido_en");

-- CreateIndex
CREATE INDEX "notificacion_id_usuario_destinatario_creada_en_idx" ON "notificacion"("id_usuario_destinatario", "creada_en");

-- CreateIndex
CREATE INDEX "enlace_social_id_configuracion_portal_activo_orden_idx" ON "enlace_social"("id_configuracion_portal", "activo", "orden");

-- CreateIndex
CREATE UNIQUE INDEX "redireccion_noticia_slug_anterior_key" ON "redireccion_noticia"("slug_anterior");

-- CreateIndex
CREATE INDEX "redireccion_noticia_id_noticia_idx" ON "redireccion_noticia"("id_noticia");

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_id_rol_fkey" FOREIGN KEY ("id_rol") REFERENCES "rol"("id_rol") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_id_permiso_fkey" FOREIGN KEY ("id_permiso") REFERENCES "permiso"("id_permiso") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_id_rol_fkey" FOREIGN KEY ("id_rol") REFERENCES "rol"("id_rol") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "identidad_acceso" ADD CONSTRAINT "identidad_acceso_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sesion_usuario" ADD CONSTRAINT "sesion_usuario_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sesion_usuario" ADD CONSTRAINT "sesion_usuario_id_usuario_id_identidad_acceso_fkey" FOREIGN KEY ("id_usuario", "id_identidad_acceso") REFERENCES "identidad_acceso"("id_usuario", "id_identidad_acceso") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "noticia" ADD CONSTRAINT "noticia_id_usuario_editor_fkey" FOREIGN KEY ("id_usuario_editor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "noticia" ADD CONSTRAINT "noticia_id_noticia_id_version_publica_fkey" FOREIGN KEY ("id_noticia", "id_version_publica") REFERENCES "version_noticia"("id_noticia", "id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_noticia" ADD CONSTRAINT "version_noticia_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_noticia" ADD CONSTRAINT "version_noticia_id_seccion_fkey" FOREIGN KEY ("id_seccion") REFERENCES "seccion"("id_seccion") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_noticia" ADD CONSTRAINT "version_noticia_id_categoria_id_seccion_fkey" FOREIGN KEY ("id_categoria", "id_seccion") REFERENCES "categoria"("id_categoria", "id_seccion") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "categoria" ADD CONSTRAINT "categoria_id_seccion_fkey" FOREIGN KEY ("id_seccion") REFERENCES "seccion"("id_seccion") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_etiqueta" ADD CONSTRAINT "version_etiqueta_id_version_noticia_fkey" FOREIGN KEY ("id_version_noticia") REFERENCES "version_noticia"("id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_etiqueta" ADD CONSTRAINT "version_etiqueta_id_etiqueta_fkey" FOREIGN KEY ("id_etiqueta") REFERENCES "etiqueta"("id_etiqueta") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "recurso_multimedia" ADD CONSTRAINT "recurso_multimedia_id_usuario_registrador_fkey" FOREIGN KEY ("id_usuario_registrador") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "uso_recurso_version" ADD CONSTRAINT "uso_recurso_version_id_version_noticia_fkey" FOREIGN KEY ("id_version_noticia") REFERENCES "version_noticia"("id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "uso_recurso_version" ADD CONSTRAINT "uso_recurso_version_id_recurso_multimedia_fkey" FOREIGN KEY ("id_recurso_multimedia") REFERENCES "recurso_multimedia"("id_recurso_multimedia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "firma_editorial" ADD CONSTRAINT "firma_editorial_id_recurso_foto_fkey" FOREIGN KEY ("id_recurso_foto") REFERENCES "recurso_multimedia"("id_recurso_multimedia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_autor" ADD CONSTRAINT "version_autor_id_version_noticia_fkey" FOREIGN KEY ("id_version_noticia") REFERENCES "version_noticia"("id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_autor" ADD CONSTRAINT "version_autor_id_firma_editorial_fkey" FOREIGN KEY ("id_firma_editorial") REFERENCES "firma_editorial"("id_firma_editorial") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_autor" ADD CONSTRAINT "version_autor_id_recurso_foto_fkey" FOREIGN KEY ("id_recurso_foto") REFERENCES "recurso_multimedia"("id_recurso_multimedia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "revision_editorial" ADD CONSTRAINT "revision_editorial_id_version_noticia_fkey" FOREIGN KEY ("id_version_noticia") REFERENCES "version_noticia"("id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "revision_editorial" ADD CONSTRAINT "revision_editorial_id_usuario_supervisor_fkey" FOREIGN KEY ("id_usuario_supervisor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitud_editorial" ADD CONSTRAINT "solicitud_editorial_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitud_editorial" ADD CONSTRAINT "solicitud_editorial_id_noticia_id_version_noticia_fkey" FOREIGN KEY ("id_noticia", "id_version_noticia") REFERENCES "version_noticia"("id_noticia", "id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitud_editorial" ADD CONSTRAINT "solicitud_editorial_id_usuario_solicitante_fkey" FOREIGN KEY ("id_usuario_solicitante") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitud_editorial" ADD CONSTRAINT "solicitud_editorial_id_usuario_supervisor_fkey" FOREIGN KEY ("id_usuario_supervisor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "programacion_publicacion" ADD CONSTRAINT "programacion_publicacion_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "programacion_publicacion" ADD CONSTRAINT "programacion_publicacion_id_noticia_id_version_noticia_fkey" FOREIGN KEY ("id_noticia", "id_version_noticia") REFERENCES "version_noticia"("id_noticia", "id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "programacion_publicacion" ADD CONSTRAINT "programacion_publicacion_id_version_noticia_id_revision_ed_fkey" FOREIGN KEY ("id_version_noticia", "id_revision_editorial") REFERENCES "revision_editorial"("id_version_noticia", "id_revision_editorial") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "programacion_publicacion" ADD CONSTRAINT "programacion_publicacion_id_usuario_supervisor_fkey" FOREIGN KEY ("id_usuario_supervisor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "evento_historial" ADD CONSTRAINT "evento_historial_id_usuario_actor_fkey" FOREIGN KEY ("id_usuario_actor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "evento_historial" ADD CONSTRAINT "evento_historial_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "evento_historial" ADD CONSTRAINT "evento_historial_id_version_noticia_fkey" FOREIGN KEY ("id_version_noticia") REFERENCES "version_noticia"("id_version_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_id_usuario_destinatario_fkey" FOREIGN KEY ("id_usuario_destinatario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_id_revision_editorial_fkey" FOREIGN KEY ("id_revision_editorial") REFERENCES "revision_editorial"("id_revision_editorial") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_id_solicitud_editorial_fkey" FOREIGN KEY ("id_solicitud_editorial") REFERENCES "solicitud_editorial"("id_solicitud_editorial") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "configuracion_portal" ADD CONSTRAINT "configuracion_portal_id_usuario_actualizador_fkey" FOREIGN KEY ("id_usuario_actualizador") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "enlace_social" ADD CONSTRAINT "enlace_social_id_configuracion_portal_fkey" FOREIGN KEY ("id_configuracion_portal") REFERENCES "configuracion_portal"("id_configuracion_portal") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "enlace_social" ADD CONSTRAINT "enlace_social_id_usuario_actualizador_fkey" FOREIGN KEY ("id_usuario_actualizador") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "noticia_destacada" ADD CONSTRAINT "noticia_destacada_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "noticia_destacada" ADD CONSTRAINT "noticia_destacada_id_usuario_supervisor_fkey" FOREIGN KEY ("id_usuario_supervisor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "redireccion_noticia" ADD CONSTRAINT "redireccion_noticia_id_noticia_fkey" FOREIGN KEY ("id_noticia") REFERENCES "noticia"("id_noticia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "banner_publicitario" ADD CONSTRAINT "banner_publicitario_id_usuario_actualizador_fkey" FOREIGN KEY ("id_usuario_actualizador") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "version_noticia"
    ADD CONSTRAINT "version_noticia_numero_positivo"
        CHECK ("numero" > 0),
    ADD CONSTRAINT "version_noticia_titulo_no_vacio"
        CHECK ("titulo" ~ '[^[:space:]]'),
    ADD CONSTRAINT "version_noticia_categoria_requiere_seccion"
        CHECK ("id_categoria" IS NULL OR "id_seccion" IS NOT NULL);

ALTER TABLE "version_autor"
    ADD CONSTRAINT "version_autor_posicion_valida"
        CHECK ("posicion" BETWEEN 1 AND 3);

-- Validaciones de datos y fechas
ALTER TABLE "sesion_usuario"
    ADD CONSTRAINT "sesion_usuario_fechas_validas"
    CHECK (
        "iniciada_en" <= "ultima_actividad_en"
        AND "ultima_actividad_en" <= "vence_en"
        AND "vence_en" <= "iniciada_en" + INTERVAL '8 hours'
    );

ALTER TABLE "revision_editorial"
    ADD CONSTRAINT "revision_devuelta_requiere_observaciones"
    CHECK (
        "decision" <> 'devuelta'
        OR ("observaciones" IS NOT NULL AND "observaciones" ~ '[^[:space:]]')
    );

ALTER TABLE "solicitud_editorial"
    ADD CONSTRAINT "solicitud_resuelta_requiere_supervisor_y_fecha"
    CHECK (
        "estado" NOT IN ('aprobada', 'rechazada')
        OR ("id_usuario_supervisor" IS NOT NULL AND "cerrada_en" IS NOT NULL)
    );

ALTER TABLE "evento_historial"
    ADD CONSTRAINT "evento_historial_origen_actor_valido"
    CHECK (
        ("origen" = 'usuario' AND "id_usuario_actor" IS NOT NULL)
        OR ("origen" = 'sistema' AND "id_usuario_actor" IS NULL)
    );

ALTER TABLE "configuracion_portal"
    ADD CONSTRAINT "configuracion_portal_id_unico_valido"
    CHECK ("id_configuracion_portal" = 1);

ALTER TABLE "noticia_destacada"
    ADD CONSTRAINT "noticia_destacada_posicion_valida"
    CHECK ("posicion" BETWEEN 1 AND 5);

ALTER TABLE "uso_recurso_version"
    ADD CONSTRAINT "uso_recurso_orden_valido"
    CHECK (
        ("orden" IS NULL OR "orden" > 0)
        AND ("funcion" <> 'galeria' OR "orden" IS NOT NULL)
    );

ALTER TABLE "banner_publicitario"
    ADD CONSTRAINT "banner_publicitario_vigencia_valida"
    CHECK ("inicio_en" < "fin_en"),
    ADD CONSTRAINT "banner_publicitario_tamano_valido"
    CHECK ("tamano_bytes" BETWEEN 1 AND 2000000);

-- Índices para registros vigentes o pendientes
CREATE INDEX "sesion_usuario_no_revocada_idx"
    ON "sesion_usuario" ("id_usuario") WHERE "revocada_en" IS NULL;

CREATE INDEX "noticia_publicada_en_idx"
    ON "noticia" ("publicada_en")
    WHERE "estado_publicacion" = 'publicada' AND "enviada_papelera_en" IS NULL;

CREATE UNIQUE INDEX "version_una_portada_idx"
    ON "uso_recurso_version" ("id_version_noticia") WHERE "funcion" = 'portada';

CREATE UNIQUE INDEX "version_un_video_principal_idx"
    ON "uso_recurso_version" ("id_version_noticia") WHERE "funcion" = 'video_principal';

CREATE UNIQUE INDEX "version_galeria_orden_idx"
    ON "uso_recurso_version" ("id_version_noticia", "orden") WHERE "funcion" = 'galeria';

CREATE UNIQUE INDEX "noticia_una_programacion_pendiente_idx"
    ON "programacion_publicacion" ("id_noticia") WHERE "estado" = 'pendiente';

CREATE INDEX "programacion_pendiente_fecha_idx"
    ON "programacion_publicacion" ("publicacion_autorizada_en") WHERE "estado" = 'pendiente';

CREATE UNIQUE INDEX "noticia_un_destacado_activo_idx"
    ON "noticia_destacada" ("id_noticia") WHERE "activo";

CREATE UNIQUE INDEX "destacado_posicion_activa_idx"
    ON "noticia_destacada" ("posicion") WHERE "activo";

CREATE INDEX "banner_activo_ubicacion_vigencia_idx"
    ON "banner_publicitario" ("ubicacion", "inicio_en", "fin_en") WHERE "activo";

-- Impedir el solapamiento de anuncios activos en una ubicación
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "banner_publicitario"
    ADD CONSTRAINT "banner_activo_sin_solapamiento"
    EXCLUDE USING gist (
        "ubicacion" WITH =,
        tstzrange("inicio_en", "fin_en", '[)') WITH &&
    ) WHERE ("activo");