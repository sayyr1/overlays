# Consumo de MongoDB

Conexiones, consultas y diagnóstico de Transmisor by sAIri. Fecha: 2026-12-30.

## Causa del 93 % de conexiones

Atlas informó 464 de 500 conexiones. No era una fuga por petición: `initializationPromise` ya reutilizaba la conexión dentro de cada instancia. El problema era cuánto retenía cada instancia de Vercel:

1. **Sin límites.** `mongoose.connect(uri)` usaba los valores del driver: hasta 100 conexiones por instancia y ningún cierre por inactividad.
2. **Ráfaga al arrancar.** Mongoose comprobaba las colecciones y los índices de todos los modelos en cada arranque en frío. Una sola petición abría 10 conexiones.
3. **Lecturas que escribían.** Leer el overlay, la salida o el puente ejecutaba `findOneAndUpdate`, y cada sondeo repetía la carga completa del evento.

Con 10 conexiones por instancia, unas 46 instancias bastan para llegar a 464. Es una estimación: no se consultó Atlas ni Vercel, y otra aplicación en el mismo clúster también sumaría.

## Medición

MongoDB 8 local con 3 nodos y 5 procesos en modo Vercel. Carga: overlay, panel con audio y repeticiones, control remoto, puente y una acción cada 5 s. Los clientes son simulados.

| Medida | Antes | Después |
|---|---|---|
| Conexiones por instancia tras una petición | 10 | 4 |
| Conexiones durante la transmisión, 5 instancias | 50 | 28 |
| Pico con 60 peticiones simultáneas por instancia | 144 | 31 |
| Tras 38 s sin uso | 142 | 5 |
| Operaciones por minuto | 1.329 | 877 |
| Documentos escritos por minuto | 260 | 60 |
| Documentos examinados por minuto | 9.465 | 2.735 |
| Recorridos completos de colección por minuto | 83 | 0 |
| Respuesta, percentil 95 | 99 ms | 45 ms |
| Percentil 95 en la ráfaga | 728 ms | 205 ms |

Con una página de OBS anterior a este cambio, las operaciones bajan a 913 por minuto. En 60 cambios seguidos, ninguna instancia devolvió un marcador atrasado, y 6 goles simultáneos contaron como 6.

## Cómo funciona

- **Conexión:** las opciones están en `backend/services/database.js`. Máximo por instancia: 5 de trabajo más las de supervisión del driver.
- **Snapshot:** la revisión y los gráficos se leen siempre de MongoDB. Evento, partido y auspiciantes se reutilizan en la instancia mientras la revisión no cambie, 15 s como máximo. Por eso todo cambio visible debe pasar por `updateOverlayState()`.
- **Overlay:** con Pusher suscrito consulta cada 10 s. Sin Pusher, o si un sondeo descubre un cambio que Pusher no avisó, vuelve a 2 s. Confirma cada cambio al dibujarlo.
- **Panel y control remoto:** no consultan con la pestaña oculta y se actualizan al volver.
- **Latido del overlay:** si no aporta nada nuevo, se guarda cada 5 s como mínimo.
- **Puente:** un informe idéntico se guarda cada 5 s como mínimo; una novedad u orden confirmada, al momento. El puente no cambió y no hay que reiniciarlo.
- **Pusher:** solo se añadió un aviso al cambiar el evento en aire, reemplazar el enlace, desactivar un evento o corregir un jugador del partido activo.

El reloj no se guarda segundo a segundo: se calcula en el cliente.

## Control OBS

Una función nueva de OBS no debe añadir otro sondeo ni otra colección. Añade su estado al informe del puente (`status`) y sus órdenes a `commands`. No incluyas valores que cambien en cada consulta, como niveles de audio o contadores: cada cambio es una escritura.

## Diagnóstico

Con la sesión de administrador, abre `/api/sports/diagnostics/mongo`. No muestra direcciones ni credenciales.

| Campo | Significado |
|---|---|
| `pool.open`, `inUse`, `idle` | Conexiones de trabajo de la instancia que respondió |
| `pool.waiting`, `peakWaiting` | Peticiones que esperan conexión |
| `pool.checkOutFailed` | Esperas agotadas. Si crece, el máximo de 5 se queda corto |
| `cluster` | Total del clúster, o `null` si el usuario de MongoDB no tiene permiso |

En Atlas, las conexiones se identifican como `transmisor-vercel` y `transmisor-local`. Lo que tenga otro nombre viene de otra aplicación o de un despliegue anterior.

## Índices

En Vercel ya no se crean al arrancar. Después de cambiar un índice, o con una base nueva, ejecuta:

```bash
npm --prefix backend run ensure-indexes
```

Escribe en la base configurada: solo crea los que faltan. No borra índices ni toca documentos. Un backend local también los crea al arrancar.

## Desplegar

1. Hazlo sin transmisión en curso.
2. Ejecuta `ensure-indexes`.
3. Despliega y recarga la fuente de navegador de OBS para que use el nuevo sondeo.
4. Compara las conexiones en Atlas. Las antiguas desaparecen cuando Vercel retira las instancias anteriores, no al instante.

## Límites

- Vercel puede congelar una instancia inactiva, y entonces no cierra sus conexiones a los 30 s. El máximo de 5 limita ese caso. Si aún hiciera falta, la opción siguiente es `attachDatabasePool` de `@vercel/functions`, que añade una dependencia.
- Si Pusher falla sin desconectarse, el primer cambio puede tardar hasta 10 s en verse; después el sondeo vuelve a 2 s.
- Si MongoDB no responde, la API falla en 5 s en lugar de 30.
- No se probó en producción, ni con OBS o Pusher reales.
