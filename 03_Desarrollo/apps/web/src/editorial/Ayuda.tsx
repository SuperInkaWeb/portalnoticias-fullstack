import { useId, useRef } from "react";
import type { ReactNode } from "react";
export function Ayuda({
  children,
  nombre = "Ayuda del formulario",
}: {
  children: ReactNode;
  nombre?: string;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  return (
    <>
      <button
        className="icono-ayuda"
        type="button"
        aria-label={nombre}
        aria-haspopup="dialog"
        onClick={() => dialogo.current?.showModal()}
      >
        ?
      </button>
      <dialog
        ref={dialogo}
        className="dialogo-catalogo"
        aria-labelledby={titulo}
        onCancel={(e) => e.stopPropagation()}
      >
        <div className="encabezado-dialogo">
          <h2 id={titulo}>{nombre}</h2>
          <button
            className="cerrar-dialogo"
            type="button"
            aria-label="Cerrar ayuda"
            onClick={() => dialogo.current?.close()}
          >
            ×
          </button>
        </div>
        <div className="ayuda-editorial">{children}</div>
        <button
          type="button"
          className="boton-secundario"
          onClick={() => dialogo.current?.close()}
        >
          Entendido
        </button>
      </dialog>
    </>
  );
}
