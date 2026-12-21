import { useEffect, useState } from "react";

export function IndicadorActualizacion({
  cargando,
  mensaje,
}: {
  cargando: boolean;
  mensaje: string;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(false);
    if (!cargando) return;
    const temporizador = window.setTimeout(() => setVisible(true), 1000);
    return () => window.clearTimeout(temporizador);
  }, [cargando]);
  return (
    <p className="estado-actualizacion-listado" aria-live="polite">
      {cargando && visible ? mensaje : ""}
    </p>
  );
}
