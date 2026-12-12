# Pulso8: ventana de guardado propia, con WAV y MP3

**Fecha:** 12 de diciembre de 2026
**Estado:** borrador, pendiente de aprobación del usuario

> Las decisiones marcadas con **[usuario]** las pidió o eligió el usuario. Las marcadas con **[propuesta]** son de Claude y se pueden cambiar.

## 1. Qué es y para qué

El usuario compuso una canción e intentó guardarla como WAV o MP3, y no pudo: **Guardar** solo ofrece la canción `.pulso8`, el WAV está escondido en otro botón (**Exportar**) y MP3 no existe. Además, todo pasa por la ventana nativa de macOS, que no quiere usar.

Lo que pide:

- Una ventana de guardado **propia de Pulso8**, con su estilo, en lugar de la nativa de macOS. **[usuario]**
- Desde ella se guarda la canción, un **WAV** o un **MP3**. **[usuario]**
- Se puede ir a **cualquier carpeta** del ordenador, no solo a unas pocas. **[usuario]**
- La app de escritorio lista las carpetas por su cuenta (enfoque A, abajo) y el MP3 se codifica en JavaScript. **[usuario]**

Éxito: con la canción abierta, el usuario elige **Guardar como…** o **Exportar**, ve una sola ventana de Pulso8, escribe el nombre, elige el formato y la carpeta, y el archivo queda donde dijo, sin ver ningún diálogo del sistema (salvo el aviso de privacidad de macOS, sección 6).

### Fuera de alcance

- **Abrir** (canciones, paquetes y audio para samples) sigue con el diálogo nativo: la ventana propia es solo para guardar. **[usuario]**
- Exportar la canción completa (varios patrones): sigue siendo el patrón elegido, como hoy.
- OGG u otros formatos: no ahora.
- Escribir una ruta a mano, favoritos, vista de iconos, vista previa de archivos, arrastrar archivos dentro de la ventana.

### Lo que lo haría un fracaso aunque funcione

- Que Cmd+S de una canción que ya tiene archivo abra la ventana: debe seguir guardando en silencio.
- Que guardar un WAV o MP3 dé la canción por guardada (quita el punto de «sin guardar») o cambie el archivo al que guarda Cmd+S.
- Que se pueda sobrescribir un archivo sin preguntar.
- Que la página pueda leer el contenido de cualquier archivo del disco.

## 2. Lo que hay hoy

| Pieza | Dónde | Qué hace hoy |
|---|---|---|
| Puerto de archivos | `src/platform/files.ts` (`FilePort`) | `save(text, name, handle?)` y `saveBinary(bytes, name)`; cada plataforma decide cómo preguntar. |
| Escritorio | `src/platform/tauri.ts` | `save` y `saveBinary` abren `save()` de `@tauri-apps/plugin-dialog` y escriben con el comando `save_file`. |
| Guardado atómico | `src-tauri/src/save.rs`, `save_file` en `src-tauri/src/lib.rs` | Copia al lado, `fsync` y `rename`. Solo escribe en rutas del alcance de `tauri-plugin-fs` (las que dio un diálogo o el sistema). |
| Permisos | `src-tauri/capabilities/default.json` | `dialog:allow-open`, `dialog:allow-save`, `fs:allow-read-text-file`, `fs:allow-read-file`. |
| Web | `src/platform/web.ts` | Con File System Access abre `showSaveFilePicker`; sin él, descarga. |
| Canción | `src/song/session.ts` (`save(forceAsk)`) | Guardar / Guardar como; recuerda el `handle` para que Cmd+S escriba en el mismo archivo. |
| Exportar WAV | `src/ui/ExportDialog.tsx`, `src/audio/exportClient.ts`, `exportWorker.ts`, `exportRun.ts`, `wav.ts` | Diálogo con frecuencia (44,1 / 48 kHz), barra de progreso; el worker toca el loop (`renderLoop`) y lo codifica (`encodeWav`). |
| Paquetes | `src/ui/packActions.ts` (`runUserPackExport`) | Guarda el `.pulso8pack` con `files.save`. |
| Menú de archivo | `src/ui/TopBar.tsx` (`FileMenu`) | Nuevo, Abrir, Guardar, Guardar como. |

