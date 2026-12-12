# Ventana de guardado propia — plan de construcción

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una ventana de guardado de Pulso8 (sin el diálogo nativo) para guardar la canción, un WAV, un MP3 o un paquete en cualquier carpeta.

**Architecture:** La Tarea 0 fija los contratos (tipos) que comparten las demás. Las Tareas 1 (nativo), 2 (MP3) y 3 (ventana) van en paralelo, cada una en su worktree y su PR, sin tocar los mismos archivos. La Tarea 4 las une: la sesión, Exportar y los paquetes piden el sitio a la ventana, y la ventana escribe con la plataforma.

**Tech Stack:** TypeScript 7, React 19, zustand, Vitest + happy-dom, Playwright (Chromium y WebKit), Rust + Tauri 2, `idb-keyval`.

**Spec:** `docs/superpowers/specs/2026-12-12-ventana-de-guardado-design.md`

## Global Constraints

- Todo texto visible en español y en `src/i18n/es.ts`; comentarios en español, como el resto del código.
- Formatos y extensiones: canción `pulso8`, paquete `pulso8pack`, `wav`, `mp3`. `save_file` solo escribe esas cuatro.
- MP3: 192 kbps CBR, estéreo, 44 100 o 48 000 Hz. WAV: igual que hoy (16 bits, trozo `smpl`).
- Abrir sigue con el diálogo nativo: no se toca `open`/`openBinary` ni `dialog:allow-open`.
- Cmd+S de una canción con archivo escribe sin ventana. Guardar WAV/MP3 no cambia el archivo ni el estado «sin guardar» de la canción.
- Accesibilidad como el resto: `<dialog>` modal, foco visible, axe AA, Escape cancela.
- Probar en silencio: ninguna prueba ni comprobación a mano hace sonar audio por los altavoces.
- Cada tarea termina con `pnpm test`, `cargo test --workspace` y `cargo clippy --workspace --all-targets -- -D warnings` en verde (los que toque), y su PR hacia `main`.
- Licencias: nada más restrictivo que LGPL; cada dependencia nueva va a `THIRD-PARTY-NOTICES.md`.

## Review Focus

1. **Navegar deprisa:** pulsar varias carpetas seguidas; una lista que llega tarde no puede pintar encima de la carpeta actual. → prueba en Tarea 3.
2. **Escribir la extensión en el nombre:** «Aventura.wav» con formato WAV guarda `Aventura.wav`, no `Aventura.wav.wav`; con formato MP3 guarda `Aventura.mp3` (una extensión de las cuatro se cambia por la del formato). → prueba en Tarea 3.
3. **La carpeta desaparece o no hay permiso** entre listar y guardar: el error sale dentro de la ventana, que no se cierra ni pierde el nombre. → pruebas en Tareas 1 y 3.
4. **Cancelar o cerrar durante el cálculo del MP3/WAV:** el worker se termina y no se escribe nada. → prueba en Tarea 4.
5. **«Reemplazar» en un disco que no distingue mayúsculas:** `aventura.WAV` existe y se guarda `Aventura.wav`: hay que preguntar. La comprobación la hace el sistema de archivos (`file_exists`), no la lista. → prueba en Tarea 1 (Rust) y Tarea 3 (usa `exists`, no la lista).

---

### Task 0: Contratos compartidos

Lo hace el coordinador, con un PR pequeño que se une antes de lanzar las Tareas 1–3.

**Files:**
- Create: `src/platform/folders.ts`
- Create: `src/ui/save/saveTypes.ts`
- Modify: `src/i18n/es.ts` (solo `file.writeErrors.exists`)

