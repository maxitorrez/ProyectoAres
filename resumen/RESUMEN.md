# Resumen — ProyectoAres (mascota de escritorio "Ares")

Actualizado: 2026-11-15 14:35 · Versión: v0.1.0 · Estado: validado para uso personal; recuperación de ventana, Ctrl+0, inicio con Windows y errores de terminal recién agregados (sin commit)

> Leer esto primero. Abrir otros archivos solo si el próximo paso lo requiere. Detalle de uso y validación: `README.md`.

## 1. Retomar aquí

- **Último cambio (2026-11-15):** tres cosas, todas con TDD y humo real: (1) **recuperación de ventana** (`main/window-recovery.js`): renderer caído → recarga; colgado 10 s → lo mata y recarga al llegar su `gone`; tope 3/min y diálogo de reinicio; aviso «Me recuperé, Señor…»; `ares-recovery.log`. (2) **Ctrl+0** (`main/hotkey.js`) abre/cierra el chat; **Inicio con Windows** en 🎭 (encendido) maneja `Startup\Ares.lnk`. (3) **Errores de terminal**: gancho de PowerShell (`scripts/ares-terminal.ps1`, cargado desde `Documentos\WindowsPowerShell\profile.ps1`) + `ares-vigilar <cmd>` (`scripts/ares-run.mjs`) → buzón `%APPDATA%\ares-desktop\error-inbox.jsonl` → burbuja «🧯 Falló… ¿Lo reviso?» con Revisar (Claude) / Ignorar. 417/417; humo combinado OK.
- **En curso:** nada. Los cambios **no están commiteados** (incluye los arrastrados de la mudanza a P: en pruebas y `smoke-task-observer.mjs`).
- **Próximo paso:** el Señor reinicia Ares y prueba: charla (¿la ruta local acierta?), Ctrl+0, un comando fallido en una PowerShell **nueva** (p. ej. `npm run nada`) y *Revisar*. Luego commit y push. Después: **evolucionar la mascota** (pedido del Señor).
- **Cómo verificar:** `npm test` → 417 · `ARES_SMOKE_DIR=<dir> ARES_SMOKE_HOTKEY=1 ARES_SMOKE_ERRORS=1 ARES_SMOKE_RECOVERY=1 npx electron .` → `report.json` con `info.hotkey.afterFirst === true`, `info.termErrors.notices.length === 2`, `info.recovery.crash.reloaded` y `hang.reloaded` en `true`, `errors: []`.
- **Archivos a abrir para seguir:** `src/main/main.js` (bloques «Recuperación», «Errores de terminal», «Atajo Ctrl+0»), `src/core/error-watch.js`.
- **Bloqueos / esperando al usuario:** prueba real de cerebro local, Ctrl+0 y gancho de PowerShell.

## 2. Qué es

Mascota de escritorio (Electron) con la identidad de Ares, conectada a Claude Code local por el Claude Agent SDK con la cuenta del Señor (plan **Claude Pro**). Chatea, ejecuta acciones rápidas, tiene voz (Piper), escucha ("Oye Ares", Vosk + Whisper), capacidades locales por MCP propio y ahora muestra el consumo del plan.

## 3. Cómo funciona (mapa)

Stack: Electron 45, Node 26, ESM, `@anthropic-ai/claude-agent-sdk` 0.3.318, Vitest 5. Animación: `motion` 14.12.0 (UMD cargado en `index.html` desde `node_modules`; lo usa `core/transitions.js`).

