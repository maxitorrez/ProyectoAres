---
title: ProyectoAres — Especificación
updated: 2026-11-04
tags:
  - proyecto
  - ares
  - electron
---

# ProyectoAres — Mascota de escritorio "Ares"

## 1. Objetivo

Ares es una mascota de escritorio animada, con la estética del dios griego de la guerra, que funciona como una conexión directa con Claude Code. Ayuda a corregir código, recomendar, analizar, documentar, testear, desarrollar, automatizar y buscar soluciones a ideas nuevas.

## 2. Decisiones confirmadas (2026-11-04)

| Tema | Decisión |
|---|---|
| Conexión | Claude Code local mediante el **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk`), con la cuenta ya iniciada del usuario. Hereda skills, plugins, MCP, `CLAUDE.md` y memoria. |
| Permisos | **Pide aprobación**: lectura y búsqueda libres; editar archivos, ejecutar comandos u otras herramientas requiere aprobar desde la burbuja. |
| Estilo | **Vectorial animado** (SVG + CSS), personaje original. |
| Plataforma | Windows, Electron 45, Node 26. |
| Apariencias (2026-11-05) | 5 diseños **originales** que evocan géneros (no copian personajes con dueño): Hoplita (la forma original, predeterminada), Espartano exiliado, Armadura celeste, Ares oscuro, Centurión. |
| Pixelado (2026-11-05) | Automático por filtro SVG sobre cualquier apariencia: Vectorial / Pixel fino / Pixel grueso. Mantiene las animaciones. |
| Voz (2026-11-06) | Todo gratuito y local. Voz de respuesta: **Piper**. Timbre elegible en 🎭 → Voz: **Asistente** (`es_ES-davefx-medium` + efecto de asistente IA, por defecto), **Sobria** (`es_ES-sharvard-medium`) u **Original** (`es_MX-ald-medium`). Si falta el modelo elegido, se usa la Original; sin Piper, la voz de Windows (Sabina). |
| Activación por voz (2026-11-06) | Acepta "Ares" y "Oye Ares", configurable. |
| Aprobación por voz (2026-11-06) | "Confirmo" aprueba por voz, **salvo** borrar, sobrescribir o comandos del sistema, que exigen clic. |
| Modelos (2026-11-06) | Fuera de OneDrive: `%APPDATA%\ares-desktop\models` (o `ARES_MODELS_DIR`). |
| Cerebro local (2026-11-10) | Charla corta con **Ollama** (`gemma4:e2b`, o `ARES_LOCAL_MODEL`; servidor `ARES_OLLAMA_URL`, por defecto `http://127.0.0.1:11434`): 0 tokens del plan. Trabajo, acciones rápidas, hora/fecha/clima y todo lo dudoso va a Claude. Selector en 🎭 → Cerebro: **Automático** (por defecto), **Local** (nunca gasta Claude) o **Claude** (como antes). |
| Consumo del plan (2026-11-10) | Panel 📊: % usado y restante de la sesión de 5 h, la semana y cada modelo, con su renovación (fuente: `/usage` del Agent SDK, **API experimental**, sin turno del modelo); en qué se gasta y cómo optimizar (escaneo local del SDK, traducido); tokens gastados en este equipo por ventana, proyecto y modelo (transcripts `~/.claude/projects`). El plan se mide en %: Anthropic no publica el cupo en tokens. Aviso hablado al acercarse al límite (`rate_limit_event`) y tokens de cada pedido en el chat. |

## 3. Actores y componentes

| Componente | Responsabilidad |
|---|---|
| `src/main/main.js` | Proceso principal de Electron: ventana transparente siempre visible, IPC, diálogo de carpeta. |
| `src/main/agent-bridge.js` | Envía prompts a Claude Code (Agent SDK), mantiene la sesión (`resume`), traduce mensajes a eventos y gestiona aprobaciones. |
| `src/core/*.js` | Lógica pura y testeada: estado del avatar, acciones rápidas, política de permisos, extracción de texto. |
| `src/preload/preload.cjs` | API segura `window.ares` expuesta al renderer (contextIsolation). |
| `src/renderer/*` | Personaje SVG animado, burbuja de chat, botones de acciones, tarjeta de aprobación, vestuario 🎭. |
| `src/core/appearance.js` | Lista de apariencias y niveles de pixelado; valida lo que se guarda. |
| `src/core/speech-text.js` | Markdown → texto hablable (sin código, URLs ni emojis; textos largos remiten al chat) y división en frases. |
| `src/core/speech-queue.js` | Cola de voz: orden, síntesis anticipada de la frase siguiente, corte inmediato. |
| `src/core/voice-config.js` | Preferencias de voz (activada, velocidad, volumen) y su validación. |
| `src/main/tts.js` | Lanza `piper.exe` por frase (sin shell, texto por stdin, PCM → WAV), con límite de tiempo y cancelación. |
| `src/renderer/speaker.js` | Reproduce el audio (Web Audio, volumen en vivo) o usa la voz de Windows si falta Piper. |
| `src/core/usage-report.js` | `/usage` del SDK → vista del panel (ventanas, en qué se gasta, consejos en español) y suma de tokens de los transcripts (deduplica líneas repetidas). |
| `src/core/usage-panel.js` | HTML del panel 📊 (todo escapado) y frase de aviso de límite. |
| `src/core/chat-route.js` | Decide quién responde (local o Claude) según el modo y el texto; detecta cuándo el modelo local deriva. |
| `src/main/local-chat.js` | Cliente de Ollama (`/api/chat`, sin streaming ni razonamiento): persona breve, últimos 6 turnos, precarga del modelo. |
| `src/main/usage.js` | Pide `/usage` al SDK sin mandar mensajes (caché 60 s, límite de tiempo, un solo pedido a la vez) y lee los transcripts de los últimos 7 días. |
| `src/renderer/skins/*.js` | Un dibujo por apariencia. `hoplita.js` es el original intacto; las demás se arman con `builder.js` sobre la misma anatomía y las mismas piezas con id. |

