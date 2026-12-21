# Módulos y flujo editorial

**Versión 1.0 · 6 de noviembre de 2026**

## Módulos

Los criterios funcionales y permisos se definen en [Alcance y requisitos](01-alcance-y-requisitos.md). Este documento muestra su organización y recorrido; no redefine esos criterios.

| Módulo | Responsabilidad | Requisitos |
| --- | --- | --- |
| Portal público | Inicio, navegación por sección y detalles según formato. | RF-003 a RF-012 |
| Acceso y cuentas | Auth0 permite entrar al panel con usuario y contraseña o Gmail autorizado cuando la identidad tiene el rol de acceso. NestJS exige una cuenta interna activa y aplica su rol. | RF-001, RF-002, RF-031 a RF-036 |
| Editorial | Temas propios, formulario, recursos, envío y correcciones. | RF-013 a RF-021, RF-030, RF-045, RF-046 |
| Supervisión y publicación | Revisión, solicitudes, horarios, ejecución, retiro y republicación. | RF-022 a RF-029, RF-047, RF-048 |
| Biblioteca multimedia | Carga, atribución, metadatos y reutilización de imágenes. | RF-018, RF-045 |
| Administración | Catálogos, identidad del sitio, enlaces, publicidad y exportaciones. | RF-031 a RF-043 |
| Auditoría | Versiones y eventos editoriales y administrativos. | RF-042 |

## Recorrido principal

```mermaid
flowchart TD
    A[Borrador del Editor] -->|Enviar| B[Pendiente de aprobación]
    B -->|Devolver con observaciones| C[Devuelto]
    C -->|Corregir y reenviar| B
    B -->|Aprobar y publicar| D[Publicado]
    B -->|Aprobar horario| E[Programado]
    E -->|Llegar horario autorizado| D
    E -->|Supervisor cancela o autoriza suspender para corregir| A
    D -->|Supervisor retira| F[Despublicado]
    D -->|Sistema ejecuta vencimiento autorizado| G[Expirado]
    F -->|Supervisor aprueba republicación y vigencia| D
```

«En revisión» y «Pendiente» representan una sola etapa: **Pendiente de aprobación**. «Aprobado» es una decisión registrada que conduce a publicación o programación, no una espera indefinida. Los estados de solicitudes —Pendiente, Aprobada, Rechazada y Cancelada— pertenecen a la solicitud y no agregan estados a la noticia.

## Recorridos complementarios

| Recorrido | Secuencia | Requisitos |
| --- | --- | --- |
| Corrección de una publicada | Editor solicita → Supervisor autoriza un borrador separado → Editor envía → Supervisor aprueba o devuelve. La versión anterior sigue visible hasta publicar su reemplazo. | RF-046 |
| Corrección de una programada | Editor solicita → Supervisor autoriza suspensión → Editor corrige contenido/horario → reenvío → nueva aprobación. | RF-027 |
| Cancelación de programación | Editor solicita → Supervisor confirma → vuelve a Borrador conservando historial. | RF-027 |
| Cambio de horario | Editor solicita → Supervisor confirma; mientras espera continúa el horario anterior. | RF-027 |
| Retiro y republicación | Editor solicita → Supervisor resuelve y ejecuta; conservar noticia y eventos. | RF-029, RF-047, RF-048 |
| Recuperación de servicio | Sistema revisa acciones autorizadas vencidas → ejecuta las que siguen vigentes o registra expiración → conserva hora prevista y real. | RF-027, RF-028 |
| Papelera o descarte | El Editor propietario y el Superadmin global pueden enviar a Papelera noticias fuera del portal, sin programación ni revisión pendientes. Desde Papelera pueden eliminar definitivamente, confirmando el título: se purga el contenido y solo queda auditoría mínima sin copias editoriales. | RF-030 |

Una noticia publicada y su propuesta de cambios son objetos de revisión distintos. Guardar una corrección no cambia la versión visible. La autorización, la hora programada y la ejecución efectiva deben poder distinguirse. Los criterios completos, límites y excepciones se mantienen en los requisitos enlazados.

## Pantallas de referencia

Todas las vistas siguientes se encuentran en la página 1 del [PDF del prototipo inicial](../Prototipo_inicial/prototipo-inicial.pdf), una lámina compuesta. Los nombres del boceto pueden diferir de los términos de esta especificación; el catálogo y los permisos vigentes están en el documento de requisitos.

| ID | Área / módulo | Vista y ubicación en la lámina |
| --- | --- | --- |
| P01 | Acceso / autenticación | LOGIN; esquina superior izquierda |
| P02 | Pública / inicio | PRINCIPAL; debajo de LOGIN |
| P03 | Pública / búsqueda | BÚSQUEDA; debajo de PRINCIPAL |
| P04 | Pública / secciones | SECCIÓN (LISTADO); debajo de BÚSQUEDA |
| P05 | Pública / detalle nota | TIPO: NOTA; primera vista de la fila de detalles |
| P06 | Pública / detalle vídeo | TIPO: VÍDEO; segunda vista de la fila |
| P07 | Pública / detalle galería | TIPO: GALERÍA; tercera vista de la fila |
| P08 | Pública / detalle columna | TIPO: COLUMNA; cuarta vista de la fila |
| P09 | Panel / usuarios | SUPER-ADMIN, columna izquierda, fila 1 |
| P10 | Panel / publicidad | SUPER-ADMIN, columna izquierda, fila 2 |
| P11 | Panel / configuración | SUPER-ADMIN, columna izquierda, fila 3 |
| P12 | Panel / roles y permisos | SUPER-ADMIN, columna izquierda, fila 4 |
| P13 | Panel / supervisión | SUPERVISOR, columna central, fila 1 |
| P14 | Panel / vista previa | SUPERVISOR, columna central, fila 2 |
| P15 | Panel / publicados | SUPERVISOR, columna central, fila 3 |
| P16 | Panel / temas del editor | EDITOR, columna derecha, fila 1 |
| P17 | Panel / vista previa | EDITOR, columna derecha, fila 2 |
| P18 | Panel / registro de tema | EDITOR, columna derecha, fila 3 |
| P19 | Panel / actualización de tema | EDITOR, columna derecha, fila 4 |

## Decisiones externas

La biblioteca usa Cloudinary y las condiciones de capacidad se comprobarán en el piloto. La publicidad sigue RF-037 y RF-038. El conteo de visitas y el ranking quedan fuera del lanzamiento.
