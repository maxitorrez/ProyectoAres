# Resumen — ProyectoAres (mascota de escritorio "Ares")

Actualizado: 2026-11-10 23:20 · Versión: v0.1.0 · Estado: validado para uso personal; cerebro local (Ollama) y transiciones con Motion recién agregados

> Leer esto primero. Abrir otros archivos solo si el próximo paso lo requiere. Detalle de uso y validación: `README.md`.

## 1. Retomar aquí

- **Último cambio (23:20):** transiciones con Motion: el panel crece desde Ares y se cierra con una salida corta; la burbuja entra con un pequeño rebote; los mensajes nuevos aparecen suaves. Con "reducir movimiento" o sin Motion, todo instantáneo. 351/351; humo real `info.motion` OK. Para verlo: reiniciar Ares.
- **Dónde quedamos (antes):** cerebro local terminado: la charla corta la responde Ollama (`gemma4:e2b`, 0 tokens del plan); trabajo, acciones rápidas, hora/fecha/clima y lo dudoso van a Claude. Selector 🎭 → Cerebro (Automático por defecto / Local / Claude). 341/341 pruebas; humo `ARES_SMOKE_LOCAL=1` OK con Ollama real. Antes (mismo día): panel 📊 de consumo.
- **En curso:** nada.
- **Próximo paso:** que el Señor reinicie Ares (el proceso viejo no tiene el cerebro local ni el panel 📊), charle un rato y diga si la ruta local acierta. Si algún pedido de trabajo cae en local, agregar su palabra a `WORK_WORDS` en `src/core/chat-route.js` con su prueba CR.
- **Cómo verificar:** `npm test` → 351 en verde · `ARES_SMOKE_DIR=<dir> npx electron .` → `report.json` con `info.motion.loaded === true`, `closed`/`opened` correctos y `errors: []` · `ARES_SMOKE_DIR=<dir> ARES_SMOKE_LOCAL=1 npx electron .` → `report.json` con `info.localChecks.greeting.route === 'local'` y `errors: []`.
- **Archivos a abrir para seguir:** `src/core/chat-route.js`, `src/main/local-chat.js`, `src/main/agent-bridge.js` (`sendLocal`).
- **Bloqueos / esperando al usuario:** prueba real del cerebro local y aprobación visual del panel 📊.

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
- `motion` en el renderer: `<script src="../../node_modules/motion/dist/motion.js">` (UMD, `window.Motion`) antes del módulo; la CSP `script-src 'self'` lo permite y Motion escribe estilos por CSSOM (la CSP no lo bloquea). Si algún día se empaqueta la app, incluir ese archivo.

## 8. Pendientes

- [ ] Prueba real del cerebro local por el Señor (¿la ruta acierta?)
- [ ] Aprobación visual del panel 📊 por el Señor
- [ ] Prueba de cámara: desconectar/reconectar con la app abierta (ares-voz)
- [ ] Opcional: botón "Aplicar optimización" que mande el `fix.messages` del SDK a Ares (con aprobación de cada cambio)
- [ ] README §9: atajo global, detección de errores, inicio con Windows
- [x] Panel de consumo del plan (2026-11-10)
- [x] Cerebro local con Ollama para la charla corta (2026-11-10)

## 9. Bitácora (una línea por sesión; condensar las viejas)

- 2026-11-04/06 — v0.1.0: chat, permisos, apariencias, voz Piper, escucha, capacidades MCP; validado.
- 2026-11-10 — Panel 📊 de consumo del plan + aviso de límite + tokens por pedido; 311/311 y humo real OK.
- 2026-11-10 — Cerebro local (Ollama `gemma4:e2b`) para la charla corta; 341/341 y humo real OK.
- 2026-11-10 — Librería `motion` 14.12.0 instalada y en uso: transiciones de panel, burbuja y mensajes (TR-01 a TR-10); 351/351 y humo real OK.