## 4. Flujo funcional

1. El usuario hace clic en Ares → se abre la burbuja de chat.
2. Escribe un mensaje o elige una **acción rápida** (Corregir, Analizar, Recomendar, Documentar, Testear, Desarrollar, Automatizar, Idea).
3. El renderer envía el pedido por IPC → `agent-bridge` llama a `query()` con `cwd` = carpeta de proyecto activa y `resume` = sesión anterior.
4. Mientras llegan mensajes del SDK, Ares cambia de estado: *pensando* → *trabajando* (usa herramientas) → *hablando* (texto) → *éxito* / *error*.
5. Si Claude pide una herramienta que modifica algo, `canUseTool` consulta la política: si requiere aprobación, Ares pasa a *esperando aprobación* y muestra la tarjeta con la herramienta y su detalle. El usuario aprueba o rechaza.
6. Al terminar, la respuesta final se muestra en la burbuja y la sesión queda guardada para continuar la conversación.

## 5. Reglas de negocio

| Regla | Detalle |
|---|---|
| R1 Lectura libre | `Read`, `Glob`, `Grep`, `LS`, `WebSearch`, `WebFetch`, `TodoWrite`, `Skill`, `ToolSearch` y herramientas MCP de solo búsqueda se permiten sin preguntar. |
| R2 Aprobación | Todo lo demás (`Edit`, `Write`, `Bash`, `NotebookEdit`, MCP desconocidos, etc.) requiere aprobación explícita. |
| R3 Rechazo | Un rechazo devuelve `deny` con un mensaje claro; Claude continúa sin ejecutar la herramienta. |
| R4 Cancelación | El usuario puede detener la respuesta en curso (`interrupt`). Pedidos pendientes de aprobación se rechazan al cancelar. |
| R5 Un pedido a la vez | Mientras hay un pedido en curso, no se envía otro. |
| R6 Identidad | Ares se presenta como "Ares" y responde en español con trato "Señor". |

## 6. Criterios de aceptación

- **CA1** Ares aparece como ventana transparente, sin marco, siempre visible y arrastrable.
- **CA2** Cada estado (idle, pensando, trabajando, hablando, esperando, éxito, error) tiene una animación distinta.
- **CA3** Un mensaje escrito llega a Claude Code y la respuesta aparece en la burbuja.
- **CA4** Cada acción rápida produce un prompt específico que incluye el contexto del usuario.
- **CA5** Las herramientas de lectura no piden aprobación; las de escritura/ejecución sí.
- **CA6** Aprobar ejecuta la herramienta; rechazar la bloquea con mensaje.
- **CA7** La conversación continúa (sesión reanudada) entre mensajes.
- **CA8** Se puede cambiar la carpeta de proyecto activa.
- **CA9** Errores del SDK se muestran sin cerrar la app y Ares pasa a estado *error*.
- **CA10** Desde 🎭 se elige la apariencia; cada una muestra las 7 animaciones de estado. La elección se guarda y se restaura al reabrir. Un valor inválido vuelve a la Hoplita.
- **CA11** Desde 🎭 se elige Vectorial, Pixel fino o Pixel grueso; se guarda junto con la apariencia.
- **CA12** La Hoplita es idéntica al dibujo original de v0.1.0.
- **CA13** Ares dice en voz alta lo mismo que escribe en el chat, frase por frase. No lee código ni URLs. Se corta con Esc, con ■, con un pedido nuevo o con ✚.
- **CA14** Desde 🔊 se silencia o se activa la voz; desde 🎭, la velocidad (Lenta, Normal o Rápida) y el volumen. Se guarda, y un valor inválido no se guarda.

## 7. Matriz de trazabilidad

