// API reducida de pruebas: usa los módulos reales, sin Auth0 ni rutas privadas.
require('reflect-metadata');
process.on('disconnect', () => process.exit(0));
const { NestFactory } = require('@nestjs/core');
const { Module } = require('@nestjs/common');
const {
  PublicacionesModule,
} = require('../../dist/publicaciones/publicaciones.module');
const { PublicoModule } = require('../../dist/publico/publico.module');
class AplicacionDePruebas {}
Module({ imports: [PublicacionesModule, PublicoModule] })(AplicacionDePruebas);
(async () => {
  const app = await NestFactory.create(AplicacionDePruebas);
  await app.listen(0, '127.0.0.1');
  process.send?.({ tipo: 'lista', puerto: app.getHttpServer().address().port });
})().catch(() => {
  console.error('No se pudo iniciar la API temporal.');
  process.exit(1);
});