## 3. Enfoques considerados

**Cómo ve la ventana las carpetas (escritorio):**

- **A. Comandos propios en Rust (elegido por el usuario).** La app nativa expone tres comandos: listar una carpeta, crear una carpeta y los lugares de inicio; y `save_file` acepta cualquier ruta que cumpla sus reglas (sección 5). La página solo recibe nombres y tipos, nunca el contenido de otros archivos.
- B. Abrir el alcance de `tauri-plugin-fs` a todo el disco y usar `readDir`/`mkdir` desde la página. Menos código, pero la página podría leer cualquier archivo. Descartado.
- C. Ventana propia con unos pocos lugares y un botón «Otra carpeta…» con el diálogo nativo. Descartado: el usuario quiere cualquier carpeta sin la ventana nativa.

**MP3:**

- **JavaScript en el worker de exportación (elegido por el usuario).** Funciona igual en web y escritorio.
- LAME nativo en Rust: solo en escritorio y con compilación de C. Descartado.

## 4. Cómo se ve y se usa

```
┌ Guardar ──────────────────────────────────────────────────┐
│ Nombre   [ Aventura                        ] .pulso8      │
│ Formato  (Canción) (WAV) (MP3)                            │
│          WAV: 44,1 kHz | 48 kHz · con el loop marcado     │
│                                                           │
│ ┌ Lugares ───────┐ ┌ ‹  Inicio › Música › Pulso8 ───────┐ │
│ │ Inicio         │ │ 📁 Bandas sonoras                   │ │
│ │ Escritorio     │ │ 📁 Pruebas                          │ │
│ │ Documentos     │ │    Bosque.pulso8          (atenuado)│ │
│ │ Descargas      │ │    Aventura.pulso8        (atenuado)│ │
│ │ Música         │ │                                     │ │
│ │ Discos ▸ ...   │ │                                     │ │
│ └────────────────┘ └─────────────────────────────────────┘ │
│ [Nueva carpeta]                                           │
│                                                           │
│ ▓▓▓▓▓▓▓▓░░░░ (progreso, solo WAV y MP3)                   │
│                                     [Cancelar] [Guardar]  │
└───────────────────────────────────────────────────────────┘
```

### Cuándo se abre

| Acción | Formato elegido al abrir | Se ofrecen |
|---|---|---|
| **Guardar como…** (menú, Cmd+Mayús+S) | Canción | Canción, WAV, MP3 |
| **Guardar** (Cmd+S) de una canción sin archivo | Canción | Canción, WAV, MP3 |
| **Guardar** (Cmd+S) de una canción con archivo | — no se abre: guarda en silencio, como hoy | — |
| Botón **Exportar** | El último audio usado (WAV la primera vez) **[propuesta]** | Canción, WAV, MP3 |
| **Guardar paquete…** de Mis sonidos | Paquete | Solo Paquete (sin selector de formato) |
| **Guardar** en la pregunta de cambios sin guardar (al cerrar, Nuevo o Abrir) de una canción sin archivo | Canción | Solo Canción: un WAV o MP3 no guardaría la canción y el cierre se cancelaría sin motivo **[propuesta]** |

La ventana recibe, por tanto, qué formatos ofrece y cuál va elegido al abrir (`formats` e `initial`); `session.save` distingue «Guardar como» (todos) de «guardar para seguir» (solo Canción). **[propuesta]**

### Reglas **[propuesta]**

