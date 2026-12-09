export function IconoAccion({
  tipo,
}: {
  tipo: "editar" | "consultar" | "papelera" | "restaurar";
}) {
  const trazos = {
    editar: "m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4",
    consultar:
      "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
    papelera: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
    restaurar: "M3 4v6h6M3 10a9 9 0 1 1 1 9M12 8v5l3 2",
  };
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={trazos[tipo]} />
    </svg>
  );
}
