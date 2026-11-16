# Resumen — ProyectoAres (mascota de escritorio "Ares")

Actualizado: 2026-11-16 17:36 · Versión: v0.1.0 · Estado: validado para uso personal; etapas 1 a 4 en `528e354`; apps + nombrado en `9d91ffe`; escucha por todos los micrófonos en commit y subida

> Leer esto primero. Abrir otros archivos solo si el próximo paso lo requiere. Detalle de uso y validación: `README.md`.

## 1. Retomar aquí

- **Último cambio (2026-11-16, mañana):** dos pedidos del Señor. Están **sin commit**.
  - **Apps instaladas al catálogo:** se agregaron WhatsApp, Teams, Zoom, Outlook, Terminal, Store/tienda, Reloj/alarmas, Cámara, Recortes, Chrome y Edge. Se abren con el tipo nuevo `appx`, que lanza `explorer.exe shell:AppsFolder\<AppID>` con `detached`. El AppID se valida con `isAppxId`. Spotify no está instalado en este equipo, así que no se agregó.
  - **Ares responde al ser nombrado:** sigue valiendo al comienzo, y ahora también con un saludo delante («che/hola Ares»), al final («…, Ares») o en medio de una frase de hasta 8 palabras (`MENTION_MAX_WORDS`, en `core/voice-commands.js`). Si va en medio, la frase pasa entera. «Ares» solo ya respondía «Diga, Señor.».
  - Resultado: 637/637. Router con Ollama: 118/119 y luego 119/119. Lanzamiento real por AppID: Reloj 3/3 y Zoom OK. Commit `9d91ffe`, subido.
  - **Después, «no me escucha»:** el HoverCam (el micrófono predeterminado) no captaba su voz. Ares ahora **escucha todos los micrófonos a la vez**: `core/mic-devices.js` (`listenDevices`, `createSegmentMerger`) y `renderer/mic.js` reescrito, con una captura y un detector de voz por dispositivo; la misma frase oída por dos micrófonos se atiende una vez. 647/647. El humo real abre «2 micrófonos: AirPods, HoverCam». **Sin commit.**
  - Ctrl+0 «no respondía» porque Ares estaba cerrado. Se reabrió y el atajo quedó tomado.
- **Cambio anterior (2026-11-16, temprano):** etapas 3 y 4 de la evolución.
  - **Etapa 3, memoria compartida** (`core/shared-context.js`): Claude recibe un bloque `<local>` con lo hecho y charlado en local desde su última respuesta (10 entradas, 300 caracteres, como datos). La charla local recibe los turnos de Claude con `localChat.remember`. Los pronombres «abrila», «movelo a…» y «borralo» usan el último objeto, que dura 5 minutos.
  - **Etapa 4, varios pasos** (`core/task-plan.js` + `runPlan` en el puente): división conservadora; si todas las partes son acciones, gana el plan. «Ahí» toma la carpeta del paso anterior. Una sola aprobación, con «Confirmo» válido; borrar y cerrar piden su clic. Si un paso falla, se detiene. Si un paso necesita a Claude, Claude coordina el pedido entero.
  - Resultado: 621/621 pruebas; 113/113 frases con Ollama; frases nuevas 20/20 y compuestas 10/10 (tras arreglar TP-09b). Humo `ARES_SMOKE_PLAN` OK en disco real; el humo combinado no tuvo regresiones.
  - Además: hook global `bloquear-escritura-shell` instalado (observación 0012). Antes se le agregó el bloqueo de `perl -0pi` y `awk -i inplace`. Rige desde la sesión siguiente.
