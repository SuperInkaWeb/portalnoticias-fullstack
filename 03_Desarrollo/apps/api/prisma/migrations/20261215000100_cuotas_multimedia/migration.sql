ALTER TABLE recurso_multimedia ADD COLUMN entrega_proveedor TEXT NOT NULL DEFAULT 'upload';
CREATE TABLE cuota_multimedia (
 id_usuario UUID PRIMARY KEY REFERENCES usuario(id_usuario) ON DELETE CASCADE ON UPDATE RESTRICT,
 limite_bytes BIGINT NOT NULL DEFAULT 100000000 CHECK (limite_bytes >= 0 AND limite_bytes <= 1000000000000),
 asignada_en TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE periodo_multimedia (
 id_periodo UUID PRIMARY KEY,
 id_usuario UUID NOT NULL REFERENCES cuota_multimedia(id_usuario) ON DELETE CASCADE ON UPDATE RESTRICT,
 inicio TIMESTAMPTZ(3) NOT NULL, fin TIMESTAMPTZ(3) NOT NULL,
 consumo_bytes BIGINT NOT NULL DEFAULT 0 CHECK (consumo_bytes >= 0),
 reservado_bytes BIGINT NOT NULL DEFAULT 0 CHECK (reservado_bytes >= 0),
 CONSTRAINT periodo_multimedia_id_usuario_inicio_key UNIQUE (id_usuario, inicio),
 CHECK (fin > inicio)
);
CREATE TABLE operacion_multimedia (
 id_operacion UUID PRIMARY KEY, id_usuario UUID NOT NULL REFERENCES usuario(id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT,
 id_periodo UUID REFERENCES periodo_multimedia(id_periodo) ON DELETE RESTRICT ON UPDATE RESTRICT, id_recurso UUID,
 tipo TEXT NOT NULL, estado TEXT NOT NULL, bytes BIGINT NOT NULL CHECK (bytes >= 0), huella TEXT,
 identificador_externo TEXT NOT NULL, espacio_proveedor TEXT NOT NULL,
 entrega_proveedor TEXT NOT NULL DEFAULT 'authenticated', vence_en TIMESTAMPTZ(3) NOT NULL,
 creada_en TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, actualizada_en TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT operacion_multimedia_tipo_id_recurso_key UNIQUE (tipo, id_recurso)
);
CREATE INDEX operacion_multimedia_estado_vence_en_idx ON operacion_multimedia(estado, vence_en);
CREATE INDEX operacion_multimedia_id_usuario_creada_en_idx ON operacion_multimedia(id_usuario, creada_en);
INSERT INTO cuota_multimedia (id_usuario) SELECT u.id_usuario FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE r.codigo='editor' ON CONFLICT DO NOTHING;

-- La asignación comienza al recibir el perfil Editor, no al abrir la biblioteca.
CREATE FUNCTION inicializar_cuota_editor() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM rol WHERE id_rol = NEW.id_rol AND codigo = 'editor') THEN
  INSERT INTO cuota_multimedia (id_usuario) VALUES (NEW.id_usuario) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER usuario_cuota_editor AFTER INSERT OR UPDATE OF id_rol ON usuario
 FOR EACH ROW EXECUTE FUNCTION inicializar_cuota_editor();