| Pieza | Archivo | Qué hace |
|---|---|---|
| Proceso principal | `src/main/main.js` | Ventana, IPC `ares:*`, prueba de humo `runSmoke` (variables `ARES_SMOKE_*`) |
| Puente a Claude | `src/main/agent-bridge.js` | `query()` con `resume`, aprobaciones, eventos `state/text/done/spent/limit` |
| Consumo (servicio) | `src/main/usage.js` | `/usage` del SDK sin turno del modelo (prompt en streaming que nunca entrega mensajes) + lectura de `~/.claude/projects/**/*.jsonl` |
| Consumo (lógica) | `src/core/usage-report.js` | Vista del panel y suma de tokens (deduplica por `message.id`+`requestId`) |
| Consumo (UI) | `src/core/usage-panel.js` | HTML escapado del panel y frase de aviso de límite |
| Cerebro local | `src/core/chat-route.js`, `src/main/local-chat.js` | Ruta local/Claude por modo y palabras; cliente Ollama con 6 turnos de memoria |
| Preload | `src/preload/preload.cjs` | `window.ares` (contextIsolation + sandbox) |
| Renderer | `src/renderer/*` | SVG animado, chat, vestuario 🎭, consumo 📊 |
| Transiciones | `src/core/transitions.js` | Entrada/salida con Motion de panel, burbuja y mensajes; usar `fx.show/hide/isShown` en vez de tocar `hidden` del panel o la burbuja |
| Recuperación de ventana | `src/main/window-recovery.js` | Renderer caído/colgado → recarga, tope 3/min, aviso y `ares-recovery.log` |
| Ctrl+0 e inicio | `src/main/hotkey.js`, `src/core/startup.js`, `src/main/startup-shortcut.js` | Atajo global (`summon()` en main) e interruptor de `Startup\Ares.lnk` |
| Errores de terminal | `src/core/error-watch.js`, `src/main/error-inbox.js`, `scripts/ares-terminal.ps1`, `scripts/ares-run.mjs` | Criterio, buzón JSONL, aviso 🧯 y pedido a Claude (IPC `ares:analyze-error` por id) |
| Voz / escucha | `src/main/tts.js`, `stt.js`, `kws.js`, `listener.js` | Piper, Whisper, Vosk |

Flujo principal: clic en Ares → chat → IPC `ares:send` → `agent-bridge` → (`routeFor`: local → Ollama; si falla o deriva, sigue) SDK → eventos → renderer (burbuja + voz).

## 4. Flujo de desarrollo

- Instalar: `npm install` · Ejecutar: `npm start` o `Ares.lnk`
- Pruebas: `npm test` (351, todas en verde)
- Convenciones: TDD (skill `tdd-testing-validation`); ids de prueba por módulo (UR, UP, US, AB…); lógica pura en `src/core`, testeada; trazabilidad en README §7.
- Repositorio: https://github.com/maxitorrez/ProyectoAres (privado, rama `main`). Fuera de Git: `backups/`, `*.lnk`, `node_modules/`.
- Entorno: `ARES_MODELS_DIR` (modelos de voz, por defecto `%APPDATA%\ares-desktop\models`).

## 5. Decisiones (cerradas; no reabrir sin el usuario)

