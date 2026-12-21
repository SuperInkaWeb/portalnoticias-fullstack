CREATE TABLE espacio_publicitario (
    ubicacion TEXT PRIMARY KEY CHECK (ubicacion IN ('superior','lateral','inferior')),
    modalidad TEXT NOT NULL DEFAULT 'propia' CHECK (modalidad IN ('propia','adsense','desactivada')),
    adsense_cliente TEXT,
    adsense_unidad TEXT,
    CONSTRAINT espacio_adsense_configurado CHECK (modalidad <> 'adsense' OR
        (adsense_cliente IS NOT NULL AND adsense_unidad IS NOT NULL AND
         adsense_cliente ~ '^ca-pub-[0-9]{16}$' AND adsense_unidad ~ '^[0-9]{1,20}$'))
);

CREATE TABLE limpieza_banner (
    identificador_externo TEXT PRIMARY KEY,
    intentar_desde TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX limpieza_banner_intentar_desde_idx ON limpieza_banner (intentar_desde);