**Interfaces:**
- Produces, en `src/platform/folders.ts`:
  ```ts
  export type FolderErrorKind = 'notAllowed' | 'storageFull' | 'permissionDenied' | 'notFound' | 'readOnly' | 'exists' | 'other';
  /** Error de carpetas con el motivo ya en español en `message`. */
  export class FolderError extends Error { constructor(readonly kind: FolderErrorKind, message: string) }
  export interface FolderEntry { name: string; kind: 'dir' | 'file' }
  export interface FolderListing { path: string; parent: string | null; entries: FolderEntry[] }
  export type PlaceKind = 'home' | 'desktop' | 'documents' | 'downloads' | 'music' | 'volume';
  export interface Place { kind: PlaceKind; name: string; path: string }
  export interface FolderPort {
    places(): Promise<Place[]>;
    list(path: string): Promise<FolderListing>;       // rechaza con FolderError
    makeDir(parent: string, name: string): Promise<string>; // ruta creada; rechaza con FolderError
    exists(path: string): Promise<boolean>;
    join(dir: string, name: string): string;
  }
  ```
- Produces, en `src/ui/save/saveTypes.ts`:
  ```ts
  export type SaveFormat = 'song' | 'wav' | 'mp3' | 'pack';
  export type SampleRate = 44100 | 48000;
  export const SAVE_EXTENSIONS: Record<SaveFormat, string> = { song: 'pulso8', wav: 'wav', mp3: 'mp3', pack: 'pulso8pack' };
  /** Para recordar la última carpeta: canción y paquete aparte, WAV y MP3 juntos. */
  export type FolderMemory = 'song' | 'audio' | 'pack';
  export interface SaveTarget {
    format: SaveFormat;
    fileName: string;        // con extensión, ya limpio
    path: string | null;     // ruta absoluta en escritorio; null en web (se descarga)
    sampleRate: SampleRate;  // solo cuenta en wav y mp3
  }
  export interface SaveRequest {
    formats: readonly SaveFormat[];
    initial: SaveFormat;
    names: Partial<Record<SaveFormat, string>>; // nombre propuesto sin extensión
    audioDisabled: boolean;                      // patrón mudo: WAV y MP3 no se pueden guardar
    perform(target: SaveTarget, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<void>;
  }
  export type AskSave = (request: SaveRequest) => Promise<SaveTarget | null>;
  ```

- [ ] **Step 1:** Crear los dos archivos con exactamente estos tipos y `FolderError` (asigna `name = 'FolderError'`), y añadir `exists: 'ya hay algo con ese nombre en esa carpeta'` a `es.file.writeErrors`.
- [ ] **Step 2:** `pnpm exec tsc --noEmit` → sin errores.
- [ ] **Step 3:** Commit `feat: contratos de la ventana de guardado`, PR, unir.

---

### Task 1: Nativo — listar, crear carpetas y guardar en cualquier ruta

**Files:**
- Create: `src-tauri/src/folders.rs` (funciones puras + pruebas)
- Modify: `src-tauri/src/lib.rs` (comandos `places`, `list_dir`, `make_dir`, `file_exists`; `save_file` sin alcance)
- Modify: `src-tauri/src/save.rs` (`SaveError::exists()`, regla de extensiones)
- Modify: `src-tauri/capabilities/default.json` (quitar `dialog:allow-save`)
- Create: `src-tauri/Info.plist` (textos de privacidad)
- Create: `src/platform/tauriFolders.ts`, Test: `src/platform/tauriFolders.test.ts`
- Modify: `src/platform/tauri.ts` (exportar `writeFileAt`)

**Interfaces:**
- Consumes: `FolderPort`, `FolderError`, `FolderErrorKind`, `Place` de Tarea 0; `describeError` de `tauri.ts`.
- Produces:
  - Rust: `folders::list_dir(path: &Path) -> Result<Listing, SaveError>`, `folders::make_dir(parent: &Path, name: &str) -> Result<PathBuf, SaveError>`, `folders::places(home, desktop, documents, downloads, music: Option<PathBuf>) -> Vec<Place>`, `save::allowed_extension(path: &Path) -> bool`.
  - Comandos: `places() -> Vec<{kind,name,path}>`, `list_dir(path: String) -> {path, parent, entries:[{name,kind}]}`, `make_dir(parent: String, name: String) -> String`, `file_exists(path: String) -> bool`. Errores como `SaveError { kind, message }`.
  - TS: `createTauriFolders(): FolderPort` en `src/platform/tauriFolders.ts`; `writeFileAt(path: string, bytes: Uint8Array): Promise<void>` exportada de `src/platform/tauri.ts` (es el `writeBytes` de hoy).