- 2026-11-04 — Permisos: lectura y búsqueda libres; todo lo demás (Edit, Write, Bash, MCP desconocido) pide aprobación desde la burbuja. Lo desconocido pide aprobación (lista blanca). Detalle: README §5.
- 2026-11-05 — Apariencias originales (5) que evocan géneros, sin copiar personajes con dueño; la Hoplita queda idéntica al original (prueba SK-06).
- 2026-11-05 — Task Observer se aprueba solo dentro de Ares, únicamente si `src/core/task-observer-policy.js` demuestra que cada comando es un script del plugin, una lectura del vault o una escritura en `skill-observations/`. Lo no previsto pide aprobación.
- 2026-11-06 — Todo gratis y local: Piper (voz), Whisper (transcripción), Vosk (activación). Modelos fuera de OneDrive (`%APPDATA%\ares-desktop\models`).
- 2026-11-06 — "Confirmo" aprueba por voz, salvo borrar, sobrescribir o comandos del sistema (exigen clic). Vosk solo propone; Whisper debe confirmar la orden sola o la activación al comienzo.
- 2026-11-06 — Escucha automática en modo «Oye Ares» por defecto, sin botón 🎤 (pedido del Señor: "que quede activo sin que lo tenga que estar marcando").
- 2026-11-06 — Voz "Asistente" por defecto (Sobria y Original elegibles). Etapa 1 de voz cerrada.
- 2026-11-10 — Consumo del plan desde `usage_EXPERIMENTAL…()` del SDK. Por qué: es la misma fuente que `/usage` y no gasta tokens. Riesgo aceptado: API experimental; si desaparece, el panel muestra el error y el resto de Ares sigue andando.
- 2026-11-10 — El plan se muestra en % (no hay cupo en tokens publicado). Los tokens absolutos son solo los de este equipo. Descartado: estimar "tokens restantes" extrapolando, porque la caché leída pesa distinto y daría una cifra engañosa.
- 2026-11-10 — Con 📊 abierto, el consumo reemplaza al chat y a los atajos. Por qué: el panel mide 396 px fijos y el chat quedaba en 20 px.
- 2026-11-10 — Motion solo para transiciones de interfaz (panel, burbuja, mensajes); los bucles de la mascota siguen en CSS `@keyframes`. Por qué: guía de Motion (CSS para bucles simples; Motion para salidas e interrupciones). Salidas más cortas que entradas, todo ≤ 300 ms (TR-09).
- 2026-11-15 — Llamar a Ares: **Ctrl+0** (abre/cierra el chat) o «Oye Ares» (sin cambios). Aceptado que Ctrl+0 deje de resetear el zoom en otros programas.
- 2026-11-15 — Inicio con Windows: interruptor en 🎭, encendido. Maneja `Startup\Ares.lnk` (ya existía), no el registro: dos entradas lo duplicarían y «Apagado» no lo frenaría.
- 2026-11-15 — Errores de terminal: fuentes PowerShell + `ares-vigilar`; error = código ≠ 0 (excepto Ctrl+C y búsquedas con 1); avisa y ofrece revisar (tokens solo si el Señor acepta). Buzón en archivo, no puerto de red. El pedido a Claude se arma en main desde el registro guardado; la salida va como datos con `<>` y backticks neutralizados (EW-14). El envoltorio no se llama `ares`: ese es el lanzador de Claude Code.
- 2026-11-10 — Cerebro híbrido, no Ollama para todo. Por qué: el preset `claude_code` es enorme y en este equipo Ollama corre en CPU (RX 560): con ese contexto tardaría minutos y los modelos chicos manejan mal las herramientas. Modelo `gemma4:e2b` (el más rápido y mejor español de los medidos). En modo Local forzado nunca se gasta Claude, ni por error ni por derivación.

## 6. Correcciones del usuario (cómo trabajar en este proyecto)

- Escribir archivos solo con Write/Edit, nunca por terminal (regla global; observación 0005 abierta).

## 7. Trampas e intentos fallidos