- **Cambio anterior (2026-11-15, tarde):** evolución «arquitectura híbrida» (documento del Señor), etapas 1 y 2. Plan: `~/.claude/plans/hazy-pondering-walrus.md`.
  - **Etapa 1, catálogo de acciones:** 15 acciones con `level` (free/confirm/click) en `core/capabilities.js`. Validación y carpetas permitidas en `core/actions.js`. Ejecutores verificados en `main/local-actions.js`: web, música con yt-dlp, buscar, crear, copiar, mover, papelera y cerrar sin `/F`. Ejecutor común en `main/action-runner.js`: realpath, aprobación por nivel, `actionId` sin repetición y registro. Claude usa las mismas acciones por MCP.
  - **Etapa 2, Task Router:** `core/task-router.js` aplica reglas, luego manda programación a Claude, luego deriva la charla y por último consulta a Ollama con JSON fijo (`main/intent-local.js`). Tiene guardas de verbo y de negación. Las aclaraciones valen 2 minutos en `agent-bridge`.
  - Resultado: 580/580 pruebas. Conjunto de 102 frases: **100 %** con Ollama real, unos 0,9 s cuando consulta al modelo. **20/20 en frases nuevas**, tras corregir «no cierres…» y «dale play». El humo real `ARES_SMOKE_ACTIONS` dio OK y el humo anterior no tuvo regresiones.
  - yt-dlp 2026.10.26 instalado con winget.
- **En curso:** nada sin commit. La escucha por todos los micrófonos quedó en commit y subida (2026-11-16). Pendiente de aprobación: acceso directo del menú Inicio con Ctrl+0 (o Ctrl+Alt+0) para abrir Ares aunque esté cerrado.
- **Próximo paso:** que el Señor reinicie Ares y pruebe por voz:
  - «abrí whatsapp, Ares»
  - «che Ares, abrí el reloj»
  - «¿qué opina Ares del clima?»
  - una frase larga que nombre a Ares: no debe despertarlo
  - lo pendiente de antes: plan de 2 pasos + «abrila», Ctrl+0 y un error de PowerShell

  Si hay muchas activaciones falsas, bajar `MENTION_MAX_WORDS`. Todo lo que salga de la prueba se corrige con TDD.
- **Cómo verificar:**
  - `npm test` → 621.
  - `ARES_ROUTER_EVAL=1 npx vitest run tests/router-golden.test.js --silent=false` → «Aciertos: 113/113».
  - `ARES_SMOKE_DIR=<dir> ARES_SMOKE_PLAN=1 ARES_SMOKE_ACTIONS=1 npx electron .` → `info.plan.disk` y `info.actions.disk` en `true`, y `errors: []`.
