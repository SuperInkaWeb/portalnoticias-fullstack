import { Test, TestingModule } from '@nestjs/testing';
import { CatalogosController } from './catalogos.controller';
import { CatalogosService } from './catalogos.service';
import { AccesoGuard } from '../acceso/acceso.guard';

describe('CatalogosController', () => {
  let controller: CatalogosController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatalogosController],
      providers: [
        {
          provide: CatalogosService,
          useValue: { listarSecciones: jest.fn().mockResolvedValue([]) },
        },
      ],
    })
      .overrideGuard(AccesoGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CatalogosController>(CatalogosController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