| Requerimiento | Criterio | Componente | Prueba |
|---|---|---|---|
| Estados animados | CA2 | `core/avatar-state.js` | `tests/avatar-state.test.js` |
| Acciones rápidas | CA4 | `core/quick-actions.js` | `tests/quick-actions.test.js` |
| Permisos | CA5, CA6 | `core/permission-policy.js` | `tests/permission-policy.test.js` |
| Texto de respuestas | CA3 | `core/message-text.js` | `tests/message-text.test.js` |
| Conversación y aprobaciones | CA3, CA6, CA7, CA9, R4, R5 | `main/agent-bridge.js` | `tests/agent-bridge.test.js` (SDK simulado) |
| Conexión real | CA3 | Agent SDK + Claude Code | Prueba de humo manual/automática (ver Informe) |
| Ventana y UI | CA1, CA8 | `main/main.js`, `renderer/` | Prueba de humo de Electron |
| Apariencias y pixelado (validación) | CA10, CA11 | `core/appearance.js` | `tests/appearance.test.js` |
| Dibujos completos y seguros | CA10 | `renderer/skins/*` | `tests/skins.test.js` (SK-01 a SK-05, SK-07) |
| Hoplita sin cambios | CA12 | `renderer/skins/hoplita.js` | `tests/skins.test.js` SK-06 contra `tests/fixtures/hoplita-original.svg` |
| Vestuario en la app | CA10, CA11 | `main.js` (IPC `ares:set-appearance`), `renderer.js` | Humo `ARES_SMOKE_SKINS=1` |
| Texto hablable | CA13 | `core/speech-text.js` | `tests/speech-text.test.js` (ST-01 a ST-12) |
| Cola interrumpible | CA13 | `core/speech-queue.js` | `tests/speech-queue.test.js` (SQ-01 a SQ-08) |
| Síntesis con Piper | CA13, CA14 | `main/tts.js` | `tests/tts.test.js` (TT-01 a TT-12, proceso simulado) |
| Preferencias de voz | CA14 | `core/voice-config.js` | `tests/voice-config.test.js` (VC-01 a VC-08, timbres incluidos) |
| Efecto de asistente | CA14 | `core/voice-effect.js` | `tests/voice-effect.test.js` (VE) |
| Voz en la app | CA13, CA14 | `main.js` (IPC `ares:speak`, `ares:set-voice`), `speaker.js`, `renderer.js` | Humo `ARES_SMOKE_VOICE=1` (Piper real) |
| Consumo: vista y tokens | Plan 2026-11-10 | `core/usage-report.js` | `tests/usage-report.test.js` (UR-01 a UR-14) |
| Consumo: panel y aviso | Plan 2026-11-10 | `core/usage-panel.js` | `tests/usage-panel.test.js` (UP-01 a UP-06) |
| Consumo: servicio SDK | Plan 2026-11-10 | `main/usage.js` | `tests/usage-service.test.js` (US-01 a US-08, SDK simulado) |
| Consumo: límite y gasto por pedido | Plan 2026-11-10 | `main/agent-bridge.js` | `tests/agent-bridge.test.js` (AB-23 a AB-25) |
| Consumo en la app | Plan 2026-11-10 | `main.js` (IPC `ares:get-usage`), `renderer.js` | Humo `ARES_SMOKE_USAGE=1` (SDK y transcripts reales) |
| Cerebro local: ruta | Pedido 2026-11-10 | `core/chat-route.js` | `tests/chat-route.test.js` (CR-01 a CR-11) |
| Cerebro local: cliente Ollama | Pedido 2026-11-10 | `main/local-chat.js` | `tests/local-chat.test.js` (LC-01 a LC-09) |
| Cerebro local: desvío y respaldo | Pedido 2026-11-10 | `main/agent-bridge.js` | `tests/agent-bridge.test.js` (AB-26 a AB-35) |
| Cerebro local en la app | Pedido 2026-11-10 | `main.js` (IPC `ares:set-chat-mode`), `renderer.js` | Humo `ARES_SMOKE_LOCAL=1` (Ollama real) |
| Transiciones con Motion (panel, burbuja, mensajes; reducir movimiento y sin Motion = instantáneo) | Pedido 2026-11-10 | `core/transitions.js`, `renderer.js`, `index.html` | `tests/transitions.test.js` (TR-01 a TR-10) + humo `ARES_SMOKE_DIR` (`info.motion`: abrir/cerrar reales, muestreo a mitad de animación) |
| Recuperar la ventana (renderer caído o colgado, tope de 3 por minuto, aviso, registro) | Incidente 2026-11-12 | `main/window-recovery.js`, `main.js` | `tests/window-recovery.test.js` (WR-01 a WR-11) + humo `ARES_SMOKE_RECOVERY=1` (caída y cuelgue reales) |
| Atajo Ctrl+0 (abre/cierra el chat) | Pedido 2026-11-15 | `main/hotkey.js`, `main.js`, `renderer.js` | `tests/hotkey.test.js` (HK-01 a HK-07) + humo `ARES_SMOKE_HOTKEY=1` (Ctrl+0 enviado por Windows) |
| Inicio con Windows (interruptor 🎭, `Startup\Ares.lnk`) | Pedido 2026-11-15 | `core/startup.js`, `main/startup-shortcut.js` | `tests/startup.test.js` (ST-01 a ST-08) + humo `ARES_SMOKE_HOTKEY=1` (`writeShortcutLink` real, carpeta de prueba) |
| Errores de terminal: criterio, buzón, aviso, pedido | Pedido 2026-11-15 | `core/error-watch.js`, `main/error-inbox.js` | `tests/error-watch.test.js` (EW-01 a EW-17, incluye ataque de inyección EW-14), `tests/error-inbox.test.js` (EI-01 a EI-08, archivo real) |
| Errores de terminal: envoltorio y gancho | Pedido 2026-11-15 | `scripts/ares-run.mjs`, `scripts/ares-terminal.ps1` | `tests/ares-run.test.js` (AR-01 a AR-05, proceso real), `tests/ares-terminal.test.js` (PT-01 a PT-09, powershell.exe real) + humo `ARES_SMOKE_ERRORS=1` |
| Catálogo de acciones: niveles, carpetas permitidas, validación y ataques de ruta | Evolución etapa 1 (2026-11-15) | `core/capabilities.js` (`level`), `core/actions.js` | `tests/actions.test.js` (AC-01 a AC-16) |
| Ejecutores con verificación (web, música/yt-dlp, archivos, papelera, cerrar) | Evolución etapa 1 | `main/local-actions.js` | `tests/local-actions.test.js` (LA-01 a LA-14, carpeta real) |
| Ejecutor común: confinar con realpath, aprobación por nivel, sin doble ejecución, registro | Evolución etapa 1 (§5.4, §5.6, §5.7) | `main/action-runner.js`, `core/audit-log.js` | `tests/action-runner.test.js` (AR-R01 a AR-R12), AL-04 |
| Mismas acciones para Claude (MCP) y permisos por nivel | Evolución etapa 1 | `main/capabilities-server.js`, `core/permission-policy.js` | CS-14, PP-06, PP-06b, AB-20 |
| Task Router: reglas, Claude directo, charla, Ollama con JSON fijo, guardas de verbo y negación | Evolución etapa 2 (2026-11-15) | `core/task-router.js`, `main/intent-local.js` | `tests/task-router.test.js` (TR-*), `tests/intent-local.test.js` (IL-01 a IL-06), `tests/router-golden.test.js` (102 frases; con `ARES_ROUTER_EVAL=1`, Ollama real) |
| Router en el puente: acción, aclaración (2 min), motivo, modo Local | Evolución etapa 2 | `main/agent-bridge.js` | `tests/agent-bridge-router.test.js` (ABR-01 a ABR-11) + humo `ARES_SMOKE_ACTIONS=1` (disco real) |
| Memoria compartida: lo local llega a Claude como datos; Claude queda en la charla local; último objeto | Evolución etapa 3 (2026-11-15) | `core/shared-context.js`, `main/agent-bridge.js`, `main/local-chat.js` (`remember`) | `tests/shared-context.test.js` (SC-01 a SC-08, incluye ataque `</local>`), LC-10, ABR-15, ABR-16 |
| Pronombres («abrila», «movelo a…», «borralo») | Evolución etapa 3 | `core/task-router.js` | TP-01 a TP-03 |
| Pedidos de varios pasos: división conservadora, «ahí», una aprobación, se detiene al fallar; mixtos → Claude | Evolución etapa 4 (2026-11-15) | `core/task-plan.js`, `core/task-router.js`, `main/agent-bridge.js` (`runPlan`) | `tests/task-plan.test.js` (TP-04 a TP-15), ABR-12 a ABR-14 + humo `ARES_SMOKE_PLAN=1` (disco real) |
| Apps instaladas en el catálogo (WhatsApp, Teams, Zoom, Outlook, Terminal, Store, Reloj, Cámara, Recortes, Chrome, Edge) por AppID | Pedido 2026-11-16 | `core/capabilities.js` (`appx`, `isAppxId`), `main/capabilities-server.js` | CP-18, CS-15, CS-16 (ataque de AppID), 6 frases nuevas en `router-golden.json` + lanzamiento real (Reloj 3/3, Zoom con espacios) |
| Escuchar por todos los micrófonos a la vez; la misma frase en dos micrófonos se atiende una vez (la más fuerte); reenganche si se conecta o quita uno | Pedido 2026-11-16 | `core/mic-devices.js`, `core/mic-policy.js` (`devicesChanged`), `renderer/mic.js`, `renderer/renderer.js` | `tests/mic-devices.test.js` (MD-01 a MD-09), MP-08 + humo `ARES_SMOKE_MIC` («2 micrófonos: AirPods, HoverCam», 0 errores) |
| Responder al ser nombrado: «…, Ares», «che Ares, …», o «Ares» en medio de una frase de ≤ 8 palabras | Pedido 2026-11-16 (cambio de requisito sobre VO-03, VO-12, VO-15, LI-04) | `core/voice-commands.js` (`locate`, `MENTION_MAX_WORDS`), `main/listener.js` | VO-17 a VO-20, VO-13, LI-15, LI-16 (ataque: frase larga de TV), LI-17 |

