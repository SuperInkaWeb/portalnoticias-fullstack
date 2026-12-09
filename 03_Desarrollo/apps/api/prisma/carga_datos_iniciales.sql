BEGIN;

INSERT INTO "rol" ("id_rol", "codigo", "nombre_rol")
VALUES
    (gen_random_uuid(), 'editor', 'Editor'),
    (gen_random_uuid(), 'supervisor', 'Supervisor'),
    (gen_random_uuid(), 'superadmin', 'Superadministrador')
ON CONFLICT ("codigo") DO NOTHING;

INSERT INTO "seccion" ("id_seccion", "nombre_seccion", "orden")
VALUES
    (gen_random_uuid(), 'Cultura pop y entretenimiento', 1),
    (gen_random_uuid(), 'Arte, diseño y moda', 2),
    (gen_random_uuid(), 'Política', 3),
    (gen_random_uuid(), 'Criminalística y ciencias forenses', 4)
ON CONFLICT ("nombre_seccion") DO NOTHING;

INSERT INTO "categoria" ("id_categoria", "id_seccion", "nombre_categoria", "orden")
SELECT gen_random_uuid(), s."id_seccion", c.nombre_categoria, c.orden
FROM (VALUES
    ('Cultura pop y entretenimiento', 'Freestyle', 1),
    ('Cultura pop y entretenimiento', 'Cine y series', 2),
    ('Cultura pop y entretenimiento', 'Tendencias musicales o últimos hits', 3),
    ('Cultura pop y entretenimiento', 'Eventos y conciertos', 4),
    ('Arte, diseño y moda', 'Obras de teatro', 1),
    ('Arte, diseño y moda', 'Arte urbano y graffitis', 2),
    ('Arte, diseño y moda', 'Desfiles de moda', 3),
    ('Arte, diseño y moda', 'Literatura', 4),
    ('Política', 'Cumbres y acuerdos comerciales', 1),
    ('Política', 'Gobiernos', 2),
    ('Política', 'Derechos humanos', 3),
    ('Política', 'Economía', 4),
    ('Criminalística y ciencias forenses', 'Muertes violentas', 1),
    ('Criminalística y ciencias forenses', 'Desapariciones y secuestros', 2),
    ('Criminalística y ciencias forenses', 'Asesinos seriales', 3),
    ('Criminalística y ciencias forenses', 'Inocentes condenados', 4)
) AS c(nombre_seccion, nombre_categoria, orden)
JOIN "seccion" s ON s."nombre_seccion" = c.nombre_seccion
ON CONFLICT ("id_seccion", "nombre_categoria") DO NOTHING;

COMMIT;
