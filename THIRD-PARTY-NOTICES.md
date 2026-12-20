# Avisos de terceros

ChipGRID se distribuye con la licencia GNU AGPL v3 o posterior (`AGPL-3.0-or-later`, ver `LICENSE`). La web y la aplicación de escritorio incluyen el código de estas dependencias, cada una con su propia licencia. El motor de audio (`crates/engine` y `crates/engine-wasm`) no tiene dependencias externas.

## Web y aplicación (JavaScript y CSS)

| Dependencia | Licencia |
|---|---|
| React, React DOM y scheduler | MIT |
| Zustand | MIT |
| Immer | MIT |
| Motion (`motion`, `framer-motion`, `motion-dom`, `motion-utils`) | MIT |
| Tailwind CSS (la base de estilos que acaba en el CSS generado) | MIT |
| lucide-react | ISC |
| idb-keyval | Apache-2.0 |
| `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs` | Apache-2.0 OR MIT |
| `@breezystack/lamejs` (codificador MP3, port de LAME; se carga aparte, solo al exportar en MP3) | LGPL-3.0 |
| `wasm-media-encoders` (codificador Ogg Vorbis en WebAssembly, https://github.com/arseneyr/wasm-media-encoders; se carga aparte, solo al exportar en OGG) | MIT |
| libvorbis y libogg (compiladas dentro del WASM de `wasm-media-encoders`; https://xiph.org/vorbis/ y https://xiph.org/ogg/) | BSD-3-Clause |

## Tipografía

| Fuente | Licencia |
|---|---|
| Atkinson Hyperlegible Next (vía `@fontsource-variable/atkinson-hyperlegible-next`), Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors | SIL Open Font License 1.1 |

El texto completo de la licencia está en `public/licenses/atkinson-hyperlegible-next-OFL-1.1.txt` y se copia junto a la fuente en la web (`dist/licenses/`) y en la aplicación.

## Codificador MP3

`@breezystack/lamejs` es un port a JavaScript de LAME (https://lame.sourceforge.io/), publicado bajo la LGPL-3.0. Se carga como un módulo aparte, solo al exportar en MP3, y se puede sustituir por otra versión del mismo paquete: el código fuente completo de ChipGRID está publicado con la AGPL. Los textos de las licencias están en `public/licenses/LGPL-3.0.txt` y `public/licenses/GPL-3.0.txt` (la LGPL-3.0 se apoya en la GPL-3.0) y se copian junto a la fuente en la web (`dist/licenses/`) y en la aplicación.

## Aplicación de escritorio (Rust)

| Dependencia | Licencia |
|---|---|
| Tauri (`tauri`, `tao`, `wry`, `tauri-plugin-dialog`, `tauri-plugin-fs` y sus crates) | Apache-2.0 OR MIT |
| objc2 y sus crates de Apple | Zlib OR Apache-2.0 OR MIT |
| serde, serde_json, percent-encoding y la mayoría del resto | MIT, Apache-2.0 o las dos |
| ICU4X (`icu_*`, `zerovec`, `yoke`, `zerofrom`, `zerotrie`, `tinystr`, `litemap`, `writeable`, `potential_utf`), `unicode-ident` | Unicode-3.0 (algunas también MIT o Apache-2.0) |
| `brotli`, `brotli-decompressor`, `alloc-no-stdlib`, `alloc-stdlib` | BSD-3-Clause (con MIT en algunas) |
| `foldhash` | Zlib |
| `adler2`, `miniz_oxide`, `raw-window-handle` | a elegir entre varias, entre ellas MIT |
| `option-ext`, `cssparser`, `selectors`, `dtoa-short` (dependencias de Tauri) | MPL-2.0 |

Las crates con MPL-2.0 se usan sin modificar; su código fuente está publicado en crates.io. La lista completa, con la licencia de cada crate, sale con:

```sh
cargo tree -e normal -p chipgrid-studio -p chipgrid-engine-wasm --prefix none --format "{p} {l}"
```