## 8. Cómo usar

- **Abrir Ares:** doble clic en `Ares.lnk` (sin consola), o `npm start`.
- **Hablar:** clic sobre Ares abre/cierra el chat. Arrastrarlo lo mueve.
- **Acciones rápidas:** lo escrito en el cuadro se usa como contexto; vacío = proyecto activo.
- **Carpeta de proyecto:** clic en la ruta 📁 del encabezado. Por defecto, la raíz del vault.
- **Vestuario:** 🎭 en el encabezado → apariencia y estilo (vectorial o pixelado).
- **Consumo del plan:** 📊 en el encabezado → cuánto queda de la sesión y la semana, en qué se gasta y cómo optimizar (↻ actualiza; se cierra con 📊 y vuelve el chat). El ícono se pone naranja (≥ 70 %) o rojo (≥ 90 %) según la sesión de 5 h.
- **Cerebro:** 🎭 → Cerebro. En Automático, los saludos y la charla corta los responde el modelo local (el chat muestra «🏠 Respondido en local: 0 tokens del plan»); lo demás, Claude. Si Ollama no está abierto, responde Claude con un aviso.
- **Nueva conversación:** ✚ · **Ocultar chat:** ✕ · **Cerrar Ares:** ⏻ · **Detener respuesta:** ■
- **Llamar a Ares:** **Ctrl+0** desde cualquier ventana (abre o cierra el chat), o por voz: «Ares, …», «Oye Ares», «che Ares, …», «abrí la calculadora, Ares» o nombrándolo en una frase corta («¿qué opina Ares del clima?»). En frases de más de 8 palabras solo responde si «Ares» va al comienzo, para no reaccionar a la TV ni a charlas ajenas. «Ares» solo → «Diga, Señor.» y escucha el pedido.
- **Abrir apps:** «abrí whatsapp / teams / zoom / outlook / la terminal / la tienda / el reloj / la cámara / recortes / chrome / edge», además de las de antes. Spotify no está instalado: cuando lo esté, se suma al catálogo.
- **Inicio con Windows:** 🎭 → Inicio con Windows (Encendido/Apagado). Crea o borra `Startup\Ares.lnk`.
- **Errores de terminal:** en PowerShell, cuando un comando falla, Ares muestra «🧯 Falló … ¿Lo reviso, Señor?» con *Revisar* (lo analiza Claude) o *Ignorar*. Para que además vea la salida: `ares-vigilar npm test`. El gancho se carga desde `Documentos\WindowsPowerShell\profile.ps1` (una línea; borrarla lo desactiva). Buzón: `%APPDATA%\ares-desktop\error-inbox.jsonl`.
- **Pedidos cotidianos en local (2026-11-15):** «abrime la calculadora», «abrí youtube», «poneme música de Queen», «buscá en google …», «buscá el archivo …», «creá una carpeta Facturas en el escritorio», «copiá/mové informe.pdf de descargas a documentos», «borrá viejo.zip de descargas», «cerrá el chrome». Los resuelve Ares sin Claude (0 tokens): reglas al instante o el modelo local (~1 s). Abrir, buscar y música no preguntan; crear, copiar y mover piden «Confirmo»; borrar (siempre a la papelera) y cerrar programas piden clic. Solo dentro de Escritorio, Documentos, Descargas, Música, Imágenes, Videos y P:\. Cada acción se verifica («✅ … » o «⚠️ No pude confirmarlo») y queda en `capacidades.jsonl`. Si falta un dato, Ares pregunta («¿Dónde creo la carpeta?») y la respuesta siguiente lo completa. Programación, análisis y lo dudoso van a Claude.
- **Varios pasos y memoria (2026-11-15):** «creá una carpeta Facturas en el escritorio y mové informe.pdf de descargas ahí» → Ares muestra «Voy a: 1)… 2)…» y pide **una sola** aprobación (vale «Confirmo»). Borrar y cerrar siguen pidiendo su clic. Si un paso falla, no hace los siguientes. Si algún paso necesita a Claude («investigá … y creá una carpeta …»), Claude coordina todo con las mismas acciones. Después se puede decir «abrila», «movelo a documentos» o «borralo»: se refieren a lo último que se hizo, durante 5 minutos. Cuando un pedido va a Claude, este recibe lo hecho y charlado en local desde su última respuesta (10 entradas como mucho, recortadas); ✚ lo borra.
- **Si la ventana se cae o se cuelga:** Ares la recarga solo y avisa «Me recuperé, Señor…» (el chat visible se pierde; la conversación sigue). Más de 3 veces en un minuto: ofrece reiniciar. Registro: `%APPDATA%\ares-desktop\ares-recovery.log`.