- `style="…"` en HTML inyectado → lo bloquea la CSP (`style-src 'self'`) → usar `data-w` y fijar `el.style.width` por JS.
- Agregar un botón al encabezado empujó ⏻ fuera de la vista → `.title` con `min-width:0; flex:1` y `.head-actions` con `flex-shrink:0`.
- `rate_limit_info.utilization`: el SDK no documenta la escala → `limitNotice` acepta 0–1 y 0–100.
- Los transcripts repiten la misma línea de `usage` por cada bloque de contenido → deduplicar o se cuenta doble.
- Vosk descarta palabras desconocidas y convertía diálogo ajeno en órdenes ("Con fin." → "Confirmo") → Whisper confirma (LI-09 a LI-14, VO-15/16).
- Rutas con punto o espacio final (`C:\Windows.`, `x.exe.`) esquivaban el bloqueo de `abrir_ruta` → normalizar y controlar antes y después de resolver la ruta real (CP-08a/b).
- Un quoted heredoc por Bash en Windows igual rompió `\\` en un script de prueba → escribir con Write (observación 0005).
- Tras cambiar `main.js` o `renderer.js`, el proceso de Ares abierto sigue con el código viejo → reiniciarlo antes de probar.
- Los modelos chicos de Ollama casi nunca usan la marca `[CLAUDE]`: dicen «no tengo acceso…» → `isEscalation` también detecta esa negativa (CR-11).
- `send()` del puente devuelve `route` solo si hay `localChat`; sin él, el contrato `{ ok: true }` queda igual (pruebas viejas intactas).
- `npm install` (npm 11+) no corre los scripts de instalación de `onnxruntime-node` y `protobufjs` sin aprobación: en el equipo ya estaban (binarios en `node_modules/onnxruntime-node/bin/`, 341/341 tras instalar `motion`). En una instalación limpia: `npm install-scripts approve <pkg>`.
- Tras `forcefullyCrashRenderer()`, un `reload()` inmediato se pierde (humo real 2026-11-15) → recargar al llegar su `render-process-gone` (con respaldo a 5 s). Las pruebas con dobles no lo mostraban.
- Chromium solo declara `unresponsive` si hay entrada sin atender: en el humo se mandan movimientos de mouse (`sendInputEvent`).
- `setLoginItemSettings` habría duplicado el inicio (ya había `Startup\Ares.lnk`) → se maneja el acceso directo.
- Un `function ares` en el perfil de PowerShell tapaba `~/.local/bin/ares.cmd` (lanzador de Claude) → renombrado a `ares-vigilar` (PT-09).
- `ares-terminal.ps1` solo ASCII: PowerShell 5.1 lee los .ps1 sin BOM como ANSI.
- `motion` en el renderer: `<script src="../../node_modules/motion/dist/motion.js">` (UMD, `window.Motion`) antes del módulo; la CSP `script-src 'self'` lo permite y Motion escribe estilos por CSSOM (la CSP no lo bloquea). Si algún día se empaqueta la app, incluir ese archivo.

## 8. Pendientes

- [ ] Prueba real del cerebro local por el Señor (¿la ruta acierta?)
- [ ] Prueba real por el Señor: Ctrl+0 y un comando fallido en PowerShell → *Revisar*
- [ ] Commit y push de la sesión 2026-11-15
- [ ] Evolucionar la mascota (pedido del Señor 2026-11-15; definir alcance)
- [x] Recuperar la ventana si muere o se cuelga el renderer (2026-11-15; incidente 2026-11-12)
- [x] Ctrl+0, inicio con Windows y errores de terminal — README §9 (2026-11-15)
- [x] Aprobación del panel 📊 y prueba de cámara (el Señor las dio por probadas 2026-11-15)
- [ ] Opcional: botón "Aplicar optimización" que mande el `fix.messages` del SDK a Ares (con aprobación de cada cambio)
- [x] Panel de consumo del plan (2026-11-10)
- [x] Cerebro local con Ollama para la charla corta (2026-11-10)

## 9. Bitácora (una línea por sesión; condensar las viejas)

- 2026-11-04/06 — v0.1.0: chat, permisos, apariencias, voz Piper, escucha, capacidades MCP; validado.
- 2026-11-10 — Panel 📊 de consumo del plan + aviso de límite + tokens por pedido; 311/311 y humo real OK.
- 2026-11-10 — Cerebro local (Ollama `gemma4:e2b`) para la charla corta; 341/341 y humo real OK.
- 2026-11-10 — Librería `motion` 14.12.0 instalada y en uso: transiciones de panel, burbuja y mensajes (TR-01 a TR-10); 351/351 y humo real OK.
- 2026-11-15 — Recuperación de ventana, Ctrl+0, inicio con Windows (🎭) y errores de terminal (PowerShell + `ares-vigilar`); 417/417 y humo real combinado OK; sin commit.
