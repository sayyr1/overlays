@AGENTS.md

# Instrucciones para Claude

Responde en español. El contexto del proyecto está en `AGENTS.md`; aquí solo va lo específico de Claude.

## Skills

Usa una skill cuando la tarea lo justifique, no por rutina. Si no está disponible en la sesión, sigue sin ella y dilo.

| Tarea | Skill |
|---|---|
| Cualquier trabajo de UX/UI | `ux-engine:ux-engine`, o la específica de abajo |
| Revisar una pantalla | `ux-engine:ux-critique` |
| Diseñar un flujo o distribución | `ux-engine:ux-design` |
| Construir una pantalla | `ux-engine:ux-interface` |
| Pulir un componente | `ux-engine:ux-polish` |
| Comparar alternativas | `ux-engine:ux-score` |
| Definir prioridades de diseño | `ux-engine:ux-charter` |
| Gráficos de datos | `dataviz` |
| Revisar cambios | `code-review`; `security-review` si tocan sesión, tokens u orígenes |
| Ver la app funcionando | `run` |

En UX/UI, respeta también [docs/ui-ux-strategy.md](docs/ui-ux-strategy.md) y, para los gráficos de fútbol, [docs/football-design.md](docs/football-design.md). Distingue el panel, que usa el operador bajo presión, de la salida `tv-*`, que ve la audiencia.

## Reutilizar antes de crear

Busca primero en `frontend/src/components/overlay/` y `backend/services/`:

- Iconos: `ControlIcon`. Escudos: `teamCrest` y `TeamBadge`.
- Logos de evento: `uploadEventLogo`.
- Salida y vista previa: `OverlayComposition`. Datos de ejemplo: `previewFixture`.
- Publicidad en aire: `sponsorPlayback`.

No tomes componentes del código heredado.

## Alcance de los cambios

- Haz el cambio mínimo que resuelve lo pedido. Sin refactorizar, reformatear ni renombrar de paso.
- Si encuentras otro problema, menciónalo; no lo corrijas sin preguntar.
- Si piden analizar o documentar, no toques el código.
- No añadas dependencias sin justificarlo.
- Haz commit, push o despliegue solo cuando lo pidan.

## Consumo de tokens

- Empieza por la tabla de componentes críticos de `AGENTS.md`, no por explorar el repositorio.
- Usa Grep y lee por rangos `App.js`, `App.css` y `sports.js`: son grandes y tienen líneas muy largas.
- Evita `package-lock.json`, `docs/overlay-preview.html`, `artifacts/`, `backend/uploads/`, los logs y el código heredado.
- Filtra la salida de los tests: resumen y fallos. Los avisos de `act(...)` y de Mongoose son conocidos.
- Lanza en paralelo las comprobaciones independientes.
- No uses subagentes salvo que lo pidan.

## Verificación

Ejecuta los tests de la parte modificada y, si tocaste el frontend, compila. Para no reemplazar `public/`, compila en una carpeta temporal con `BUILD_PATH` y `npx react-scripts build` desde `frontend/`.

Di qué comprobaste y qué no. Los tests no prueban OBS, Pusher ni producción.

## Documentación

Actualízala en el mismo cambio, solo si queda desactualizada:

- Arquitectura, comandos, reglas o componentes críticos: `AGENTS.md`.
- Uso o instalación: `README.md`.
- Una función concreta: su guía en `docs/`.
- Un punto resuelto de la auditoría: márcalo en `docs/auditoria.md`.

Cada dato va en un solo lugar; desde los demás, enlázalo.