```bash
npm install
npm test      # pruebas unitarias e integración (621)
npm start     # inicia Ares
# Prueba de humo con capturas (+ E2E real con Claude Code si ARES_SMOKE_E2E=1):
ARES_SMOKE_DIR=<carpeta> npx electron .
# Capacidades contra el sistema real (bloqueos, script de ejemplo, registro):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_CAPS=1 npx electron .
# Panel de consumo con el SDK y los transcripts reales (no gasta tokens del modelo):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_USAGE=1 npx electron .
# Charla local con Ollama real (un saludo no debe llegar a Claude):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_LOCAL=1 npx electron .
# Ctrl+0 real (SendKeys) e interruptor de inicio (acceso directo de prueba):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_HOTKEY=1 npx electron .
# Errores de terminal: envoltorio y gancho reales escriben el buzón; no llama a Claude:
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_ERRORS=1 npx electron .
# Recuperación: renderer real caído y colgado (tarda ~40 s):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_RECOVERY=1 npx electron .
# Acciones locales por frases reales (carpeta de prueba en Descargas, papelera real, Bloc de notas si no está abierto):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_ACTIONS=1 npx electron .
# Plan de 2 pasos, pronombre y lo que recibiría Claude (sin gastar tokens):
ARES_SMOKE_DIR=<carpeta> ARES_SMOKE_PLAN=1 npx electron .
# Aciertos del Task Router con Ollama real (meta ≥ 90 %, 0 destructivas de más):
ARES_ROUTER_EVAL=1 npx vitest run tests/router-golden.test.js --silent=false
```

## 10. Informe de validación (2026-11-04)

**Estado: Validado para uso personal** (no implica distribución).

| Nivel | Prueba | Resultado |
|---|---|---|
| Unitarias | `avatar-state`, `quick-actions`, `permission-policy`, `message-text`, `markdown`, `config` | ✅ 42/42 |
| Integración (SDK simulado) | `agent-bridge`: sesión, aprobaciones, cancelación, errores, concurrencia, actividad | ✅ 13/13 |
| Conexión real (Node) | `scripts/smoke-sdk.mjs` → Ares se presentó en 5,9 s | ✅ |
| Humo Electron | Carga sin errores de consola, CSP activa, 8 acciones, 7 estados capturados | ✅ |
| E2E real en Electron | Lectura libre (`Read` sin aprobación) → `ares-desktop` | ✅ 20,9 s |
| E2E real en Electron | `Write` pide aprobación → rechazada → archivo **no** creado | ✅ 14,2 s |
| E2E real en Electron | Sesión reanudada: recuerda la respuesta anterior | ✅ 4,7 s |

**Ciclo TDD aplicado:** cada módulo se escribió con su prueba primero (RED verificado: 5 archivos fallaron por módulo inexistente; luego 2 más para markdown/config y 2 para actividad), después la implementación (GREEN).

**Seguridad:** `contextIsolation`, `sandbox`, sin `nodeIntegration`, CSP estricta, markdown que escapa todo HTML, enlaces solo `http(s)` abiertos en el navegador, navegación de la ventana bloqueada, política de permisos con lista blanca (lo desconocido pide aprobación).

### Actualización 2026-11-05 — Task Observer sin aprobación (opción 1)

La sesión de Ares hereda el `CLAUDE.md` global, así que Task Observer corre su protocolo en cada conversación nueva. Por decisión del Señor, esos comandos se aprueban solos **solo si** `src/core/task-observer-policy.js` demuestra que cada comando simple es:
- un script del plugin (`skill-load.sh`, `session-start-scan.sh`, `new-observation.sh`, `bin-check.sh`, `diff-staged.sh`), o
- una lectura (`ls`, `cat`, `grep`, `find` sin `-exec/-delete`, `cd`…) de archivos del vault, del plugin o del `CLAUDE.md` global, o
- una escritura / `mkdir` dentro de `skill-observations/`.

El análisis imita a bash (comillas, escapes, comentarios, heredocs, `$( … )` verificado recursivamente). Se rechaza: escape fuera de comillas, heredoc sin comillas, `<<<`, backticks, variables desconocidas, una variable como comando, tuberías hacia algo que no sea de lectura. Además Ares le indica a su sesión la ruta literal del plugin (`src/core/plugin-locator.js`) para que no lo busque con `find`.

| Prueba | Resultado |
|---|---|
| Pruebas unitarias e integración | ✅ 95/95 (incluye intentos de inyección; durante el desarrollo se encontró y cerró una evasión con comillas escapadas) |
| Protocolo real de Task Observer en Ares (`scripts/smoke-task-observer.mjs`) | ✅ 5/5 corridas sin pedir aprobación |
| Escritura fuera de `skill-observations` | ✅ sigue pidiendo aprobación |

