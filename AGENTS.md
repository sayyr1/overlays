# Transmisor by sAIri · Guía para agentes

Fuente común para cualquier agente que trabaje en este repositorio. El detalle vive en los documentos enlazados; no lo copies aquí.

## Objetivo del producto

Aplicación interna de CODEBRIQ Media para operar gráficos y publicidad de transmisiones y emitirlos en OBS. Cubre fútbol (`sports`), presentaciones (`presentation`), exteriores (`irl`) y uso general (`general`). Se opera desde el panel o el celular, en cualquier red; OBS puede estar en otra computadora.

Se usa **en directo**: un error se ve en pantalla. La fiabilidad de la salida pesa más que cualquier mejora.

## Stack

| Parte | Tecnología |
|---|---|
| Frontend | React 19, Create React App (`react-scripts` 5), CSS propio, `pusher-js`. JavaScript, sin TypeScript |
| Backend | Node con ES Modules, Express 5, Mongoose 9, JWT en cookie, Multer |
| Servicios | MongoDB, Pusher Channels, Cloudinary, Vercel |
| OBS | Fuente de navegador y `obs-websocket-js` 5 |
| Tests | `node --test` en backend; Jest y Testing Library en frontend |

## Arquitectura

```text
Panel / control remoto ──HTTP──> API Express (Vercel) ──> MongoDB (fuente de verdad)
                                      │    ▲
                              Pusher  │    │ HTTPS cada ~1,5 s
                                      ▼    │
                 Overlay en OBS (navegador)  Puente en la PC de casa ──WebSocket──> OBS
```

- Una sola SPA. `App.js` elige la vista por URL, sin router: `/overlay/programa` y `/overlay/torneo/:slug` (overlay), `/control-remoto/:slug` (teléfono) y el resto (panel).
- `api/index.mjs` reexporta `backend/server.js`. En Vercel solo `/api/*` llega al backend.
- **Audio, escenas y repeticiones** pasan por el puente en Vercel o con `OBS_CONTROL_MODE=bridge`. Un backend local sin esa variable controla el audio de OBS directamente, pero las escenas y las repeticiones siempre requieren el puente.

## Estructura

```text
api/                      Entrada serverless
backend/
  server.js               Express, CORS, conexión a MongoDB
  routes/                 sports.js (principal) monta teams, media y obs*.js
  services/               Lógica de negocio
  models/                 Esquemas de Mongoose
  scripts/                Puente de OBS, administrador, demo, migraciones
  tests/
frontend/src/
  App.js                  Panel, control remoto y contenedor del overlay
  components/console/     Control en vivo, en computadora y teléfono
  components/workspace/   Menú, navegación y estilos de todo lo que no es Control en vivo
  components/overlay/     Componentes en uso y CSS de la salida
  utils/                  Publicidad, reloj y previa de gráficos
scripts/                  Build de Vercel y galería de gráficos
docs/                     Guías y auditoría
```

**Código heredado:** el repositorio conserva una tienda y un CRM ("runacommerce") sin conectar: `pages/`, `context/`, `components/{admin,crm,usuario,superadmin,forms}`, y rutas como `products`, `orders`, `crm` o `users`. No lo uses como referencia ni lo importes. Lista y método en la [auditoría](docs/auditoria.md).

## Funcionalidades

- **Eventos:** cuatro modos, creación con el primer partido (`EventCreator`), logo, colores y borrado con confirmación.
- **Fútbol:** marcador, reloj, períodos, tanda de penales, tarjetas, estadísticas, alineaciones y árbitros (`MatchSheet`), escenas rápidas, cola de gráficos, historial y deshacer.
- **Eventos generales:** hasta 30 gráficos guardados, incluida la cuenta regresiva.
- **Bibliotecas:** equipos, auspiciantes, media y presets, compartidos entre eventos.
- **Media:** 16 capas de imagen o video por evento.
- **Publicidad:** rotación de logos con los datos de cada marca, tanda de videos y emisión manual, que incluye animaciones WebM.
- **OBS:** enlace permanente, audio de la fuente BELABOX, reducción de ambiente en anuncios, cambio de escenas y repeticiones.
- **Control en vivo:** `ProductionConsole` muestra previa y salida, teclas configurables agrupadas por zona, el botón para cambiar de partido (`MatchPicker`) y un panel por tarea. `useWideConsole` elige la distribución: todo a la vez en computadora o una tarea por pantalla en el teléfono.
- **Control remoto:** enlace con token, limitado a `remoteActions` en fútbol y a los gráficos guardados en eventos generales.

