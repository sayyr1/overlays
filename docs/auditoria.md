# Auditoría técnica · Imbabura en Vivo

Fecha: 2026-12-28 · Commit revisado: `d1f34cc`

> **Actualización, 2026-12-28:** los puntos 1 a 9 están corregidos en el código, pendientes de desplegar. El 10 se corrigió el 2026-12-30. Las cifras y descripciones de abajo son las del commit revisado.

## Resumen

La base es sólida: MongoDB es la única fuente de verdad, los enlaces usan tokens largos, y el puente de OBS se recupera solo de los cortes. Los 135 tests pasan y el frontend compila.

Hay tres cosas que atender primero:

1. **El reloj y el marcador pueden mostrar datos falsos en vivo.** El atajo `Espacio` puede reiniciar el tiempo, `Z` puede restaurar un reloj viejo y dos goles simultáneos pueden contar como uno.
2. **Cualquier sitio alojado en `*.vercel.app` puede hacer peticiones con la sesión del administrador.**
3. **Cerca del 79 % del código es de otro proyecto** (la tienda "runacommerce") y no se ejecuta.

## Qué hace el proyecto

Es un panel web para operar gráficos de transmisiones (fútbol, entrevistas, IRL) y emitirlos en OBS.

| Pieza | Función |
|---|---|
| Panel (React) | Prepara eventos y controla la salida en vivo |
| Overlay (React) | Página transparente de 1920 × 1080 que OBS abre como fuente de navegador |
| Control remoto | Enlace con token para operar desde el teléfono |
| API (Express en Vercel) | Guarda el estado en MongoDB y avisa por Pusher |
| Puente de OBS (Node, PC de casa) | Consulta la API y controla audio y repeticiones en OBS |

## Estado de las comprobaciones

| Comprobación | Resultado |
|---|---|
| Tests del backend | 50 de 50 pasan |
| Tests del frontend | 85 de 85 pasan, con avisos de `act(...)` |
| Build del frontend | Compila; 119 kB de JS y 27 kB de CSS (gzip) |
| `npm audit`, API | 8 vulnerabilidades: 3 críticas, 3 altas, 2 moderadas |
| `npm audit`, frontend | 66 vulnerabilidades: 4 críticas, 35 altas, 17 moderadas, 10 bajas |
| Integración continua | No existe |

## Prioridad alta

### 1. `Espacio` puede reiniciar el cronómetro ✅ Corregido