- [ ] **Step 1: Pruebas de Rust en `folders.rs`** (carpeta temporal como `Folder` de `save.rs`):
  - `lista_carpetas_primero_y_por_nombre`: con `b.wav`, `A/`, `a.pulso8`, `c/` → entries `[A dir, c dir, a.pulso8 file, b.wav file]` (orden sin mayúsculas).
  - `oculta_lo_que_empieza_por_punto`: `.oculto/`, `.DS_Store` no aparecen.
  - `enlace_a_carpeta_cuenta_como_carpeta` (solo unix).
  - `parent_de_la_raiz_es_none`: `list_dir("/")` → `parent == None`.
  - `carpeta_que_no_existe_da_not_found`: `kind == "notFound"`.
  - `make_dir_crea_y_devuelve_la_ruta`; `make_dir_si_ya_existe_da_exists`; `make_dir_rechaza_separadores`: `"a/b"`, `".."`, `"."`, `""` → `kind == "notAllowed"`.
  - En `save.rs`: `solo_extensiones_permitidas`: `x.pulso8`, `x.PULSO8PACK`, `x.wav`, `x.Mp3` sí; `x.sh`, `x`, `x.wav.command` no.
  - `file_exists_no_distingue_mayusculas_si_el_disco_no_lo_hace` (solo macOS): crea `aventura.WAV`, `Path::new(".../Aventura.wav").exists()` → `true`.