## Motor de overlays

`OverlayState` guarda lo que está en aire, un documento por evento:

| Campo | Contenido |
|---|---|
| `scoreboardVisible`, `clockVisible`, `channelBugVisible`, `sponsorBugVisible` | Capas permanentes |
| `screenMusic` | Permiso para la música de presentación, medio tiempo y final |
| `mainGraphic`, `temporaryGraphic`, `lowerThird` | Un gráfico por capa, con `activatedAt` y `expiresAt` |
| `mediaLayers` | Slots `0` a `15` |
| `sponsorDeck` | Secuencias de publicidad `logos` y `ads` |
| `revision` | Aumenta en cada cambio |

1. Toda escritura de la salida pasa por `updateOverlayState()`: guarda, suma `revision` y publica. No escribas `OverlayState` por otra vía; solo quedan fuera crear o borrar el evento y el latido.
2. `getOverlaySnapshot()` arma el estado completo que reciben los clientes. Reutiliza evento, partido y auspiciantes mientras no cambie `revision`: un cambio visible que no pase por `updateOverlayState()` tardaría hasta 15 s en verse.
3. `OverlayComposition` lo dibuja en 1920 × 1080 transparente. La vista previa usa el mismo componente.
4. **El tiempo no se transmite.** Reloj, caducidad, videos y publicidad se calculan en el cliente a partir de marcas del servidor, así que recargar OBS recupera el punto correcto.

**Partido:** panel y control remoto usan `runMatchControl()`. Los cambios pasan por `mutateMatch()`, que solo guarda si el dato no cambió entretanto. Cada evento registra `changes`, y deshacer revierte solo eso.

**Penales:** `score.kicksHome` y `kicksAway` guardan un carácter por cobro (`1` anotado, `0` fallado) y `penaltiesHome` y `penaltiesAway` son su total. Se cambian juntos, solo con `penalty_home`, `penalty_away` y `penalty_correct`. Un partido antiguo tiene solo el total, que cuenta como cobros anotados. `utils/shootout.js` repite esa regla en el cliente.

**Partido activo:** los gráficos se dibujan siempre con el partido activo. Cámbialo solo con `activateMatch()`, que antes retira de la salida lo del anterior. `deleteMatch()` borra un partido con su historial y rechaza el que se está viendo en OBS.

**Orden visual:** los gráficos HTML usan `z-index` 10; la media, el que se configure (20 por defecto); la publicidad, 60.

## Motor de publicidad

- `Sponsor` es la marca compartida; `assignments` define su participación por evento: confirmada, activa, orden y duración. Solo se emiten las confirmadas y activas (`tournamentSponsors(id, true)`).
- `sponsorDeckChanges()` admite `logos`, `ads`, `manual_logo`, `manual_motion`, `manual_video` y `stop`.
- La secuencia se guarda entera con `startedAt` y una copia de los datos de cada marca: editar la marca no cambia lo que está en aire. `sponsorPlayback()` calcula la pieza actual; no hay temporizador en el servidor.
- La rotación de logos es continua. Una tanda o pieza manual la pausa y luego se reanuda.
- `SponsorStrip` dibuja el logo con sus datos. Una animación va siempre sin sonido y, si es 16:9, ocupa todo el lienzo.
- Un logo dura de 3 a 120 s; un video o una animación, su duración real en Cloudinary. Sin duración válida no se emite.
- `deleteSponsor()` borra una marca y la quita de las secuencias guardadas; rechaza la que se está viendo en OBS.
- Durante la publicidad se ocultan los rótulos y avisos; las pantallas completas siguen visibles.
- Un video con sonido activa la reducción de ambiente mediante `audibleCommercial()`, si está habilitada.

