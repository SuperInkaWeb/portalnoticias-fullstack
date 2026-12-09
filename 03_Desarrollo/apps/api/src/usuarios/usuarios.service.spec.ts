import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { UsuariosService } from './usuarios.service';

describe('UsuariosService', () => {
  it('protege al último Superadmin sin cambiar la cuenta ni sus sesiones', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      usuario: {
        findFirst: jest.fn().mockResolvedValue({ id_usuario: 'admin' }),
        findUnique: jest
          .fn()
          .mockResolvedValue({ activo: true, rol: { codigo: 'superadmin' } }),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn(),
      },
      sesionUsuario: { updateMany: jest.fn() },
      eventoHistorial: { create: jest.fn() },
    };
    const prisma = {
      $transaction: (operacion: (cliente: typeof tx) => Promise<unknown>) =>
        operacion(tx),
    };
    const servicio = new UsuariosService(prisma as unknown as PrismaService);
    await expect(servicio.desactivar('admin', 'admin')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.usuario.update).not.toHaveBeenCalled();
    expect(tx.sesionUsuario.updateMany).not.toHaveBeenCalled();
    expect(tx.eventoHistorial.create).not.toHaveBeenCalled();
  });
});