**Riesgos y limitaciones:**
- Cada sesión escribe el protocolo a su manera: una variante no prevista pedirá aprobación (falla segura, no insegura).
- `node_modules` pesa ~794 MB dentro de OneDrive (sincronización).
- Probado solo en Windows 11 con una pantalla; la ventana se ubica en la pantalla principal.
- Sin pruebas automáticas de interacción de UI (arrastre, clics); verificadas por capturas y uso manual.

### Actualización 2026-11-05 — Vestuario y pixelado

**Estado: Validado para uso personal.**

| Prueba | Resultado |
|---|---|
| RED verificado | `appearance.test.js` y `skins.test.js` fallaron por módulos inexistentes antes de implementar |
| Unitarias e integración (todo el proyecto) | ✅ 129/129 (31 nuevas, sin regresiones) |
| Caracterización Hoplita (SK-06) | ✅ idéntica al original, comparada figura por figura |
| Humo Electron `ARES_SMOKE_SKINS=1` | ✅ 5 apariencias × 7 estados + 2 pixelados = 45 capturas, sin errores de consola |
| Guardado | ✅ `{skin: celeste, pixel: coarse}` en `ares-config.json`; un valor malicioso (`<script>`, `ultra`) vuelve a Hoplita/Vectorial |
| Hoplita antes/después | ✅ capturas visualmente iguales |

**Respaldo:** `backups/renderer-2026-11-05/` (renderer previo completo).

**Limitaciones:** el pixelado toma el color máximo de cada celda, así que las líneas finas y oscuras (astas, contornos) se aclaran o desaparecen en Pixel grueso. No hay prueba automática de clics en el vestuario: se verificó con la prueba de humo, que lo opera con clics simulados.

### Actualización 2026-11-06 — Voz, etapa 1: Ares habla

**Estado: Validado.** La escucha del Señor (calidad y volumen) se hizo el 2026-11-06 con el timbre Asistente; ver «Nuevo timbre de voz».

| Prueba | Resultado |
|---|---|
| RED verificado | Los 4 archivos nuevos de pruebas fallaron porque los módulos no existían |
| Unitarias e integración (todo el proyecto) | ✅ 167/167 (38 nuevas, sin regresiones) |
| Piper real desde la app (`ARES_SMOKE_VOICE=1`) | ✅ WAV válido (116 KB) en 446 ms; la boca se mueve mientras habla; Esc corta; silenciado no suena; se guarda `enabled: false`; valores maliciosos se descartan (volumen 99 → 1) |
| Regresión del vestuario (`ARES_SMOKE_SKINS=1`) | ✅ 5 apariencias, sin errores de consola; la sección «Voz» se ve en 🎭 |

**Seguridad:** `piper.exe` se lanza sin shell y con argumentos fijos; el texto viaja por stdin y se recorta (1000 caracteres por IPC, 600 por frase); la CSP no cambió (el audio llega por IPC, no por red).

**Limitaciones:** la voz `ald` es de México, porque Piper no tiene voces masculinas de Argentina. Se lanza un proceso por frase (unos 0,4 s; se esconde preparando la frase siguiente mientras suena la actual).

### Actualización 2026-11-06 — Etapa 2: capacidades de Ares

**Estado: Validado** (unitarias, sistema real y E2E con Claude Code). Falta solo el uso diario del Señor.

Servidor MCP `ares` dentro del proceso (`src/main/capabilities-server.js`, lógica en `src/core/capabilities.js`):

| Herramienta | Tipo | Aprobación | Qué hace |
|---|---|---|---|
| `listar_apps`, `listar_scripts`, `info_sistema` | consulta | libre | Catálogo de apps, scripts disponibles, datos del equipo |
| `abrir_app` | modificación | clic o "Confirmo" | Abre una app del catálogo (8 por defecto + `apps` de la config: nombre → `.exe` absoluto) |
| `abrir_ruta` | modificación | clic o "Confirmo" | Abre carpeta o documento; bloquea sistema, credenciales, red, rutas relativas y tipos ejecutables, antes y después de resolver la ruta real |
| `ejecutar_script` | modificación | solo clic | Corre `.ps1/.cmd/.bat/.py/.mjs` de `IA Ares\Sistema\scripts`, sin shell, máximo 5 argumentos sin metacaracteres, 60 s de límite |

Registro: `%APPDATA%\ares-desktop\capacidades.jsonl`, una línea por uso (`ts`, herramienta, tipo, entrada recortada con secretos ocultos, resultado `ok/blocked/error`). Script de ejemplo: `Sistema\scripts\espacio-discos.ps1`.

| Prueba | Resultado |
|---|---|
| Unitarias e integración (todo el proyecto) | ✅ 256/256 |
| Ataques (CP-08a/b, nuevos) | Hallados con el sistema de archivos real y corregidos: puntos/espacios finales (`C:\Windows.`, `x.exe.`, `.ssh.`) esquivaban el primer control; 34 tipos que ejecutan código o montan discos (`.msc .chm .py .settingcontent-ms .search-ms .appx .msix .iso .vhdx .xll`…) no estaban bloqueados. RED verificado antes de corregir |
| Humo sistema real (`ARES_SMOKE_CAPS=1`) | ✅ 8/8 rutas peligrosas bloqueadas (incluye `C:\PROGRA~1` vía ruta real), `cmd` rechazado, argumento `a & calc` rechazado, `..\x.ps1` rechazado, script real ejecutado (código 0), 15 líneas en el JSONL, 0 errores de consola |
| E2E con Claude Code (`ARES_SMOKE_E2E=1`) | ✅ `listar_apps` sin aprobación (respondió 8); `abrir_app` pidió aprobación, rechazada → no se abrió; `Write` rechazado → archivo no creado; sesión reanudada |
| Defectos corregidos | `info_sistema` daba la hora en formato 12 h sin a. m./p. m. ("02:17" a las 14:17) → `hourCycle: 'h23'`. La tarjeta de aprobación mostraba "Usar mcp__ares__abrir_app" + JSON → ahora "Abrir aplicación: calculadora" (PD-05) |

