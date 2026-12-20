<div align="center">

<img src="docs/assets/logo.svg" alt="Logo de ChipGRID" width="96" height="96">

# ChipGRID

ChipGRID — Game-audio Retro Instrument Designer (formerly Pulso8)

**Un estudio de música de 8 bits para quienes crean juegos retro.**

Compón con patrones y un piano roll, impulsado por un motor de sonido real estilo NES.<br>
Exporta loops WAV sin cortes, listos para Unity, Godot o la web.

[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0--or--later-6ee7b7.svg)](LICENSE)
![Engine: Rust](https://img.shields.io/badge/engine-Rust%20%2B%20WebAssembly-5bb8f0.svg)
![App: Tauri 2](https://img.shields.io/badge/desktop-Tauri%202-c4a1f5.svg)
![Status: early](https://img.shields.io/badge/status-early-fbbf24.svg)

[English](README.md) · **Español**

[Sitio web](https://chipgrid.app/) · [Inicio rápido](#inicio-rápido) · [Paquetes de sonidos](docs/paquetes-de-sonidos.md) · [Reportar un error](https://github.com/RafaelRojasCov/ChipGRID/issues)

<img src="docs/assets/screenshot.webp" alt="La ventana de ChipGRID: cuadrícula de patrones sobre un piano roll" width="900">

</div>

> [!NOTE]
> La app viene en **inglés y español**. Sigue por defecto el idioma del navegador o del sistema; puedes cambiarlo cuando quieras desde **menú (arriba a la izquierda) → Ayuda → Idioma**.

## Por qué ChipGRID

La mayoría de las herramientas chiptune reproducen samples que imitan una consola o exponen cada registro de un chip. ChipGRID está en el punto medio: su propio motor de audio modela el chip de sonido de la NES (2A03), así que suena como el hardware, mientras la interfaz se centra en escribir música, no en registros.

- **Un modelo real del chip**, no samples: dos canales de pulso, triángulo, ruido y DPCM, con secuencias de envolvente a 60 Hz.
- **Pensado para juegos**: exporta un loop con el punto de loop marcado en el WAV (chunk `smpl`) y unido sin clic.
- **Funciona en todas partes**: la misma app corre en el navegador y como app de escritorio.
- **Sonidos compartibles**: los paquetes de sonidos son datos simples, nunca código.

## Características

- Motor de audio en Rust compilado a WebAssembly, sin dependencias externas.
- Cinco pistas fijas (melodía, armonía, bajo, ruido, samples), con una nota a la vez cada una, como el hardware.
- Patrones de 1 a 16 compases, en 3/4 o 4/4, de 60 a 240 BPM, con ayudas de escala en el piano roll.
- Cuadrícula de pasos y piano roll con velocidad por nota, zoom y edición con mouse o teclado.
- Volumen por pista, aplicado igual al reproducir, previsualizar y exportar.
- Biblioteca de sonidos originales (leads, bajos, arpegios, percusión, efectos) y un **creador de sonidos** para los tuyos.
- Paquetes de sonidos (`.chipgridpack`): se validan al instalar, se guardan y se incrustan en las canciones para que suenen igual sin el paquete. Mira [el formato](docs/paquetes-de-sonidos.md).
- Salida "limpia" o "TV" (menos graves, como una televisión antigua).
- Deshacer y rehacer hasta 200 pasos, autoguardado y archivos de canción `.chipgrid`.
- Exporta como WAV de 16 bits (44,1 o 48 kHz, con punto de loop), MP3 de 192 kbps u OGG Vorbis, del patrón seleccionado o de la canción entera. Para un loop de juego, prefiere WAV: el MP3 agrega un pequeño silencio al inicio.
- Canciones completas: línea de tiempo de patrones (repeticiones, reordenar, reproducir la canción entera) y mezclador con faders por pista y volumen general.
- Un **generador de música** por reglas (botón de varita junto a los patrones): elige un ánimo y una semilla, y bloquea las pistas que quieras conservar; cada resultado es un paso de deshacer.
- App de escritorio para macOS con menú nativo y aviso para guardar al cerrar.
- Interfaz bilingüe (inglés y español), según el idioma del sistema o elegida desde el menú → Ayuda → Idioma.
- Accesible: soporte completo de teclado, foco visible, movimiento reducido, verificado con axe.

### Aún no

- Versiones para Windows y Linux (nunca se han abierto ni escuchado allí).
- Samples propios y un modo libre.
- Instaladores y una versión web alojada.
- Pruebas de escucha en un motor de juegos real.

## Inicio rápido

Requisitos: [Node](https://nodejs.org) 22, [pnpm](https://pnpm.io) 9 y [Rust](https://rustup.rs) estable con el target de WebAssembly.

```sh
rustup target add wasm32-unknown-unknown
git clone https://github.com/RafaelRojasCov/ChipGRID.git
cd ChipGRID
pnpm install
pnpm dev
```

Esto compila el motor y sirve la app en <http://localhost:1420>. Se abre con "Bosque", una canción de demostración: presiona <kbd>Espacio</kbd> para reproducir.

Para la app de escritorio en desarrollo:

```sh
pnpm tauri dev
```

Prueba la canción de ejemplo y el paquete de sonidos de [`examples/`](examples/) con **Abrir** y la biblioteca de sonidos.

## Compilación

```sh
pnpm build                          # web app in dist/
pnpm tauri build --bundles app      # macOS app in target/release/bundle/macos/
```

`pnpm build` compila primero el motor a WebAssembly y revisa los tipos.

## Pruebas

```sh
cargo test --workspace                                      # engine
cargo clippy --workspace --all-targets -- -D warnings
pnpm test                                                   # unit and component tests (Vitest)
pnpm e2e                                                    # Chromium and WebKit (Playwright)
```

Las pruebas end-to-end cubren el flujo completo (abrir, reproducir, hacer un loop, deshacer, guardar, reabrir, exportar con verificación de audio y WAV), el diálogo de guardado, el uso con teclado, la accesibilidad con axe, el foco, el movimiento reducido y el rendimiento del motor. Si faltan navegadores: `pnpm exec playwright install chromium webkit`. Los resultados van a `e2e-results/`.

## Comentarios y soporte

La sección **Ayuda** del menú de arriba a la izquierda ofrece tres opciones: dar una estrella al proyecto en GitHub, enviar comentarios y reportar un problema. Las dos últimas abren un formulario de issue de GitHub prellenado (etiquetas `feedback` o `bug`, más `from-app`) que indica que viene de la app, con la plataforma y la versión del sistema operativo. Nunca incluye datos de tus canciones.

Un popup apunta a estas opciones tras 5 a 10 minutos de uso, como máximo una vez al día. Puedes descartarlo para siempre con "No volver a mostrar"; las opciones siempre siguen disponibles en el menú.

## Atajos de teclado

Usa <kbd>Cmd</kbd> en macOS y <kbd>Ctrl</kbd> en el resto.

| Acción | Teclas |
|---|---|
| Reproducir o pausar | <kbd>Espacio</kbd> |
| Detener y volver al inicio | <kbd>Shift</kbd> + <kbd>Espacio</kbd> |
| Tocar notas con el teclado | Filas <kbd>Z</kbd>–<kbd>M</kbd> y <kbd>Q</kbd>–<kbd>P</kbd> |
| Deshacer / rehacer | <kbd>Cmd</kbd> + <kbd>Z</kbd> / con <kbd>Shift</kbd> |
| Guardar / guardar como | <kbd>Cmd</kbd> + <kbd>S</kbd> / con <kbd>Shift</kbd> |
| Abrir | <kbd>Cmd</kbd> + <kbd>O</kbd> |
| Activar un paso | Clic, o <kbd>Enter</kbd> sobre un paso con foco; arrastra para pintar |
| Piano roll: agregar / mover / borrar una nota | Clic / arrastrar / clic derecho o <kbd>Supr</kbd> |

## Estructura del proyecto

| Ruta | Contenido |
|---|---|
| `crates/engine/` | El motor de sonido: canales del chip, mezcla y filtros, instrumentos, secuenciador. Sin dependencia del navegador ni de Tauri. |
| `crates/engine-wasm/` | Las exportaciones WebAssembly del motor. |
| `public/chipgrid-worklet.js` | El AudioWorklet que ejecuta el motor en el navegador. |
| `src/audio/` | Reproductor, carga del motor, renderizado de loops, codificación WAV, MP3 y OGG, worker de exportación. |
| `src/song/` | Tipos de canción, store de deshacer, compilación hacia el motor, presets, escalas, archivos, autoguardado y paquetes de sonidos. |
| `src/platform/` | Archivos, carpetas y cierre de ventana: `web.ts` para el navegador, `tauri.ts` para escritorio. |
| `src/ui/` | Barra superior, sonidos, cuadrícula de patrones, piano roll, diálogo de guardado, atajos, tema. |
| `src/i18n/` | Todos los textos visibles, en inglés (`en.ts`) y español (`es.ts`). |
| `src-tauri/` | La app de escritorio. |
| `e2e/` | Pruebas end-to-end y mediciones. |
| `examples/` | Un paquete de sonidos de ejemplo y "Aventura", una canción de ejemplo de ocho compases. |
| `docs/` | El sitio web del proyecto y el formato de los paquetes de sonidos. |

## Cómo contribuir

Las contribuciones son bienvenidas: reportes de errores, paquetes de sonidos, trabajo en el motor, traducciones (los textos de la interfaz viven en `src/i18n/`) y pruebas en Windows y Linux.

1. Abre un issue para conversar los cambios grandes antes.
2. Haz un fork, crea una rama y haz tu cambio.
3. Ejecuta las verificaciones de [Pruebas](#pruebas) que correspondan.
4. Abre un pull request hacia `main`.

## Licencia

ChipGRID es software libre bajo la [GNU Affero General Public License v3.0 o posterior](LICENSE) (`AGPL-3.0-or-later`). Copyright © 2026 Los autores de ChipGRID.

Las dependencias y la tipografía tienen sus propias licencias, listadas en [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
