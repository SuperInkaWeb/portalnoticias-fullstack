ALTER TABLE "configuracion_portal" ADD COLUMN "sugerir_publicidad" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "limpieza_institucional" (
    "identificador_externo" TEXT NOT NULL,
    "intentar_desde" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "limpieza_institucional_pkey" PRIMARY KEY ("identificador_externo")
);