- [ ] **Step 2:** `cargo test -p pulso8-studio` → fallan (no existen).
- [ ] **Step 3:** Implementar `folders.rs` y `allowed_extension`. `list_dir` usa `fs::read_dir` + `metadata` (sigue enlaces); un error de un elemento suelto lo salta, un error al abrir la carpeta se describe con `describe` de `save.rs` (hazla `pub(crate)`). `places`: nombres «Inicio», «Escritorio», «Documentos», «Descargas», «Música»; discos: macOS `/Volumes/*` con su nombre; Windows las letras `A:\`–`Z:\` que existen; Linux `/` como «Equipo». Solo los que existen.
- [ ] **Step 4:** `cargo test -p pulso8-studio` → pasan.
- [ ] **Step 5:** Comandos en `lib.rs` con `spawn_blocking` como `save_file`; rutas de `app.path()` (`home_dir`, `desktop_dir`, `document_dir`, `download_dir`, `audio_dir`). `save_file`: `save_checked(&path, &bytes, save::allowed_extension)` en lugar del alcance. Quitar `dialog:allow-save` de las capacidades. `Info.plist` con `NSDocumentsFolderUsageDescription`, `NSDesktopFolderUsageDescription`, `NSDownloadsFolderUsageDescription`, `NSRemovableVolumesUsageDescription`, `NSNetworkVolumesUsageDescription` = «Para guardar tus canciones y audios donde elijas.»
- [ ] **Step 6: Pruebas TS `tauriFolders.test.ts`** (mock de `invoke` como en `tauri.test.ts`):
  - `list pide list_dir y devuelve la lista tal cual`.
  - `un SaveError se vuelve FolderError con su kind y el texto en español`: invoke rechaza `{kind:'permissionDenied', message:''}` → `FolderError`, `kind === 'permissionDenied'`, `message === es.file.writeErrors.permissionDenied`.
  - `join usa el separador de la ruta`: `join('/a/b', 'c.wav') === '/a/b/c.wav'`; `join('C:\\x', 'c.wav') === 'C:\\x\\c.wav'`; `join('/', 'c.wav') === '/c.wav'`.
  - `exists pide file_exists`.
- [ ] **Step 7:** Implementar `createTauriFolders` y exportar `writeFileAt`. `pnpm test` y `cargo clippy --workspace --all-targets -- -D warnings` → verde.
- [ ] **Step 8:** `pnpm tauri build --bundles app` compila (no hace falta abrirla). Commit `feat: la app lista carpetas y guarda en cualquier ruta`, PR.

---

### Task 2: MP3 en la exportación

**Files:**
- Create: `src/audio/mp3.ts`, Test: `src/audio/mp3.test.ts`
- Modify: `src/audio/exportRun.ts`, `src/audio/exportRun.test.ts`
- Modify: `src/platform/files.ts` (`MP3_EXTENSION`, `BINARY_TYPES.mp3`, `exportFileName`)
- Modify: `src/i18n/es.ts` (`export.mp3Description: 'Audio MP3'`), `package.json`, `pnpm-lock.yaml`, `THIRD-PARTY-NOTICES.md`

**Interfaces:**
- Produces:
  - `encodeMp3(input: { left: Float32Array; right: Float32Array; sampleRate: number }): Promise<Uint8Array>` en `src/audio/mp3.ts` (carga el codificador con `import()` dinámico).
  - `ExportRequest` gana `format: 'wav' | 'mp3'`; `runExport` entrega los bytes de ese formato con el mismo mensaje `done` (`wav` se renombra a `bytes`: `{ type: 'done'; bytes: ArrayBuffer }`; ajustar `exportClient.ts` en consecuencia).
  - `exportFileName(title: string, pattern: string, format: 'wav' | 'mp3' = 'wav'): string`.
  - `BINARY_TYPES.mp3 = { mime: 'audio/mpeg', description: es.export.mp3Description }`.

- [ ] **Step 1: Elegir la biblioteca.** Comprobar en npm y su repositorio: licencia (LGPL‑3.0 o más permisiva), que exporta ESM o se puede importar con Vite, y que funciona dentro de un Worker de módulo (sin `window`). Candidatos: `@breezystack/lamejs`, `lamejs`. Anotar la elegida y su licencia en `THIRD-PARTY-NOTICES.md`.
- [ ] **Step 2: Pruebas `mp3.test.ts`:**
  - `empieza con una cabecera MP3 válida`: un seno de 440 Hz de 1 s a 44 100 Hz → los bytes empiezan por `ID3` o por sincronía `0xFF 0xE?` (11 bits a 1).
  - `192 kbps: el tamaño es el esperado`: 1 s → entre 23 000 y 26 000 bytes.
  - `48 kHz también`: 1 s a 48 000 → cabecera válida con índice de frecuencia de 48 kHz.
  - `no está mudo`: no todos los bytes de datos tras la cabecera son iguales.
  - `silencio total no falla`.
- [ ] **Step 3:** `pnpm exec vitest run src/audio/mp3.test.ts` → falla.
- [ ] **Step 4:** Implementar `encodeMp3` (Float32 → Int16 con recorte, bloques de 1152 muestras, `flush` al final).
- [ ] **Step 5:** Pruebas en `exportRun.test.ts`: `format mp3 entrega un MP3` (cabecera como arriba) y `format wav sigue entregando el WAV de siempre` (empieza por `RIFF`, lleva `smpl`).
- [ ] **Step 6:** Implementar en `runExport` y ajustar `exportClient.ts`, `ExportDialog.tsx` (pasa `format: 'wav'`, nada más: lo sustituye la Tarea 4) y sus pruebas.
- [ ] **Step 7:** `pnpm test` → verde. `pnpm build` → el codificador va en un trozo aparte (comprobar en `dist/assets` que no está en el principal).
- [ ] **Step 8:** Commit `feat: exportar en MP3`, PR.

---

### Task 3: La ventana de guardado

**Files:**
- Create: `src/ui/save/saveUi.ts` (estado y `ask`), `src/ui/save/SaveWindow.tsx`, `src/ui/save/FolderBrowser.tsx`, `src/ui/save/fileNames.ts`, `src/ui/save/lastFolders.ts`
- Test: `src/ui/save/saveUi.test.ts`, `src/ui/save/SaveWindow.test.tsx`, `src/ui/save/fileNames.test.ts`, `src/ui/save/lastFolders.test.ts`
- Modify: `src/i18n/es.ts` (nuevo bloque `save`)

**Interfaces:**
- Consumes: todo lo de Tarea 0; `safeFileName` de `src/platform/files.ts`; `Button`, `Segmented`, `TextField` de `src/ui/components`.
- Produces:
  - `saveUi.ask: AskSave` y `saveUi.setFolders(port: FolderPort | null): void` en `src/ui/save/saveUi.ts` (store zustand como `fileUi`; una petición nueva cancela la anterior con `null`).
  - `<SaveWindow />` sin props, para montarlo en `App.tsx` junto a `<UnsavedDialog />`.
  - `finalFileName(typed: string, format: SaveFormat): string` en `fileNames.ts`.
  - `lastFolders.get(memory: FolderMemory): Promise<string | null>`, `lastFolders.set(memory, path): Promise<void>` (IndexedDB, clave `pulso8:carpetas`).
  - `memoryOf(format: SaveFormat): FolderMemory` (wav y mp3 → `audio`).

Textos `es.save` (exactos donde el diseño los fija): `title: 'Guardar'`, `name: 'Nombre'`, `format: 'Formato'`, `formats: { song: 'Canción', wav: 'WAV', mp3: 'MP3', pack: 'Paquete' }`, `rate: 'Frecuencia de muestreo'`, `wavHint: 'Con el loop marcado, para tu motor de juego.'`, `mp3Hint: 'El MP3 añade un silencio muy corto al principio: para el loop de un juego, mejor WAV.'`, `places: 'Lugares'`, `newFolder: 'Nueva carpeta'`, `newFolderName: 'Nombre de la carpeta'`, `loading: 'Cargando…'`, `empty: 'Esta carpeta está vacía.'`, `web: 'Se guardará en la carpeta de descargas del navegador.'`, `replace: (name, folder) => \`Ya existe «${name}» en ${folder}. ¿Reemplazarlo?\``, `replaceButton: 'Reemplazar'`, `noPermission: 'Pulso8 no tiene permiso para ver esta carpeta. Puedes darlo en Ajustes del Sistema › Privacidad y seguridad › Archivos y carpetas.'`, `up: 'Subir una carpeta'`, `cancel: 'Cancelar'`, `save: 'Guardar'`, `progress: 'Progreso'`.

