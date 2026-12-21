-- Conserva el usuario y sus identidades históricas mientras se reemplaza el acceso.
ALTER TABLE "invitacion_usuario"
  ADD COLUMN "correo_anterior_pendiente" TEXT,
  ADD COLUMN "requiere_correo_exacto" BOOLEAN NOT NULL DEFAULT false;
