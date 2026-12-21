ALTER TABLE "configuracion_portal"
 ADD COLUMN "logo_url" TEXT,
 ADD COLUMN "favicon_url" TEXT,
 ADD COLUMN "descripcion_institucional" TEXT,
 ADD COLUMN "correo_contacto" TEXT,
 ADD COLUMN "telefono_contacto" TEXT,
 ADD COLUMN "politica_privacidad" TEXT,
 ADD COLUMN "terminos_condiciones" TEXT,
 ADD COLUMN "idioma" TEXT NOT NULL DEFAULT 'es-PE',
 ADD COLUMN "pais" TEXT NOT NULL DEFAULT 'PE';

-- La zona regional del portal es fija. Los instantes históricos se conservan.
UPDATE "configuracion_portal"
SET "zona_horaria" = 'America/Lima'
WHERE "zona_horaria" <> 'America/Lima';