[App.js](../frontend/src/App.js#L1029) decide entre iniciar y pausar con `activeMatch.clock`, que sale de la lista de partidos. Esa lista no se actualiza después de cada acción, así que la segunda pulsación vuelve a enviar `clock_start`.

El servidor lo acepta con el reloj en marcha y descarta el tiempo transcurrido. Con 10 minutos corridos, el reloj volvió a 0. El botón en pantalla no falla porque usa `snapshot`.

**Arreglo:** usar `snapshot.match.clock` en el atajo, e ignorar en [sportsClock.js](../backend/services/sportsClock.js) un inicio con el reloj ya en marcha.

### 2. Deshacer (`Z`) restaura datos equivocados ✅ Corregido

[La ruta `/undo`](../backend/routes/sports.js) repone marcador, reloj y estado tal como estaban antes de la acción:

- **Reloj:** si hubo un gol, luego se pausó, y se deshace el gol, el reloj vuelve a correr desde la marca antigua.
- **Tarjetas y estadísticas:** la acción se marca como deshecha, pero sus valores no se restauran.

**Arreglo aplicado:** cada acción guarda qué cambió y deshacer revierte solo eso. Las acciones registradas antes de esta versión no se pueden deshacer.

### 3. Dos goles simultáneos pueden contar como uno ✅ Corregido

El control lee el partido, suma en memoria y guarda el valor final. Si el panel y el teléfono actúan a la vez, ambos guardan el mismo número.

Además, en modo deportes el panel no consulta los cambios hechos desde el teléfono. Una corrección manual puede entonces sobrescribir el marcador con uno viejo.

**Arreglo aplicado:** cada cambio se guarda solo si el dato no cambió entretanto; si cambió, se recalcula. Los botones envían "+1" o "−1" en vez del total, y el panel deportivo se refresca cada 3 s. No se añadió el identificador por acción, porque la app no reenvía acciones por su cuenta.

### 4. La sesión acepta peticiones de cualquier `*.vercel.app` ✅ Corregido

En Vercel, [server.js](../backend/server.js#L32) autoriza todo origen que termine en `.vercel.app`, con credenciales. La cookie de producción usa `SameSite=None`. La comprobación previa de CORS aceptó `https://sitio-ajeno.vercel.app`.

Si el administrador abre una página maliciosa alojada allí, esta podría leer datos y operar la salida. Depende de que el navegador envíe cookies de terceros.

**Arreglo aplicado:** solo se aceptan el dominio propio de la app y los configurados en `CORS_ORIGINS`. No limita por IP: el panel sigue funcionando desde cualquier red. La cookie mantiene `SameSite=None`.

### 5. Dependencias vulnerables en la API ✅ Corregido

`mongoose`, `mongodb` y `proxy-addr` tienen avisos críticos; `multer`, `ws` y `body-parser`, altos. Todos tienen corrección con `npm audit fix`. No se analizó cuáles son explotables aquí.

**Arreglo:** actualizar en la raíz y en `backend/`, y repetir los tests.

## Prioridad media

### 6. La cola borra gráficos que no se emitieron ✅ Corregido

`control()` captura sus errores y no los devuelve. Por eso `takeCue()` quita el gráfico de la cola y muestra "enviado al aire" aunque el servidor haya fallado.

**Arreglo:** que `control()` indique si tuvo éxito, y quitar el gráfico solo en ese caso.

### 7. `H` y `V` abren el mismo selector ✅ Corregido

Ambos atajos preseleccionan el primer equipo de la lista; solo cambia el título. Confirmar rápido con `V` puede dar el gol al equipo equivocado.

**Arreglo aplicado:** cada tecla preselecciona su equipo, y el selector solo muestra los dos equipos del partido.

### 8. Las tarjetas emitidas no suman ✅ Corregido

Emitir una tarjeta desde la biblioteca muestra el gráfico, pero no aumenta el contador ni queda en el historial como tarjeta: se guarda como `graphic`. Las rojas se cuentan aparte, a mano, y las amarillas no tienen control en el panel.

**Arreglo aplicado:** emitir una tarjeta la suma al equipo y la registra. El panel tiene contadores de amarillas y rojas, y quitar una tarjeta ya no emite el gráfico.

### 9. La lógica del partido está duplicada ✅ Corregido

El panel usa el código dentro de [sports.js](../backend/routes/sports.js); el control remoto usa [matchControlService.js](../backend/services/matchControlService.js). Son casi iguales, y cada arreglo debe hacerse dos veces. Ningún test cubre estas rutas ni `/undo`.

**Arreglo aplicado:** ambos usan el servicio, con tests en `matchControl.test.js`.

### 10. Demasiadas consultas en segundo plano ✅ Corregido

| Origen | Intervalo | Peticiones por hora |
|---|---|---|
| Overlay, estado | 2 s | 1.800 |
| Overlay, latido (enlace permanente) | 4 s | 900 |
| Puente de OBS | 1,5 s más la respuesta | hasta 2.400 |
| Cada control remoto | 3 s | 1.200 |

El overlay consulta cada 2 s aunque Pusher esté conectado. Cada lectura de estado ejecuta además un `findOneAndUpdate`.

**Arreglo aplicado:** con Pusher suscrito, el overlay consulta cada 10 s y vuelve a 2 s si falla. Las lecturas ya no escriben. Mediciones en [mongodb.md](mongodb.md).

### 11. El login se puede bloquear desde fuera

Cinco intentos fallidos bloquean un correo durante 15 minutos, sin importar quién los haga. Quien conozca el correo puede dejar fuera al administrador en pleno evento. El contador vive en memoria, así que en Vercel tampoco frena bien un ataque distribuido.

**Arreglo:** limitar por IP y correo en un almacén compartido, o con Vercel Firewall.

### 12. El puente puede no arrancar tras un corte de luz

[obsBridge.js](../backend/scripts/obsBridge.js#L28) guarda su número de proceso en un archivo de bloqueo. Tras un apagado brusco, Windows puede asignar ese número a otro programa, y el puente creerá que ya está abierto. Si el archivo queda vacío, falla al leerlo. En ambos casos el supervisor reintenta sin éxito hasta que alguien borra el archivo.

**Arreglo:** guardar también la hora de inicio y tratar un archivo ilegible como abandonado.

### 13. El indicador de conexión no sirve en producción

El panel consulta `/health`, pero [vercel.json](../vercel.json) solo envía `/api/*` al backend. Con panel y API en el mismo dominio, `/health` devuelve la página web con código 200 y siempre parece conectado.

**Arreglo:** mover la ruta a `/api/health` y validar el contenido de la respuesta.

## Mantenimiento

### 14. Código heredado de la tienda

| Parte | En uso, tests incluidos | Sin uso |
|---|---|---|
| Backend | 2.945 líneas | 10.274 líneas |
| Frontend | 8.181 líneas | 30.664 líneas |

El cálculo sigue los `import` desde los puntos de entrada. Las rutas de tienda, pedidos y CRM no están conectadas al servidor, así que no quedan expuestas.

También sobran:

- 8,8 MB en `frontend/src`, casi todo imágenes.
- `backend/uploads/`: 11 archivos (2,4 MB), 5 de ellos duplicados. Revisar su contenido antes de borrarlos.
- `axios`, `swiper`, `recharts`, `framer-motion`, `react-router-dom` y otras librerías que solo usa ese código.
- El nombre `runacommerce` en `package.json`.

**Arreglo:** eliminarlo en un commit separado, después de crear una etiqueta de Git.

### 15. Archivos difíciles de mantener

- `App.js` tiene 1.749 líneas con login, panel, overlay y control remoto juntos. OBS descarga también todo el panel.
- `App.css` tiene 3.333 líneas.
- `sports.js` contiene líneas de más de 1.000 caracteres.

**Arreglo:** separar overlay, control remoto y panel, y cargar cada uno bajo demanda.

### 16. Herramientas

- Create React App está abandonado y arrastra gran parte de los avisos del frontend. Migrar a Vite.
- No hay integración continua. Un flujo de GitHub Actions con tests y build bastaría.
- El build de Vercel usa `npm install`; `npm ci` da instalaciones reproducibles.
- Las dependencias del backend se repiten en la raíz y en `backend/`, y pueden desincronizarse.
- Mongoose avisa miles de veces en los logs de que la opción `new` está obsoleta. Cambiar a `returnDocument: 'after'`.

### 17. Correcciones del README

- Dice que se copie `.env.example` en la raíz, pero el backend lee `backend/.env` y React lee `frontend/.env`.
- Dice que el overlay consulta cada 15 s; son 2 s.
- Dice que los tests cubren el cronómetro; cubren bastante más.
- No explica cómo ejecutar los tests del frontend.
- Tiene caracteres dañados en "Media y motion graphics" (`reproducci?n`).
- `.env.example` incluye una contraseña válida, `otavalo_en_vivo`. Si alguna cuenta la usa, hay que cambiarla.

## Lo que conviene conservar

- Tokens de 256 bits; los de cada evento y el del puente se guardan solo como hash.
- Las revisiones, que evitan que un estado viejo pise a uno nuevo.
- La validación de datos en las rutas de OBS, repeticiones y media.
- El puente restaura el audio aunque se corte Internet.
- Los tests de OBS y repeticiones, que cubren desconexiones y reinicios.

## Plan propuesto

1. **Antes del próximo evento:** desplegar los puntos 1 a 9, ya corregidos.
2. **Operación:** puntos 11 a 13 y la integración continua.
3. **Limpieza:** puntos 14 y 17.
4. **Estructura:** punto 15 y la migración a Vite.

Hasta desplegar la corrección del punto 1, usa el botón en pantalla para el cronómetro, no `Espacio`.

## Alcance

Se revisaron las rutas y los servicios principales de la API, el puente de OBS y las partes de `App.js` que controlan la emisión. Los puntos 1 a 4 se comprobaron en parte ejecutando el código con la base de datos simulada; el resto sale de leer el código, de los logs y de `npm audit`.

No se probó producción, OBS real, el diseño visual ni la accesibilidad, y no se revisó la configuración de Vercel, MongoDB Atlas, Cloudinary o Pusher.