- [ ] **Step 1: Pruebas `fileNames.test.ts`:**
  - `añade la extensión del formato`: `finalFileName('Aventura', 'wav') === 'Aventura.wav'`.
  - `no la repite`: `finalFileName('Aventura.wav', 'wav') === 'Aventura.wav'`; `finalFileName('Aventura.WAV', 'wav') === 'Aventura.wav'`.
  - `cambia una extensión conocida por la del formato`: `finalFileName('Aventura.wav', 'mp3') === 'Aventura.mp3'`; `finalFileName('Aventura.pulso8', 'wav') === 'Aventura.wav'`.
  - `deja las desconocidas como parte del nombre`: `finalFileName('v1.2', 'wav') === 'v1.2.wav'`.
  - `limpia como safeFileName`: `finalFileName('a/b', 'song') === 'a-b.pulso8'`; `finalFileName('', 'song') === 'Sin título.pulso8'`.
- [ ] **Step 2: Pruebas `lastFolders.test.ts`** con un `KeyValue` falso (el de `autosave.ts`): guarda y lee por memoria; `memoryOf('mp3') === 'audio'`; un valor dañado devuelve `null`.
- [ ] **Step 3: Pruebas `SaveWindow.test.tsx`** con un `FolderPort` falso en memoria (árbol `/Users/r/{Documents,Music/Pulso8/{Aventura.wav}}`, `places` = Inicio, Documentos, Música) y `perform` espía:
  - `abre con el formato inicial y el nombre propuesto`: `initial: 'wav'`, `names.wav: 'Aventura - Aventura'` → radio WAV marcado, campo con ese texto, sufijo `.wav`.
  - `cambiar de formato cambia el nombre propuesto y el sufijo`.
  - `solo enseña los formatos pedidos`: `formats: ['song']` → no hay radiogroup de formato.
  - `audioDisabled desactiva Guardar con WAV o MP3 y enseña es.export.nothing`.
  - `empieza en la última carpeta de su tipo; si no hay, en Documentos (canción/paquete) o Música (audio); si ya no existe, en Inicio`.
  - `navegar: Intro en una carpeta entra; Retroceso sube; los archivos salen atenuados (aria-disabled) y al pulsar uno del mismo formato su nombre pasa al campo`.
  - `una lista que llega tarde no pisa a la actual` (Review Focus 1): `list('/A')` se resuelve después de `list('/B')` → se ve `/B`.
  - `Nueva carpeta crea y entra`; `si ya existe, el error sale en la ventana`.
  - `si existe, pregunta antes de reemplazar` (usa `exists`, no la lista; Review Focus 5): `exists` → `true` → aparece `es.save.replace('Aventura.wav', 'Pulso8')`; Cancelar no llama a `perform`; Reemplazar sí.
  - `Guardar llama a perform con el destino`: `{ format: 'wav', fileName: 'Aventura.wav', path: '/Users/r/Music/Pulso8/Aventura.wav', sampleRate: 44100 }`; al resolver, `ask` devuelve ese destino, la ventana se cierra y se recuerda la carpeta.
  - `el progreso se ve en la barra mientras perform avisa`.
  - `si perform falla, el mensaje sale dentro y la ventana sigue abierta con el nombre` (Review Focus 3).
  - `una carpeta sin permiso enseña es.save.noPermission`.
  - `Cancelar o Escape durante perform aborta la señal y ask devuelve null`.
  - `sin FolderPort (web): no hay lugares ni lista; dice es.save.web; path es null`.
  - `pasa axe` (como `UnsavedDialog.test.tsx` si ya lo usa; si no, roles y nombres: `dialog` con nombre, `listbox` con nombre, `radiogroup` con nombre).
