# Control en vivo: auditoría UX y consola

Estado: **dirección A implementada** en `frontend/src/components/console/`, sin desplegar. Fecha: 28 de diciembre de 2026.

La auditoría describe el panel anterior. Lo que cambió respecto al diseño está en [Resultado](#resultado).

Pantallas: [lienzo de diseño](https://claude.ai/artifact/SAUfiXqfuT2LLwjH3aCH8n) (privado de la cuenta que lo creó).

## Veredicto

La tarea es operar una transmisión con una mano, sin emitir nada por error y sabiendo siempre qué está al aire. El panel actual **necesita revisión**: funciona, pero no muestra lo que se va a emitir y se desarma con el teléfono en horizontal.

**Primer arreglo:** la vista horizontal. Hoy, al girar el teléfono, los controles del directo quedan fuera de la primera pantalla.

**Método:** una sola revisión del código y de la interfaz en Chrome, a 390 × 844 y 844 × 390, con una API simulada y datos ficticios. No hubo operadores reales, teléfono físico, OBS ni producción. Lo medido tiene confianza alta; el efecto sobre el operador es una predicción.

## Hallazgos

| Prioridad | Principio | Evidencia | Confianza | Cambio | Consecuencia si no se corrige |
|---|---|---|---|---|---|
| Mayor | Controles frecuentes al alcance | En horizontal se carga la vista de escritorio: página de 4.198 px y 118 controles. "Pausar" está a 790 px, "Emitir gráfico" a 1.468 y "Rotar logos" a 3.384, en una pantalla de 390 | Alta | Diseño horizontal propio, sin desplazamiento | Hay que buscar el control mientras corre la jugada |
| Mayor | Ver antes de emitir | El gráfico preparado no se dibuja. "Ver salida de OBS" solo muestra lo que ya está al aire y tapa los controles | Alta | Dos monitores: Previa y Al aire | Los errores se descubren en pantalla |
| Mayor | Un color, un significado | El amarillo indica selección, acción principal y reloj en marcha. "Activo" es verde y el rojo indica peligro | Alta | Rojo solo al aire, verde en previa, blanco para emitir, ámbar para avisos | No se distingue de un vistazo qué ve la audiencia |
| Mayor | Prevención proporcional al riesgo | En Inicio, un gol se suma con un toque y sin deshacer cerca. El control remoto pide dos | Alta | Hoja de confirmación y "Deshacer" en Vivo | Un roce cambia el marcador en directo |
| Mayor | Frecuencia de uso | Gráficos no está en la barra inferior: son 4 toques desde Inicio. "Emitir" queda por encima de las tarjetas | Alta | Pestaña propia y barra "Emitir" fija abajo | Los gráficos llegan tarde |
| Mayor | Estado siempre visible | Marcador y tiempo no aparecen en Publicidad, Repeticiones ni Audio | Alta | Marcador y reloj fijos en todas las pantallas | Hay que cambiar de pantalla para saber el minuto |
| Mayor | Legibilidad | Textos desde 9 px. Miden menos de 12 px 17 de 26 en Inicio y 20 de 31 en Repeticiones | Alta | Mínimo de 12 px en la consola | Cuesta leer en exteriores y con prisa |
| Menor | Reconocer en vez de recordar | Los anuncios tienen logos de 44 px, sin miniatura ni duración, y todos los botones pesan igual | Alta | Miniatura, duración, tiempo restante e interruptor de pauta | Es más fácil lanzar la pieza equivocada |
| Menor | Entrada adecuada a la tarea | Corregir el reloj exige escribir el total en segundos en un cuadro del navegador | Alta | Campos de minutos y segundos | Obliga a calcular bajo presión |

**Conviene conservar:** la asignación explícita del evento a OBS, el aviso "Overlay confirmado", el bloqueo sin conexión, el estado de las órdenes pendientes, las teclas favoritas y las teclas de repetición.

## Tres direcciones para la pantalla principal

| Dirección | Ventaja | Costo | Cuándo elegirla |
|---|---|---|---|
| **A. Mesa con monitores** (recomendada) | Previa, salida, marcador y 12 teclas en una pantalla | Teclas de 90 px de alto; monitores pequeños | Una sola persona lo opera todo |
| B. Teclado completo | Teclas de 118 px | La previa queda a un toque: se emite sin verla | Hay otro monitor a la vista |
| C. Escaleta | Muestra qué sigue y encaja con pautas cerradas | Menos rápida ante lo imprevisto; guardar la escaleta requiere desarrollo | Presentaciones y eventos con guion |

Recomiendo A porque es la única que mantiene la previa a la vista junto a las teclas rápidas.

## Navegación

```text
Vivo         Monitores, marcador, teclas y Emitir
Partido      Reloj, períodos, goles, tarjetas, estadísticas
Gráficos     Jugadas y rótulos, Pantallas, Archivos, cola
Publicidad   Pieza al aire, marcas, rotación, tanda
OBS          Escenas, guardar jugada, clips, captura, audio del campo
···  (Más)   Evento en OBS, enlaces, bibliotecas, configuración, salir
```

En Gráficos, Pantallas ordena los momentos del partido de Inicio a Final. La pestaña elegida se conserva al cambiar de tarea, un punto rojo indica cuál tiene algo al aire, y lo que cambia en el partido (período o reloj) se avisa junto a Emitir.

En eventos generales no hay "Partido": sus gráficos guardados están en Vivo y en Gráficos. En horizontal, la barra inferior se convierte en un riel a la izquierda. En la computadora, los monitores, las teclas y "Emitir" quedan fijos y las demás pantallas se abren en un panel a la derecha.

| Tarea, desde la pantalla inicial | Hoy | Propuesta |
|---|---|---|
| Sumar un gol | 1, sin confirmar | 2, confirmado y sin goleador; 3 con goleador |
| Emitir un gráfico que está en las teclas | 4 | 2, con previa; 4 si hay que elegir jugador |
| Emitir otro gráfico | 4 | 3, o 4 si cambia de categoría |
| Deshacer la última acción | Solo desde la pantalla Gráficos | 1 |

Son toques contados sobre las pantallas, no tiempos medidos.

## Reglas de seguridad

- **Gráficos:** el primer toque prepara; solo "Emitir" los saca al aire.
- **Gol:** pide confirmación y muestra el marcador resultante.
- **Penal:** en período Penales, las teclas de gol pasan a ser de penal, porque un gol cambiaría el marcador del partido. La hoja dice qué cobro es y cómo va la tanda; "Anotó" o "Falló" lo registra. Si el marcador está oculto, la zona Partido avisa que la tanda no se ve. En el control remoto se confirma con un segundo toque, igual que el gol.
- **Reloj, logos y silenciar:** un toque, porque se revierten con otro.
- **Tanda, anuncios y animaciones:** un toque; salen al aire de inmediato. La misma tecla los detiene y devuelve los logos si estaban rotando.
- **Cambiar partido:** elegir y activar son dos pasos. Antes de activar se dice qué se quita del aire.
- **Limpiar:** mantener pulsado.
- **Rojo:** aparece cuando el servidor acepta el cambio, no al tocar. "Overlay confirmado" sigue indicando que OBS lo recibió.
- **Sin conexión:** teclas bloqueadas, último estado con su antigüedad y ningún reenvío automático.

## Teclas por zona

Las teclas se agrupan con los mismos nombres y orden que la navegación: Partido, Gráficos, Publicidad, OBS y Corregir. Primero se busca la tarea y después la tecla. En el teléfono el nombre va a la izquierda de su fila; en tableta y computadora, encima de su grupo.

- El texto junto al nombre dice qué pasa al tocar: "el gol se confirma", "pasan por Previa", "sale al tocar". Si el grupo está bloqueado, dice por qué.
- La tecla nombra la acción siguiente ("Pausar reloj", "Detener anuncio"). El texto pequeño queda para estados, cantidades y efectos.
- Las teclas elegidas en cada dispositivo se conservan; ahora se ordenan por zona, no por el orden en que se marcaron.
- En la computadora, una acción que ya es tecla no se repite en el panel de la derecha.

| Alternativa descartada | Por qué |
|---|---|
| Guion: solo las teclas del momento | Menos teclas, pero cambian de sitio y lo imprevisto cuesta un toque más |
| Dos bandas: local a la izquierda, visitante a la derecha | Más rápida para goles y tarjetas; aparta publicidad y OBS, que hoy opera la misma persona |

## Cambiar de partido

**Cambiar partido** está junto al marcador, y **Activar partido** si no hay ninguno. Son 3 toques sin salir de Control en vivo; antes eran 5 y dos pantallas de desplazamiento.

- Todos los gráficos se dibujan con el partido activo: "Resultado final" al aire mostraba el partido siguiente 0 - 0. `activateMatch()` retira primero marcador, reloj y gráficos, y luego cambia. No toca publicidad, media ni logo del canal.
- La primera activación, o volver a activar el mismo partido, no cambia la salida.
- El reloj del partido anterior sigue en marcha, porque puede haber partidos simultáneos. La hoja ofrece pausarlo.
- La cola de gráficos se vacía: se preparó para el partido anterior.
- Otro panel abierto detecta el cambio en su siguiente sondeo, hasta unos 3 s. En ese lapso sigue controlando el partido anterior.

## Qué es visual y qué requiere desarrollo

**Solo frontend, con la API actual**

- Navegación, colores, tamaños y vista horizontal.
- Monitores. Al aire usa `OverlayComposition`; Previa usa el mismo componente con una copia local del estado.
- Marcador fijo, confirmación de gol, deshacer y pulsación larga.
- Activar o desactivar marcas, duración, tiempo restante y avance de la tanda.
- Miniaturas de video a partir de Cloudinary. *Falta comprobarlo con archivos reales.*
- Hasta 12 teclas favoritas.

**Desarrollo adicional, fuera de este rediseño**

| Función | Por qué |
|---|---|
| Ver la cámara o el programa real | Los monitores solo muestran gráficos. El puente tendría que enviar capturas de OBS |
| Miniaturas de repeticiones | Los clips están en la computadora de casa |
| Elegir anuncios de una tanda o saltar al siguiente | `sponsorDeck` guarda la secuencia completa |
| Escaleta o cola compartida | La cola vive hoy en el navegador |
| Aviso de varios operadores a la vez | No hay registro de quién opera |
| Instalar como aplicación | Faltan manifiesto y ajustes de caché |

## Resultado

Las cuatro fases están hechas. No cambiaron la API, el puente, las URL de OBS ni los gráficos `tv-*`. Las [zonas](#teclas-por-zona) y el [cambio de partido](#cambiar-de-partido) se añadieron el 29 de diciembre de 2026; los penales y las animaciones de auspiciantes, el 31, sin desplegar.

La computadora usa la misma consola desde 1000 × 501 px:

- Conserva los atajos: Espacio, H, V, M, T, Z y Esc. No actúan con una ventana abierta. Solo existen en fútbol.
- "Acciones recientes" y la lista de atajos están en Partido.
- **Fases del partido** se llama ahora Momento del partido, en Gráficos, Pantallas. Al principio era una pestaña aparte, Escenas, que se confundía con Pantallas. Antes salía al aire con un clic; ahora se prepara y se emite.
- **Limpiar** y **Ocultar todo** se mantienen pulsados con el ratón.

Diferencias con el diseño:

- **Publicidad** separa Videos, Animaciones y Logos, porque una misma marca puede tener varias piezas. Animaciones aparece solo si hay alguna.
- **Correcciones** de marcador, tarjetas y penales quedan detrás de "Corregir datos", para evitar roces. Cambiar un cobro o quitar el último no emite ningún gráfico.
- **Ajustar el reloj** lo pausa en el servidor. La consola lo inicia otra vez si estaba corriendo; son dos órdenes y puede perderse hasta un segundo.
- **La previa omite la publicidad** para que el gráfico se vea, y avisa si la pauta lo va a tapar.
- **Tipografía** del sistema, sin descargar fuentes.
- Los avisos aparecen sobre el encabezado y no desplazan las teclas.

Comprobado en Chrome con una API simulada: 390 × 844, 390 × 664, 360 × 640, 320 × 568, 844 × 390, 667 × 331, 820 × 1180, 1000 × 501, 1024 × 768, 1366 × 650, 1366 × 768, 1440 × 850 y 1920 × 950. En pantallas de menos de unos 660 px de alto, o con un aviso abierto, la última fila de teclas puede requerir un desplazamiento corto. En la computadora ocurre con ventanas de unos 500 px de alto.

El cambio de partido se comprobó además con el backend real, una base temporal, datos ficticios y un puente simulado, observando la salida durante el cambio y con dos paneles abiertos. Los penales y las animaciones, a 390 × 844, 360 × 740, 320 × 568, 844 × 390 y 1440 × 900, con las rutas reales del backend sobre datos en memoria y observando la salida.

**Pendiente:** teléfono real, OBS, puente, producción y miniaturas de videos reales de Cloudinary.

## Criterios de aceptación

- A 390 × 844 y 844 × 390, las teclas de Vivo y "Emitir" se ven sin desplazarse.
- A 320 y 360 px de ancho no hay desborde horizontal.
- Preparar un gráfico no aumenta `revision`; emitirlo, sí.
- Un doble toque en "Sumar gol" o "Anotó" cuenta una sola vez.
- Sin conexión no sale ninguna orden, y al reconectar tampoco se reenvía.
- Texto de 12 px o más y controles de 44 px o más.
- Al cambiar de partido, la salida nunca muestra un gráfico del anterior con los datos del nuevo.
- Prueba en un teléfono real con OBS y un evento de ensayo antes de usarlo en directo.
