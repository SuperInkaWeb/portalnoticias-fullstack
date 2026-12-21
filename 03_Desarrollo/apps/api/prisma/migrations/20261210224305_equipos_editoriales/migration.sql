-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "id_supervisor" UUID;

-- CreateIndex
CREATE INDEX "usuario_id_supervisor_idx" ON "usuario"("id_supervisor");

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_id_supervisor_fkey" FOREIGN KEY ("id_supervisor") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE RESTRICT;