- **Archivos a abrir para seguir:** `src/core/task-router.js` (`routeRequest`: orden plan → frase entera → Claude), `src/core/task-plan.js`, `src/core/shared-context.js` y `src/main/agent-bridge.js` (`runPlan`, `sendClaude`).
- **Si el router falla con una frase real:** agregarla a `tests/fixtures/router-golden.json` y corregirla con TDD (regla o guarda), nunca solo el prompt.
- **Bloqueos / esperando al usuario:** prueba real de las acciones, de la charla local, de Ctrl+0 y del gancho de PowerShell.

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
| Catálogo de acciones | `src/core/capabilities.js` (`level`), `src/core/actions.js`, `src/main/local-actions.js`, `src/main/action-runner.js` | 15 acciones; validar → realpath → aprobación por nivel → ejecutar → verificar → `capacidades.jsonl` |
| Memoria y planes | `src/core/shared-context.js`, `src/core/task-plan.js`, `agent-bridge.js` (`runPlan`) | Bloque `<local>` para Claude, último objeto, planes de hasta 5 pasos con una aprobación |
| Task Router | `src/core/task-router.js`, `src/main/intent-local.js` | Reglas → Claude directo → charla → Ollama JSON; `fillPending` para aclaraciones; conjunto `tests/fixtures/router-golden.json` |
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
- 2026-11-15 — Memoria compartida: a Claude le llegan las acciones y la charla local, recortadas, como datos dentro de `<local>`. Los turnos de Claude entran a la charla local.
- 2026-11-15 — Varios pasos: una sola aprobación para todo el plan; con el sí, los pasos «Confirmo» no vuelven a preguntar, pero borrar y cerrar piden clic igual. Los pedidos mixtos los coordina Claude. Ollama no divide pedidos: no es confiable para eso y Claude ya tiene las herramientas.
- 2026-11-15 — Arquitectura híbrida: Ollama **solo interpreta** (JSON fijo); ejecuta un catálogo determinista que valida, confina, pide aprobación, verifica y registra. Por qué: medido, `gemma4:e2b` acertó 7/10 a secas, su «confianza» siempre da 0,9 y pierde nombres de archivo; en CPU no puede manejar herramientas. Reglas primero (instantáneas), Claude directo para programación, el modelo solo para lo que queda.
- 2026-11-15 — Permisos escalonados: abrir, buscar y música libres (también para Claude); crear, copiar y mover con «Confirmo»; borrar (papelera), cerrar y scripts solo con clic. Carpetas: las del Señor + P:\. Música con yt-dlp.
- 2026-11-15 — Lo que diga el modelo no puede volver destructiva una frase: la acción exige su verbo en la frase, y las negaciones o preguntas («no cierres…», «¿puedo borrar…?») nunca dan borrar, cerrar, mover, copiar ni crear.
- 2026-11-15 — Llamar a Ares: **Ctrl+0** (abre/cierra el chat) o «Oye Ares» (sin cambios). Aceptado que Ctrl+0 deje de resetear el zoom en otros programas.
- 2026-11-15 — Inicio con Windows: interruptor en 🎭, encendido. Maneja `Startup\Ares.lnk` (ya existía), no el registro: dos entradas lo duplicarían y «Apagado» no lo frenaría.
- 2026-11-15 — Errores de terminal: fuentes PowerShell + `ares-vigilar`; error = código ≠ 0 (excepto Ctrl+C y búsquedas con 1); avisa y ofrece revisar (tokens solo si el Señor acepta). Buzón en archivo, no puerto de red. El pedido a Claude se arma en main desde el registro guardado; la salida va como datos con `<>` y backticks neutralizados (EW-14). El envoltorio no se llama `ares`: ese es el lanzador de Claude Code.
- 2026-11-16 — «Ares» despierta también al ser nombrado: al final, tras un saludo o en medio de frases de ≤ 8 palabras. En las largas, solo al comienzo. Por qué: pedido del Señor; el límite evita reaccionar a la TV. Descartado: despertar con el nombre en cualquier frase (demasiadas activaciones falsas).
- 2026-11-16 — El catálogo de apps solo suma las instaladas en el equipo (Get-StartApps), con su AppID. Spotify se suma cuando esté instalado.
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
- La regla de la frase entera se tragaba el segundo paso («buscá en google X y abrí la calculadora» → una búsqueda). Ahora, si todas las partes son acciones, gana el plan; si no, la frase entera, así «recetas de pizza y empanadas» sigue siendo una sola búsqueda (TP-09, TP-09b).
- Spotify no está en el catálogo de apps: «abrí spotify» no es regla y el pedido va a Claude (se corrigió una expectativa del conjunto de frases, no el código).
- yt-dlp por winget no deja atajo en PATH → `findYtDlp()` en main busca en `WinGet\Packages\yt-dlp.yt-dlp_*`.
- Un id de YouTube válido es cualquier `[\w-]{11}`: «no-es-un-id» lo es (test LA-03 corregido).
- La palabra «documentos» (carpeta) activaba la regla de programación «document» → solo `documentá/documentar/documentación`.
- «borrá mi carpeta de documentos» se leía como `Documentos\carpeta` → ahora es la carpeta entera, y se rechaza.
- `taskkill /IM` cierra **todas** las ventanas de ese programa: el humo solo prueba el Bloc de notas si no estaba abierto.
- Ajustar reglas con el mismo conjunto de frases infla el acierto: medir también con frases nuevas (dieron 18/20 → se corrigió la negación).
- Tras `forcefullyCrashRenderer()`, un `reload()` inmediato se pierde (humo real 2026-11-15) → recargar al llegar su `render-process-gone` (con respaldo a 5 s). Las pruebas con dobles no lo mostraban.
- Chromium solo declara `unresponsive` si hay entrada sin atender: en el humo se mandan movimientos de mouse (`sendInputEvent`).
- `setLoginItemSettings` habría duplicado el inicio (ya había `Startup\Ares.lnk`) → se maneja el acceso directo.
- Un `function ares` en el perfil de PowerShell tapaba `~/.local/bin/ares.cmd` (lanzador de Claude) → renombrado a `ares-vigilar` (PT-09).
- `ares-terminal.ps1` solo ASCII: PowerShell 5.1 lee los .ps1 sin BOM como ANSI.
- `motion` en el renderer: `<script src="../../node_modules/motion/dist/motion.js">` (UMD, `window.Motion`) antes del módulo; la CSP `script-src 'self'` lo permite y Motion escribe estilos por CSSOM (la CSP no lo bloquea). Si algún día se empaqueta la app, incluir ese archivo.