- [ ] **Step 4:** `pnpm exec vitest run src/ui/save` → fallan.
- [ ] **Step 5:** Implementar. `<dialog>` como `UnsavedDialog`; lista y lugares como `listbox` con flechas; ruta como migas de botones; Cmd+↑ también sube; Intro en Nombre guarda. Ancho ~44rem, alto de lista ~20rem, tokens del tema.
- [ ] **Step 6:** `pnpm test` → verde. Commit `feat: ventana de guardado de Pulso8`, PR. (Aún no se usa en la app: eso es la Tarea 4.)

---

### Task 4: Unir las piezas

Después de unir las Tareas 1–3 en `main`.

**Files:**
- Modify: `src/platform/files.ts` (`FilePort`: quitar `saveBinary` y `binaryNeedsGesture`; `save(text, name, handle)` solo escribe en un `handle` existente; nuevo `writeTarget`), `src/platform/tauri.ts`, `src/platform/web.ts` y sus pruebas
- Modify: `src/song/session.ts` (+ pruebas), `src/ui/appSession.ts`, `src/ui/App.tsx`, `src/ui/TopBar.tsx`, `src/ui/packActions.ts`, `src/ui/ExportPackForm.tsx` (+ pruebas)
- Create: `src/ui/save/performers.ts` (+ prueba)
- Delete: `src/ui/ExportDialog.tsx`, `src/ui/ExportDialog.test.tsx`
- Modify e2e: `e2e/support.ts` (helper `saveWith(page, { format, name })`), `primer-loop.spec.ts`, `accesibilidad.spec.ts`, `transporte.spec.ts`, `creador.spec.ts`; Create: `e2e/guardar.spec.ts`
- Modify: `README.md` (guardar y exportar, MP3)

