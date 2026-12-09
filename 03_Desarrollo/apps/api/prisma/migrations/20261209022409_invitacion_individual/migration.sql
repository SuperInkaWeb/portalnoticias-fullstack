-- CreateTable
CREATE TABLE "invitacion_usuario" (
    "id_invitacion_usuario" UUID NOT NULL,
    "id_usuario" UUID NOT NULL,
    "id_usuario_admin" UUID NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "id_operacion" UUID,
    "procesando_hasta" TIMESTAMPTZ(3),
    "enviada_en" TIMESTAMPTZ(3),
    "vence_en" TIMESTAMPTZ(3),
    "activada_en" TIMESTAMPTZ(3),
    "ultimo_error" TEXT,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitacion_usuario_pkey" PRIMARY KEY ("id_invitacion_usuario")
);

-- CreateIndex
CREATE UNIQUE INDEX "invitacion_usuario_id_usuario_key" ON "invitacion_usuario"("id_usuario");

-- AddForeignKey
ALTER TABLE "invitacion_usuario" ADD CONSTRAINT "invitacion_usuario_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invitacion_usuario" ADD CONSTRAINT "invitacion_usuario_id_usuario_admin_fkey" FOREIGN KEY ("id_usuario_admin") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;