- `spawn('explorer.exe', ['shell:AppsFolder\\<AppID>'])` **sin** `detached` no abre la app (0/2 veces); con `detached: true` la abrió 3/3. Al medir, esperar ~8 s: la primera apertura en frío tarda.
- Con el nombre aceptado en cualquier posición, «O de ares abrir…» (Whisper) se leía como mención en medio → `stripWake` prefiere la grafía mal escrita al comienzo (`fuzzyWakeEnd`) antes que una mención en medio.
- `taskkill /PID <ares> /T` (sin `/F`) **no** cierra Ares; para reiniciarlo hace falta `/T /F` (también cierra Vosk). Abrir `Ares.lnk` con Ares ya abierto solo lo trae al frente (instancia única).
- ¿Ares tiene Ctrl+0? Probar `RegisterHotKey(Ctrl+0)` desde PowerShell: si se puede registrar, nadie lo tiene (Ares está cerrado o falló).
- Los humos (`ARES_SMOKE_DIR`) corren junto al Ares abierto sin cerrarlo (otro `userData` → otro candado).
- Abrir el micrófono de unos AirPods los pasa a modo manos libres (peor sonido) mientras Ares escucha.
- `LEAD` no debe quitar `¿`/`¡`: «Oye Ares, ¿qué hora es?» perdía el `¿` (VO-02).

## 8. Pendientes

- [ ] Prueba real del cerebro local por el Señor (¿la ruta acierta?)
- [ ] Prueba real por el Señor: Ctrl+0 y un comando fallido en PowerShell → *Revisar*
- [x] Evolución etapa 1 (catálogo de acciones) y etapa 2 (Task Router) — 2026-11-15
- [x] Evolución etapa 3: memoria compartida entre Ollama y Claude (2026-11-16)
- [x] Evolución etapa 4: pedidos de varios pasos (2026-11-16)
- [x] Commit de las etapas 3 y 4 (`528e354`, subido)
- [x] Apps instaladas al catálogo `DEFAULT_APPS` (2026-11-16); Spotify, cuando se instale
- [x] «Ares» responde al ser nombrado (2026-11-16)
- [ ] Prueba con micrófono del Señor del nombrado (activaciones falsas con la TV)
- [x] Commit de apps + nombrado (`9d91ffe`)
- [x] Escuchar por todos los micrófonos (2026-11-16)
- [x] Commit de la escucha por todos los micrófonos (2026-11-16, subido)
- [ ] Opcional: excluir el micrófono Bluetooth si el modo manos libres molesta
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
- 2026-11-15 — Recuperación de ventana, Ctrl+0, inicio con Windows (🎭) y errores de terminal (PowerShell + `ares-vigilar`); 417/417 y humo real combinado OK; commit `a9f5540`.
- 2026-11-15 — Evolución etapas 1 y 2: catálogo de 15 acciones + Task Router (reglas → Claude → charla → Ollama JSON); 580/580, 102/102 y 20/20 frases nuevas con Ollama real, humo de acciones en disco real OK; commit `8b0ddb4`.
- 2026-11-16 — Etapas 3 y 4: memoria compartida, pronombres y planes de varios pasos; hook `bloquear-escritura-shell` instalado; 621/621, 113/113 y 10/10 compuestas nuevas; humo de plan en disco real OK; commit `528e354` subido.
- 2026-11-16 — 11 apps instaladas al catálogo (tipo `appx`) y «Ares» responde al ser nombrado (≤ 8 palabras); 637/637, router 119/119, apertura real por AppID OK; commit `9d91ffe`. Luego, la escucha por todos los micrófonos (647/647, humo con 2 micrófonos), en commit y subida.