**Riesgo residual:** el bloqueo de tipos de archivo es una lista negra; la defensa principal sigue siendo la aprobación. Los scripts corren con los permisos del Señor: solo debe poner en `Sistema\scripts` scripts que conozca.

### Actualización 2026-11-06 — Etapas 3 y 4 con micrófono real

**Estado: Validado con grabaciones reales** (micrófono de la cámara HoverCam, elegido solo como predeterminado). Falta el uso diario del Señor con la app abierta.

| Prueba | Resultado |
|---|---|
| Humo micrófono real (`ARES_SMOKE_MIC=<segundos>`) | ✅ Graba en la ventana, guarda `mic.wav`, nivel correcto (pico 0,97–1,0, sin cortes), Whisper 3–4 s para 25–30 s de audio, 0 errores de consola |
| Voz del Señor, 30 s en silencio | ✅ "Ares, abrí la calculadora" → pedido; "Oye Ares, abrí la calculadora" → pedido "abrí la calculadora."; "Pausa" → orden |
| Diálogo ajeno (serie/juego sonando), 25 s | ✅ tras la corrección: ninguna orden ni activación (antes: 3 órdenes "seguí" falsas) |

**Defecto de seguridad hallado y corregido:** Vosk descarta las palabras que no conoce, así que convertía frases largas o parecidas en órdenes ("Con fin." → **"Confirmo"**, que aprueba acciones; 12 s de diálogo → "seguí"). Ahora Vosk solo propone: Whisper debe oír la misma orden **sola**, o la activación **al comienzo** (`hasWake`, `commandIn` en `voice-commands.js`; `listener.js`). Cambio de requisito sobre LI-01 (antes "la orden se resuelve solo con Vosk"). Casos reales como pruebas permanentes: LI-09 a LI-12, VO-15, VO-16. También se acepta la grafía "Oseares" de Whisper.

**Escucha autónoma (pedido del Señor, 2026-11-06):** el modo por defecto pasa a «Oye Ares» (cambio de requisito sobre VO-10). Al abrir, Ares escucha solo con el micrófono predeterminado de Windows y muestra su nombre en 🎭 → Escucha. Si se conecta, desconecta o cambia un micrófono (`devicechange`, o la pista termina), se reengancha solo; sin micrófono muestra «· sin micrófono» y espera, sin mensajes de error. Lógica en `src/core/mic-policy.js` (MP-01 a MP-06). Humo real: `autoListen = { listening: "true", hint: "Micrófono (3- HoverCam Solo Spark Audio)", mode: "wake" }` sin configuración previa; un segundo tramo de diálogo ajeno con "oye ares" falso de Vosk fue descartado por Whisper. El botón 🎤 ya no se muestra con la escucha automática (pedido del Señor tras usarla: "que quede activo sin que lo tenga que estar marcando"); aparece solo en el modo «Pulsar 🎤» (MP-07). Uso real del Señor: "Ares, ¿qué hora es?" → respondió la hora ✅. **Pendiente:** probar desconectar y reconectar la cámara con la app abierta.

**Cuarta grabación (en silencio):** "Confirmo." con pausa → aprueba ✅; "Seguí." → orden ✅; "Revisá el proyecto." sin "Ares" → nada ✅. Defecto: "Ares." solo (1,6 s) → Whisper "Adios." → se perdía el pedido siguiente. Corrección: una activación de Vosk en un tramo de ≤ 2 s, con 1–2 palabras y que no sea orden, se acepta aunque Whisper la escriba mal (solo deja a Ares esperando el pedido; LI-13, y LI-14 como protección). Repetición de las 4 grabaciones reales con el código final: 11 frases del Señor y 6 tramos de diálogo ajeno, todos con el resultado correcto ("Ares." → espera; "¿Qué hora es?" → pedido).

**Limitación:** "Confirmo" pegado a otra frase ("Confirmo, revisá el proyecto") se descarta a propósito: hay que dejar un segundo de pausa después de "Confirmo". Cada orden por voz tarda ahora ~0,5 s más (pasa por Whisper).

### Actualización 2026-11-06 — Nuevo timbre de voz

**Estado: Validado.** El Señor escuchó las tres voces en la app (2026-11-06): Asistente queda por defecto y el volumen del 80 % es adecuado. Con esto se cierra la etapa 1.

Por elección del Señor, la voz por defecto pasa a ser **Asistente**: `es_ES-davefx-medium` con un efecto propio (`core/voice-effect.js`: tono un 10 % más grave, eco metálico de 12 ms, reflexión de sala de 75 ms y normalización). Sobria y Original quedan como alternativas en 🎭 → Voz; al elegir una, Ares dice «A sus órdenes, Señor.» para compararla. Las configuraciones viejas sin `timbre` pasan a Asistente; un timbre desconocido se descarta.

| Prueba | Resultado |
|---|---|
| RED verificado | 7 fallos en TT y VC, y `voice-effect.test.js` sin cargar, antes de implementar |
| Unitarias e integración (todo el proyecto) | ✅ 280/280 |
| Piper real desde la app (`ARES_SMOKE_VOICE=1`) | ✅ Asistente 160 KB en 467 ms · Sobria 154 KB en 840 ms · Original 185 KB en 576 ms; `jarvis` (inexistente) se descarta y queda el timbre anterior; 3 botones de timbre; Esc corta; silenciado no suena; 0 errores de consola |

**Limitación:** los modelos viven en `%APPDATA%/ares-desktop/models/voices` (fuera de OneDrive); si se borra uno, Ares usa la voz Original sin avisar.