**Interfaces:**
- Consumes: `saveUi.ask`, `saveUi.setFolders`, `<SaveWindow />` (Tarea 3); `createTauriFolders`, `writeFileAt` (Tarea 1); `ExportRequest.format`, `exportFileName(…, format)`, `BINARY_TYPES.mp3` (Tarea 2).
- Produces:
  - `FilePort.writeTarget(target: SaveTarget, bytes: Uint8Array, mime: string): Promise<unknown>` → devuelve el `handle` para Cmd+S: en escritorio la ruta (`writeFileAt`), en web `DOWNLOAD` (descarga con `target.fileName`).
  - `Host.folders: FolderPort | null` (escritorio `createTauriFolders()`, web `null`); `attachHost` llama a `saveUi.setFolders`.
  - `SessionDeps.askSave: AskSave`; `session.save()` / `saveAs()` sin cambios de firma.
  - `performers.ts`, los dos con la forma de `SaveRequest['perform']`: `songPerformer(text: string, files: FilePort, onWritten: (handle: unknown) => void)` (escribe con `writeTarget` y pasa el `handle` a la sesión) y `audioPerformer(plan: ExportPlan, files: FilePort)` (corre `startExport` con `format` y `sampleRate`, avisa del progreso, y con `signal` llama a `job.cancel()` sin escribir nada).

- [ ] **Step 1: Pruebas de `session.test.ts`:**
  - `Cmd+S con archivo escribe sin preguntar` (no llama a `askSave`).
  - `Cmd+S sin archivo y Guardar como ofrecen canción, WAV y MP3` (`formats` = `['song','wav','mp3']`, `initial: 'song'`).
  - `guardar desde la pregunta de cambios ofrece solo canción` (`requestClose`, `newSong`, `open` con cambios → `formats: ['song']`).
  - `guardar la canción quita el punto y recuerda el archivo`: el siguiente Cmd+S escribe en `target.path`.
  - `guardar un WAV o MP3 no quita el punto ni cambia el archivo`.
  - `cancelar la ventana deja todo igual`.
- [ ] **Step 2:** Implementar. `session` arma la `SaveRequest` (nombres con `songFileName`/`exportFileName` sin extensión; `audioDisabled` según `prepareExport`), y según `target.format` sabe si fue la canción.
- [ ] **Step 3: Prueba de `performers.test.ts`:** `abortar la señal cancela el trabajo y no escribe` (Review Focus 4) y `el progreso llega a onProgress`.
- [ ] **Step 4:** Botón **Exportar** abre `saveUi.ask` con `initial` = último audio usado (`'wav'` la primera vez; recordarlo en `lastFolders` con la clave `pulso8:ultimo-audio`). **Guardar paquete…** usa `formats: ['pack']`. Montar `<SaveWindow />`. Borrar `ExportDialog`. Quitar `save` de `@tauri-apps/plugin-dialog` en `tauri.ts`; quitar `showSaveFilePicker` de `web.ts` (las canciones abiertas con `showOpenFilePicker` siguen escribiendo en su `FileHandle`).
- [ ] **Step 5:** `pnpm test` → verde.
- [ ] **Step 6: e2e.** `saveWith` abre la ventana (menú o Exportar), elige formato, escribe el nombre y pulsa Guardar dentro de un `download()`. Ajustar los specs existentes. `guardar.spec.ts`: guarda la canción (`.pulso8` que `parseSong` acepta), un WAV (RIFF + `smpl`, no mudo como hoy) y un MP3 (cabecera válida, tamaño de 192 kbps), y axe de la ventana abierta, en Chromium y WebKit.
- [ ] **Step 7:** `pnpm e2e` → verde. `cargo test --workspace`, `cargo clippy --workspace --all-targets -- -D warnings` → verde.
- [ ] **Step 8: Comprobación a mano en escritorio, en silencio:** `pnpm tauri dev`; Guardar como → Documentos → Nueva carpeta «Prueba» → guardar canción, WAV y MP3; comprobar los tres archivos con `ls -l` y `file`; reemplazar uno (pregunta); Cmd+S sin ventana. Sin reproducir audio.
- [ ] **Step 9:** README: Guardar como y Exportar con canción, WAV y MP3; la ventana propia; el aviso de privacidad de macOS. Commit `feat: guardar con la ventana de Pulso8`, PR.
