import { useEffect, useRef } from "react";
export function AvisoDescartar({
  continuar,
  descartar,
}: {
  continuar: () => void;
  descartar: () => void;
}) {
  const boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    boton.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="mensaje mensaje-denegada" role="alert">
      <p>Hay cambios sin enviar. ¿Deseas descartarlos y cerrar?</p>
      <div className="pie-dialogo">
        <button
          ref={boton}
          type="button"
          className="boton-secundario"
          onClick={continuar}
        >
          Seguir editando
        </button>
        <button type="button" className="boton-secundario" onClick={descartar}>
          Descartar y cerrar
        </button>
      </div>
    </div>
  );
}