### Actualización 2026-11-16 — Apps instaladas y «Ares» al ser nombrado

**Estado: validado en pruebas y lanzamiento real de apps; falta la prueba con micrófono del Señor.**

| Prueba | Resultado |
|---|---|
| RED verificado | 17 fallos por la razón correcta (catálogo sin las apps, `appx` sin lanzador, nombre fuera del comienzo ignorado) |
| Todo el proyecto | ✅ 637/637 (`npm test`) |
| Router con Ollama real (`ARES_ROUTER_EVAL=1`) | 118/119 y luego 119/119: la que varió es una frase que depende del modelo; las 6 nuevas se resuelven por reglas |
| Lanzamiento real por AppID (`spawn('explorer.exe', ['shell:AppsFolder\\<id>'], { detached: true })`) | ✅ Reloj 3/3 y Zoom (AppID con espacios). Sin `detached` no abre (0/2) |

**Todos los micrófonos (mismo día, tras «no me escucha»):** el micrófono predeterminado (HoverCam) no captaba la voz del Señor. Ares ahora escucha **todos** los micrófonos a la vez (sin los alias «Default/Communications» de Windows), cada uno con su detector de voz; si dos captan la misma frase en 0,5 s, se atiende una vez, la más fuerte. Pulsar 🎤 sigue grabando con el predeterminado. 🎭 → Escucha muestra «· 2 micrófonos: …». **Efecto conocido:** mientras Ares escucha, unos auriculares Bluetooth (AirPods) quedan en modo manos libres, con menos calidad de sonido; si molesta, se puede excluir el Bluetooth. Ctrl+0 no respondía porque Ares estaba cerrado (sin registro de caída: cierre ordenado); reabierto, el atajo queda tomado (verificado con `RegisterHotKey`).

**Cambio de requisito:** antes «Ares» en medio de la frase no despertaba (VO-03), a propósito. Ahora despierta en frases de ≤ 8 palabras; en las largas sigue sin despertar (LI-16) y Whisper confirma siempre lo que propone Vosk. «Seguí, Ares» pasa a ser una orden válida, confirmada por Whisper (LI-17). **Riesgo residual:** más activaciones falsas con diálogos cortos ajenos («¿viste a Ares?»); si molesta, se baja `MENTION_MAX_WORDS` o se vuelve a «solo al comienzo».

### Actualización 2026-11-10 — Cerebro local con Ollama

**Estado: Validado en pruebas y en la app; falta el uso real del Señor.** Objetivo: que la charla corta no gaste tokens del plan.

Medición en este equipo (24 GB de RAM, Radeon RX 560; Ollama corre 100 % en CPU), respuesta corta con el modelo cargado: `gemma4:e2b` ~2 s (16 tok/s) · `qwen3.5:4b` ~4 s · `llama3.2` ~6 s. Carga en frío: ~15 s, por eso Ares precarga el modelo al abrir y al elegir un modo con local.

| Prueba | Resultado |
|---|---|
| RED verificado | `chat-route` y `local-chat` sin cargar; 8 fallos en AB-26 a AB-35; luego CR-10/CR-11 fallaron antes de su arreglo |
| Unitarias e integración (todo el proyecto) | ✅ 341/341 |
| App real con Ollama (`ARES_SMOKE_LOCAL=1`) | ✅ «Hola Ares, ¿cómo estás?» → ruta `local`, respuesta de gemma4:e2b y «🏠 Respondido en local (gemma4:e2b): 0 tokens del plan»; 3 botones de Cerebro; modo inválido descartado; 0 errores |
| Modelo real ante preguntas que no sabe | Contesta «no tengo acceso» en vez de `[CLAUDE]` → se agregó: hora/fecha/clima van directo a Claude y esa negativa se deriva sola (CR-10, CR-11) |

**Limitaciones:** la charla local y la de Claude no comparten memoria (cada una recuerda lo suyo); el clasificador es por palabras, así que algún pedido de trabajo poco claro puede ir a local; si el modelo local responde mal, el modo Claude lo evita. Con 📊 se ve el ahorro: los pedidos locales no suman al plan.

## 11. Plan de voz y automatización (2026-11-06)

| Etapa | Contenido | Requiere | Estado |
|---|---|---|---|
| 1 | Ares responde hablando (TTS) | — | ✅ |
| 2 | Módulos de capacidades (abrir apps, scripts, archivos) como herramientas MCP dentro del proceso, con tipo consulta/modificación, rutas sensibles bloqueadas y registro JSONL | — | ✅ |
| 3 | Botón de micrófono (pulsar para hablar) con Whisper local (transformers.js) | Micrófono conectado | ✅ (micrófono real) |
| 4 | Palabra de activación "Ares"/"Oye Ares" (Vosk con vocabulario cerrado), escucha continua, "pausa", "seguí", "terminar", "Confirmo" | Micrófono conectado | ✅ (Vosk propone, Whisper confirma) |

## 9. Pendientes de definición

Resueltos el 2026-11-15 (decisiones del Señor):

- ~~Atajo de teclado global~~ → **Ctrl+0** trae a Ares al frente y abre o cierra el chat. Mientras Ares está abierto, Ctrl+0 deja de restablecer el zoom en otros programas (aceptado). «Oye Ares» sigue como antes.
- ~~Inicio automático con Windows~~ → interruptor en 🎭 → *Inicio con Windows*, **encendido** por defecto. Maneja el mismo `Startup\Ares.lnk` de 2026-11-05 (no el registro: lo duplicaría y «Apagado» no lo frenaría).
- ~~Detección automática de errores~~ → fuentes: **gancho de PowerShell** y **`ares-vigilar <comando>`**. Error = código de salida ≠ 0 (no cuentan Ctrl+C ni `grep`/`rg`/`findstr`/`diff` con código 1). Ares **avisa y ofrece revisarlo**; solo gasta tokens si el Señor pulsa *Revisar*.