## Tiempo real

1. La API publica en `private-overlay-<tournamentId>` el evento `overlay-state`, o `overlay-invalidated` si pesa más de 9.000 bytes; en ese caso el cliente consulta la API.
2. Pusher es opcional. Solo el overlay se suscribe; panel y teléfono sondean.
3. Los clientes descartan revisiones antiguas.

| Cliente | Sondeo |
|---|---|
| Overlay | 10 s con Pusher suscrito, 2 s sin él; latido cada 6 s (permanente) o 12 s (por evento) |
| Panel y control remoto | 3 s; se detiene con la pestaña oculta |
| Estado de OBS en el panel | 3 s; repeticiones, 2 s |
| Puente | 1,5 s más la respuesta |

- **Salida permanente:** `ObsOutput` indica qué evento está en aire. Abrir otro evento en el panel no la cambia. "Overlay confirmado" exige que OBS reconozca la revisión vigente.
- **Puente:** las órdenes caducan a los 20 s (8 s las de escena) y se confirman por `id`. Solo hay un puente activo. Guarda su estado en disco y restaura el volumen sin conexión.

## Comandos

Desde la raíz:

```bash
npm install
npm --prefix backend install --legacy-peer-deps
npm --prefix frontend install --legacy-peer-deps

npm --prefix backend start                 # API en :5000
npm --prefix frontend start                # Panel en :3000
npm --prefix backend run create-admin
npm --prefix backend run seed-demo         # Escribe datos ficticios en la base configurada
npm --prefix backend run ensure-indexes    # Crea los índices que falten en la base configurada
npm --prefix backend run obs-bridge -- --config "<ruta>/obs-bridge.json"

npm --prefix backend test
npm --prefix frontend test -- --watchAll=false
npm run build                              # Build de Vercel: reemplaza public/
node scripts/preview-overlays.cjs          # Regenera docs/overlay-preview.html
python scripts/generate-music.py           # Regenera la música de las pantallas (numpy y ffmpeg)
```

El backend local lee `backend/.env` y React lee `frontend/.env`. Las variables están en [.env.example](.env.example).

## Componentes críticos

Un fallo aquí afecta la transmisión. Lee sus tests antes de cambiarlos y ejecútalos después.

| Archivo | Responsabilidad |
|---|---|
| `backend/services/overlayStateService.js` | Estado, revisiones y tokens |
| `backend/services/database.js` | Conexión a MongoDB, límites del pool y métricas |
| `backend/services/matchControlService.js`, `matchMutation.js`, `sportsClock.js` | Marcador, penales, reloj y deshacer |
| `backend/services/activeMatch.js` | Cambio de partido sin mezclar datos al aire |
| `backend/services/sponsorDeck.js`, `frontend/src/utils/sponsorPlayback.js` | Publicidad |
| `backend/services/obsAmbient.js`, `obsBridgeRuntime.js`, `obsReplay.js`, `obsScenes.js`, `scripts/obsBridge.js` | Audio, escenas y repeticiones |
| `backend/middleware/sportsAuth.js`, `services/originPolicy.js` | Sesión y orígenes |
| `frontend/src/components/console/`, `frontend/src/utils/previewSnapshot.js` | Control en vivo. La previa imita en el cliente a `matchControlService.js` y `broadcastConfig.js`: cámbialos juntos |
| `frontend/src/components/overlay/OverlayComposition.js`, `MediaComposition.js` | Lo que ve la audiencia |

## Reglas de desarrollo