- **Nombre:** el de hoy (`songFileName`, `exportFileName`) sin la extensión; la extensión se muestra fija al lado y cambia con el formato. Se limpia con `safeFileName` al guardar.
- **Formato Canción:** guarda la canción; queda como «su archivo» para Cmd+S y se quita el punto de sin guardar, igual que hoy.
- **Formatos WAV y MP3:** exportan el patrón elegido. **No** cambian el archivo de la canción ni su estado de guardado. Si el patrón no suena, el botón Guardar se desactiva con el aviso actual «No hay nada que exportar».
- **Opciones de audio:** WAV: 44,1 o 48 kHz (como hoy). MP3: 44,1 o 48 kHz, 192 kbps, estéreo. Al elegir MP3 se ve una línea: «El MP3 añade un silencio muy corto al principio: para el loop de un juego, mejor WAV».
- **Progreso:** se calcula al pulsar Guardar, con la barra de hoy; Cancelar durante el cálculo lo detiene. Al terminar se escribe sin más clics (en escritorio no hace falta gesto).
- **Carpeta al abrir:** la última usada para ese tipo (canción, audio, paquete), guardada en el autoguardado de preferencias; la primera vez, Documentos para canciones y paquetes y Música para audio. Si ya no existe, la carpeta de inicio.
- **Lista:** primero las carpetas, luego los archivos, por nombre sin distinguir mayúsculas ni acentos (`localeCompare` en español). Los archivos aparecen **atenuados y no se pueden elegir como carpeta**, salvo que al pulsar uno del mismo formato se copia su nombre al campo Nombre. Sin archivos ni carpetas ocultos (que empiezan por punto) ni paquetes de macOS (`.app`, etc., se ven como archivos).
- **Sobrescribir:** si el nombre ya existe en esa carpeta, se pregunta dentro de la ventana: «Ya existe «Aventura.wav» en Pulso8. ¿Reemplazarlo?» con **Reemplazar** y **Cancelar**.
- **Nueva carpeta:** pide el nombre en línea, la crea, entra en ella.
- **Errores** (sin permiso, disco lleno, carpeta desaparecida): un aviso dentro de la ventana con los textos de `es.file.writeErrors` y los nuevos; la ventana no se cierra y no se pierde lo calculado.
- **Al guardar bien:** se cierra y sale el aviso de hoy («Guardado …»).

### Teclado y accesibilidad

Como el resto de la app (axe AA, foco visible, movimiento reducido):

- Es un `<dialog>` modal con título; Escape cancela.
- Lugares y lista son `listbox` con flechas; Intro entra en una carpeta; Retroceso o Cmd+↑ sube; la ruta de arriba son botones.
- Intro en el campo Nombre guarda. Tab recorre Nombre → Formato → opciones → Lugares → Lista → Nueva carpeta → Cancelar → Guardar.

## 5. Escritorio: comandos nativos

Nuevos comandos en `src-tauri` **[propuesta]**:

| Comando | Entra | Sale |
|---|---|---|
| `places` | — | Inicio, Escritorio, Documentos, Descargas, Música (rutas de `tauri::path`), y los discos: en macOS lo que hay en `/Volumes`; en Windows las letras de unidad que existen; en Linux `/`. Solo los que existen. |
| `list_dir(path)` | Ruta absoluta | `{ path, parent, entries: [{ name, kind: 'dir' \| 'file' }] }` sin ocultos, o un `SaveError` (`notFound`, `permissionDenied`, …). No lee el contenido de ningún archivo. |
| `make_dir(parent, name)` | Carpeta y nombre | La ruta creada, o un `SaveError` (`exists` es nuevo). El nombre no puede llevar separadores ni ser `.`/`..`. |
| `save_file` (cambia) | Ruta y bytes | Ya no exige que la ruta esté en el alcance de `tauri-plugin-fs`. Sí exige: ruta absoluta, carpeta que existe, extensión permitida (`pulso8`, `pulso8pack`, `wav`, `mp3`). Sigue siendo atómico. |
| `file_exists(path)` | Ruta | `true`/`false`, para preguntar antes de sobrescribir. |

- La regla de extensiones es lo que impide que la página escriba ejecutables o configuraciones: es la defensa principal en lugar del alcance.
- `dialog:allow-save` se quita de los permisos; `dialog:allow-open` se queda (Abrir).
- Todo en Rust se prueba con `cargo test` sobre carpetas temporales.

## 6. macOS y la privacidad

La app no va al Mac App Store ni usa App Sandbox (no hay `entitlements`, se distribuye desde GitHub). El enfoque A depende de eso: con App Sandbox solo se podría entrar en carpetas elegidas en el panel del sistema. Si algún día se quiere el App Store, esta ventana tendría que cambiar. **[propuesta]**

