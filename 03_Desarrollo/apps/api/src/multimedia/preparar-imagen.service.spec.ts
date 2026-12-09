import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import { PrepararImagenService } from './preparar-imagen.service';

const archivo = (buffer: Buffer, mimetype = 'image/png') =>
  ({ buffer, mimetype, originalname: 'prueba.png' }) as Express.Multer.File;
const plana = (width: number, height: number) =>
  sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 20, g: 140, b: 80, alpha: 0.5 },
    },
  })
    .png()
    .toBuffer();
function ruido(width: number, height: number) {
  const bytes = Buffer.alloc(width * height * 3);
  let estado = 12345;
  for (let i = 0; i < bytes.length; i++) {
    estado ^= estado << 13;
    estado ^= estado >>> 17;
    estado ^= estado << 5;
    bytes[i] = estado & 255;
  }
  return sharp(bytes, { raw: { width, height, channels: 3 } });
}

describe('Preparación adaptativa sin Cloudinary', () => {
  const servicio = new PrepararImagenService();

  it('conserva exactamente un original liviano, sin conversión', async () => {
    const original = await plana(1000, 800);
    const r = await servicio.preparar(archivo(original));
    expect(r.decision).toBe('original_liviano');
    expect(r.intentos).toBe(0);
    expect(Buffer.from(r.contenido_base64, 'base64')).toEqual(original);
  });

  it('reduce una imagen grande, conserva proporción y transparencia', async () => {
    const r = await servicio.preparar(archivo(await plana(4000, 3000)));
    expect(r.resultado.ancho_px).toBe(1920);
    expect(r.resultado.alto_px).toBe(1440);
    expect(r.decision).toBe('reducida_y_comprimida');
    const meta = await sharp(
      Buffer.from(r.contenido_base64, 'base64'),
    ).metadata();
    expect(meta.hasAlpha).toBe(true);
    expect(r.resultado.tamano_bytes).toBeLessThan(r.original.tamano_bytes);
  });

  it('no genera una salida inferior a 600 px en imágenes panorámicas', async () => {
    const r = await servicio.preparar(archivo(await plana(4000, 800)));
    expect(r.resultado.alto_px).toBeGreaterThanOrEqual(600);
    expect(r.resultado.ancho_px / r.resultado.alto_px).toBeCloseTo(5);
  });

  it('prefiere el original válido cuando WebP aumentaría el peso', async () => {
    const original = await ruido(2000, 800).jpeg({ quality: 5 }).toBuffer();
    const r = await servicio.preparar(archivo(original, 'image/jpeg'));
    expect(r.decision).toBe('original_mas_liviano');
    expect(Buffer.from(r.contenido_base64, 'base64')).toEqual(original);
  });

  it('limita los intentos y avisa cuando no alcanza el objetivo sin bajar de 70', async () => {
    const r = await servicio.preparar(
      archivo(await ruido(1500, 1500).png().toBuffer()),
    );
    expect(r.intentos).toBe(4);
    expect(r.calidad).toBeGreaterThanOrEqual(70);
    expect(r.aviso).toContain('800 KB');
    expect(r.resultado.tamano_bytes).toBeLessThanOrEqual(2_000_000);
    expect(r.resultado.tamano_bytes).toBe(
      Buffer.from(r.contenido_base64, 'base64').length,
    );
  }, 20000);

  it('normaliza la orientación EXIF antes de devolver dimensiones', async () => {
    const original = await sharp(await plana(1200, 800))
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const r = await servicio.preparar(archivo(original, 'image/jpeg'));
    expect(r.resultado.ancho_px).toBe(800);
    expect(r.resultado.alto_px).toBe(1200);
  });

  it('rechaza archivos dañados, tipo falso, dimensiones pequeñas y originales excesivos', async () => {
    await expect(
      servicio.preparar(archivo(Buffer.from('no es imagen'))),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      servicio.preparar(archivo(await plana(800, 800), 'image/jpeg')),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      servicio.preparar(archivo(await plana(599, 800))),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      servicio.preparar(archivo(Buffer.alloc(10_000_001))),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    await expect(
      servicio.preparar(archivo(await plana(5000, 5000))),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('limita a dos preparaciones simultáneas y libera los turnos al finalizar', async () => {
    const s = new PrepararImagenService();
    const entrada = archivo(await plana(800, 800));
    const primera = s.preparar(entrada);
    const segunda = s.preparar(entrada);
    await expect(s.preparar(entrada)).rejects.toMatchObject({ status: 429 });
    await Promise.all([primera, segunda]);
    await expect(s.preparar(entrada)).resolves.toMatchObject({
      decision: 'original_liviano',
    });
  });
});
