import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Ref } from "react";
import type { Jodit } from "jodit";
import { htmlSeguro } from "./seguridad-html";
import "jodit/es2021/jodit.min.css";
export type ControlEditor = { leer: () => string };

export function EditorTexto({
  valor,
  cambiar,
  bloqueado,
  control,
}: {
  valor: string;
  cambiar: (html: string) => void;
  bloqueado: boolean;
  control?: Ref<ControlEditor>;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<Jodit | null>(null);
  const sincronizando = useRef(false);
  useImperativeHandle(
    control,
    () => ({ leer: () => editor.current?.value ?? area.current?.value ?? "" }),
    [],
  );
  const alCambiar = useRef(cambiar);
  alCambiar.current = cambiar;
  const inicial = useRef(valor);
  const soloLectura = useRef(bloqueado);
  soloLectura.current = bloqueado;
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelado = false;
    void Promise.all([import("jodit"), import("jodit/esm/langs/es.js")])
      .then(([{ Jodit }, idioma]) => {
        if (cancelado || !area.current) return;
        const instancia = Jodit.make(area.current, {
          i18n: { es: idioma.default },
          language: "es",
          height: 360,
          toolbarAdaptive: false,
          toolbarSticky: false,
          buttons: [
            "bold",
            "italic",
            "underline",
            "strikethrough",
            "|",
            "paragraph",
            "ul",
            "ol",
            "|",
            "link",
            "hr",
            "|",
            "undo",
            "redo",
          ],
          controls: {
            paragraph: {
              list: {
                p: "Párrafo",
                h2: "Subtítulo 2",
                h3: "Subtítulo 3",
                h4: "Subtítulo 4",
                blockquote: "Cita",
              },
            },
          },
          showCharsCounter: true,
          showWordsCounter: true,
          showXPathInStatusbar: false,
          askBeforePasteHTML: false,
          askBeforePasteFromWord: false,
          readonly: soloLectura.current,
        });
        instancia.value = htmlSeguro(inicial.current);
        instancia.events.on("beforePasteInsert", (html: unknown) =>
          typeof html === "string" ? htmlSeguro(html) : html,
        );
        instancia.editor.setAttribute("role", "textbox");
        instancia.editor.setAttribute("aria-label", "Cuerpo de la noticia");
        instancia.editor.setAttribute("aria-multiline", "true");
        instancia.events.on("change", (html: string) => {
          if (!sincronizando.current && !soloLectura.current)
            alCambiar.current(html);
        });
        editor.current = instancia;
      })
      .catch(() => {
        if (!cancelado) setError(true);
      });
    return () => {
      cancelado = true;
      editor.current?.destruct();
      editor.current = null;
    };
  }, []);
  useEffect(() => {
    if (editor.current && editor.current.value !== valor) {
      sincronizando.current = true;
      try {
        editor.current.value = htmlSeguro(valor);
      } finally {
        sincronizando.current = false;
      }
    }
  }, [valor]);
  useEffect(() => {
    editor.current?.setReadOnly(bloqueado);
  }, [bloqueado]);
  return (
    <div className="editor-cuerpo">
      <label htmlFor="cuerpo-noticia">Cuerpo de la noticia</label>
      {error && (
        <p role="alert">
          No se pudo cargar el editor visual. Puedes escribir el contenido en el
          campo de texto.
        </p>
      )}
      <textarea
        id="cuerpo-noticia"
        ref={area}
        defaultValue={valor}
        disabled={bloqueado}
        onChange={(e) => cambiar(e.target.value)}
      />
      <p>
        Utiliza párrafos, subtítulos, listas, citas y enlaces. El borrador puede
        guardarse incompleto.
      </p>
    </div>
  );
}