La primera vez que la app lista Escritorio, Documentos, Descargas o un disco externo, macOS enseña su aviso «Pulso8 quiere acceder a…». Es del sistema y no se puede evitar.

- Si el usuario no lo permite, `list_dir` falla con `permissionDenied` y la ventana dice: «Pulso8 no tiene permiso para ver esta carpeta. Puedes darlo en Ajustes del Sistema › Privacidad y seguridad › Archivos y carpetas.» **[propuesta]**
- `Info.plist` lleva los textos de uso en español (`NSDocumentsFolderUsageDescription`, `NSDesktopFolderUsageDescription`, `NSDownloadsFolderUsageDescription`, `NSRemovableVolumesUsageDescription`): «Para guardar tus canciones y audios donde elijas.»

## 7. Web

En el navegador una página no puede listar carpetas. **[propuesta]**

- La ventana es la misma, sin Lugares ni lista: en su lugar dice «Se guardará en la carpeta de descargas del navegador».
- Para elegir dónde, siempre descarga: ya no se usa `showSaveFilePicker`. **[propuesta]**
- Una canción **abierta** en Chrome con `showOpenFilePicker` conserva su `FileHandle`, y Cmd+S sigue escribiendo en ese mismo archivo sin abrir ninguna ventana, como hoy (en escritorio pasa lo mismo con la ruta). Solo una canción que nunca tuvo archivo, o Guardar como, pasa por la ventana y se descarga. Consecuencia: en Chrome, una canción guardada por primera vez desde la app ya no se reescribe con Cmd+S, sino que se vuelve a descargar (el navegador añade «(1)»). Es lo que ya pasa en Safari y Firefox. **[propuesta]**
- Las pruebas e2e ya prueban el camino de descarga y seguirán sirviendo, ajustadas a la nueva ventana.

## 8. MP3

- Codificador en JavaScript basado en LAME, dentro del worker de exportación, con licencia compatible con AGPL-3.0 (LGPL o más permisiva) **[usuario: JS; propuesta: la biblioteca]**. Candidatos: `lamejs` o un fork mantenido con ESM (por ejemplo `@breezystack/lamejs`). Se elige en el plan tras comprobar licencia, tamaño y que funciona en un Worker; se anota en `THIRD-PARTY-NOTICES.md`.
- Se codifica la misma vuelta que el WAV (la de `renderLoop`), a 192 kbps CBR. Sin el trozo de loop (MP3 no lo tiene).
- El codificador se carga solo al exportar MP3 (`import()` dinámico), para no pesar al abrir la app.
- `exportRun` recibe el formato (`'wav' | 'mp3'`) y entrega los bytes de ese formato; `BINARY_TYPES` y la descarga web conocen `audio/mpeg`.

## 9. Cómo se divide el trabajo **[propuesta]**

Tres piezas que pueden ir en paralelo, cada una con su PR, y una cuarta que las une:

1. **Nativo:** comandos de la sección 5, permisos, `Info.plist`, pruebas de Rust.
2. **MP3:** formato en el worker y en `exportRun`, codificador, prueba de que el MP3 es válido y no está mudo.
3. **Ventana:** el componente de la ventana con su estado (nombre, formato, carpeta, lista, sobrescribir, errores), contra un puerto de carpetas falso; pruebas de Vitest y de accesibilidad.
4. **Unión:** `FilePort` pasa a pedir el sitio a la ventana en lugar del diálogo nativo; `session`, `ExportDialog` (se sustituye) y `packActions` la usan; web descarga; e2e de guardar canción, WAV y MP3.

## 10. Lo que queda al constructor

- Los nombres exactos de tipos, archivos y textos de `es.ts`, siguiendo el estilo existente.
- Cómo se guardan las últimas carpetas (IndexedDB con `idb-keyval`, como el autoguardado, es lo natural).
- El ancho y alto exactos de la ventana, con los tokens del tema.
- Cómo leer los discos en Windows y Linux, sin probarlo a mano (la app no se ha probado en esos sistemas).