1. Conserva los formatos de URL y los enlaces existentes: están pegados en OBS.
2. Los datos antiguos deben seguir funcionando. Ejemplos: `tournament` junto a `tournaments` o `assignments`, y eventos sin `mode`, que son `sports`.
3. Valida toda entrada en el servidor. Las rutas administrativas usan `requireSportsAdmin`; las de token no dan más permisos.
4. Envía incrementos (`delta`), no totales calculados en el cliente.
5. Muestra como emitido solo lo que el servidor aceptó.
6. Prepara y emite por separado: editar una plantilla no cambia lo que está en aire.
7. Acompaña cada corrección con un test. Los tests no usan MongoDB, OBS ni Cloudinary reales.
8. No ejecutes scripts, migraciones ni pruebas manuales contra la base configurada sin autorización.
9. No detengas el puente ni toques `backend/.obs-*` sin permiso: puede haber una transmisión.

## Restricciones técnicas

- Vercel no conserva memoria ni disco entre invocaciones: sin estado en el proceso ni tareas en segundo plano. La memoria solo sirve para ahorrar lecturas que MongoDB pueda validar.
- MongoDB Atlas gratuito admite 500 conexiones y cada instancia de Vercel abre las suyas. No añadas sondeos, lecturas con `upsert` ni telemetría de alta frecuencia: ver [docs/mongodb.md](docs/mongodb.md).
- La API en Vercel no alcanza OBS; solo el puente llega.
- Lienzo fijo de 1920 × 1080 y fondo transparente. La transparencia en video requiere WebM con canal alfa.
- Límites: Vercel rechaza peticiones de unos 4,4 MB o más, antes del límite de 5 MB de `/upload`; por eso `prepareLogo` reduce los logos en el navegador. Biblioteca: imagen 10 MB y video 100 MB, directo a Cloudinary.
- `multer-storage-cloudinary` obliga a instalar con `--legacy-peer-deps`.
- Las dependencias del backend se declaran en la raíz (Vercel) y en `backend/`. Cambia ambas.
- Solo las variables `REACT_APP_*` llegan al navegador. Nunca pongas secretos en ellas.
- La hora del equipo de OBS debe estar sincronizada.

Riesgos conocidos y mejoras pendientes: [auditoría](docs/auditoria.md).

## Convenciones de código

- Interfaz, mensajes de error y documentación en español; identificadores en inglés. Algunos tipos guardados están en español (`gol`, `descanso`): no los renombres.
- ES Modules con extensión `.js` en los imports del backend.
- Lógica en `services/`; rutas delgadas.
- Errores esperados: `Object.assign(new Error(mensaje), { status })`.
- Consultas atómicas de MongoDB y `returnDocument: 'after'` en código nuevo; `new: true` está obsoleto.
- Componentes de función con hooks. Reciben `api` por props y tienen su test al lado.
- CSS plano. Los colores del panel están en `components/console/tokens.css`. `App.css` mezcla estilos de la salida con reglas antiguas del panel: no la edites para cambiar el panel. El prefijo `tv-` es para la salida; `.tv-sports` limita los estilos de fútbol. Tailwind está instalado, pero la aplicación no lo usa.
- Comentarios breves, solo para explicar el porqué.

## Documentación

| Tema | Archivo |
|---|---|
| Uso, instalación y despliegue | [README.md](README.md) |
| Puente, audio, repeticiones y enlace permanente | [docs/obs-bridge.md](docs/obs-bridge.md) |
| Conexiones, consultas e índices de MongoDB | [docs/mongodb.md](docs/mongodb.md) |
| Media y capas | [docs/media-phase-1.md](docs/media-phase-1.md) |
| Equipos | [docs/team-library.md](docs/team-library.md) |
| Diseño deportivo | [docs/football-design.md](docs/football-design.md) |
| Criterios de UX | [docs/ui-ux-strategy.md](docs/ui-ux-strategy.md) |
| Control en vivo: auditoría, reglas y límites | [docs/ux-consola-movil.md](docs/ux-consola-movil.md) |
| Auditoría | [docs/auditoria.md](docs/auditoria.md) |

Si un documento contradice al código, manda el código. El README tiene errores conocidos, listados en la auditoría.
