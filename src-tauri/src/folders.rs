//! Lo que la ventana de guardado necesita del disco: listar carpetas, crear una y los sitios de
//! siempre (Inicio, Escritorio, discos...).

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::save::{SaveError, describe};

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Entry {
    pub name: String,
    pub kind: &'static str,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Listing {
    pub path: String,
    /// La carpeta de arriba; `None` en la raíz.
    pub parent: Option<String>,
    pub entries: Vec<Entry>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Place {
    pub kind: &'static str,
    pub name: String,
    pub path: String,
}

/// Carpetas que macOS trata como un solo archivo (paquetes): se enseñan como archivos, sin entrar.
const PACKAGE_EXTENSIONS: [&str; 9] = [
    "app",
    "band",
    "logicx",
    "bundle",
    "framework",
    "plugin",
    "pkg",
    "photoslibrary",
    "musiclibrary",
];

fn is_package(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| PACKAGE_EXTENSIONS.iter().any(|p| e.eq_ignore_ascii_case(p)))
}

/// Las carpetas primero y luego los archivos, por nombre sin mayúsculas; sin lo oculto (`.algo`).
/// Un enlace cuenta como lo que hay al otro lado; un elemento que no se puede leer se salta.
pub fn list_dir(path: &Path) -> Result<Listing, SaveError> {
    let mut entries: Vec<Entry> = fs::read_dir(path)
        .map_err(|e| describe(&e))?
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                return None;
            }
            let meta = fs::metadata(entry.path()).ok()?;
            Some(Entry {
                name,
                kind: if meta.is_dir() && !is_package(&entry.path()) {
                    "dir"
                } else {
                    "file"
                },
            })
        })
        .collect();
    entries.sort_by_cached_key(|e| (e.kind != "dir", e.name.to_lowercase()));
    Ok(Listing {
        path: path.to_string_lossy().into_owned(),
        parent: path.parent().map(|p| p.to_string_lossy().into_owned()),
        entries,
    })
}

/// Crea la carpeta `name` dentro de `parent`. El nombre no puede ser una ruta.
pub fn make_dir(parent: &Path, name: &str) -> Result<PathBuf, SaveError> {
    let invalid =
        name.is_empty() || name == "." || name == ".." || name.contains(['/', '\\', '\0']);
    if invalid || !parent.is_absolute() {
        return Err(SaveError::not_allowed());
    }
    let path = parent.join(name);
    fs::create_dir(&path).map_err(|e| match e.kind() {
        io::ErrorKind::AlreadyExists => SaveError::exists(),
        _ => describe(&e),
    })?;
    Ok(path)
}

fn place(kind: &'static str, name: &str, path: Option<PathBuf>) -> Option<Place> {
    let path = path.filter(|p| p.is_dir())?;
    Some(Place {
        kind,
        name: name.to_owned(),
        path: path.to_string_lossy().into_owned(),
    })
}

/// Los sitios de siempre y los discos; solo los que existen.
pub fn places(
    home: Option<PathBuf>,
    desktop: Option<PathBuf>,
    documents: Option<PathBuf>,
    downloads: Option<PathBuf>,
    music: Option<PathBuf>,
) -> Vec<Place> {
    [
        place("home", "Inicio", home),
        place("desktop", "Escritorio", desktop),
        place("documents", "Documentos", documents),
        place("downloads", "Descargas", downloads),
        place("music", "Música", music),
    ]
    .into_iter()
    .flatten()
    .chain(volumes())
    .collect()
}

#[cfg(target_os = "macos")]
fn volumes() -> Vec<Place> {
    volumes_in(Path::new("/Volumes"))
}

/// Los discos montados dentro de `root`, sin los ocultos (`.timemachine`...).
#[cfg(target_os = "macos")]
fn volumes_in(root: &Path) -> Vec<Place> {
    let Ok(read) = fs::read_dir(root) else {
        return Vec::new();
    };
    let mut volumes: Vec<Place> = read
        .filter_map(|e| {
            let e = e.ok()?;
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                return None;
            }
            place("volume", &name, Some(e.path()))
        })
        .collect();
    volumes.sort_by_cached_key(|p| p.name.to_lowercase());
    volumes
}

#[cfg(windows)]
fn volumes() -> Vec<Place> {
    ('A'..='Z')
        .filter_map(|letter| {
            let root = format!("{letter}:\\");
            place("volume", &root, Some(PathBuf::from(&root)))
        })
        .collect()
}

#[cfg(not(any(target_os = "macos", windows)))]
fn volumes() -> Vec<Place> {
    place("volume", "Equipo", Some(PathBuf::from("/")))
        .into_iter()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    /// Una carpeta nueva y vacía para cada prueba, que se borra al terminar.
    struct Folder(PathBuf);

    impl std::ops::Deref for Folder {
        type Target = Path;
        fn deref(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn folder() -> Folder {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!(
            "chipgrid-folders-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Folder(dir)
    }

    fn listed(dir: &Path) -> Vec<(String, &'static str)> {
        list_dir(dir)
            .unwrap()
            .entries
            .into_iter()
            .map(|e| (e.name, e.kind))
            .collect()
    }

    #[test]
    fn lista_carpetas_primero_y_por_nombre() {
        let dir = folder();
        fs::write(dir.join("b.wav"), b"x").unwrap();
        fs::create_dir(dir.join("A")).unwrap();
        fs::write(dir.join("a.chipgrid"), b"x").unwrap();
        fs::create_dir(dir.join("c")).unwrap();
        assert_eq!(
            listed(&dir),
            vec![
                ("A".into(), "dir"),
                ("c".into(), "dir"),
                ("a.chipgrid".into(), "file"),
                ("b.wav".into(), "file"),
            ]
        );
    }

    #[test]
    fn oculta_lo_que_empieza_por_punto() {
        let dir = folder();
        fs::create_dir(dir.join(".oculto")).unwrap();
        fs::write(dir.join(".DS_Store"), b"x").unwrap();
        fs::write(dir.join("visible.wav"), b"x").unwrap();
        assert_eq!(listed(&dir), vec![("visible.wav".into(), "file")]);
    }

    #[cfg(unix)]
    #[test]
    fn enlace_a_carpeta_cuenta_como_carpeta() {
        let dir = folder();
        fs::create_dir(dir.join("real")).unwrap();
        std::os::unix::fs::symlink(dir.join("real"), dir.join("enlace")).unwrap();
        assert_eq!(
            listed(&dir),
            vec![("enlace".into(), "dir"), ("real".into(), "dir")]
        );
    }

    #[test]
    fn los_paquetes_de_macos_se_listan_como_archivos() {
        let dir = folder();
        for name in ["ChipGRID.app", "Canción.band", "Mix.LOGICX", "Plug.plugin", "Mac.pkg"] {
            fs::create_dir(dir.join(name)).unwrap();
        }
        fs::create_dir(dir.join("Carpeta")).unwrap();
        fs::create_dir(dir.join("app")).unwrap();
        let kinds = listed(&dir);
        assert!(kinds.contains(&("Carpeta".into(), "dir")));
        assert!(kinds.contains(&("app".into(), "dir")));
        for name in ["ChipGRID.app", "Canción.band", "Mix.LOGICX", "Plug.plugin", "Mac.pkg"] {
            assert!(kinds.contains(&(name.into(), "file")), "{name}");
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn los_discos_ocultos_no_son_lugares() {
        let dir = folder();
        fs::create_dir(dir.join(".timemachine")).unwrap();
        fs::create_dir(dir.join("Disco")).unwrap();
        let names: Vec<String> = volumes_in(&dir).into_iter().map(|p| p.name).collect();
        assert_eq!(names, vec!["Disco"]);
    }

    #[cfg(unix)]
    #[test]
    fn parent_de_la_raiz_es_none() {
        assert_eq!(list_dir(Path::new("/")).unwrap().parent, None);
    }

    #[test]
    fn parent_de_una_carpeta_es_la_de_arriba() {
        let dir = folder();
        fs::create_dir(dir.join("a")).unwrap();
        let listing = list_dir(&dir.join("a")).unwrap();
        assert_eq!(listing.parent, Some(dir.to_string_lossy().into_owned()));
    }

    #[test]
    fn carpeta_que_no_existe_da_not_found() {
        let dir = folder();
        assert_eq!(list_dir(&dir.join("nada")).unwrap_err().kind, "notFound");
    }

    #[test]
    fn make_dir_crea_y_devuelve_la_ruta() {
        let dir = folder();
        let path = make_dir(&dir, "Nueva").unwrap();
        assert_eq!(path, dir.join("Nueva"));
        assert!(path.is_dir());
    }

    #[test]
    fn make_dir_si_ya_existe_da_exists() {
        let dir = folder();
        fs::create_dir(dir.join("Nueva")).unwrap();
        assert_eq!(make_dir(&dir, "Nueva").unwrap_err().kind, "exists");
    }

    #[test]
    fn make_dir_rechaza_separadores() {
        let dir = folder();
        for name in ["a/b", "a\\b", "..", ".", ""] {
            assert_eq!(
                make_dir(&dir, name).unwrap_err().kind,
                "notAllowed",
                "{name:?}"
            );
        }
        assert_eq!(names_in(&dir), 0);
    }

    fn names_in(dir: &Path) -> usize {
        fs::read_dir(dir).unwrap().count()
    }

    #[test]
    fn places_solo_incluye_los_que_existen() {
        let dir = folder();
        let found = places(
            Some(dir.to_path_buf()),
            Some(dir.join("no-existe")),
            None,
            None,
            None,
        );
        assert_eq!(found[0].kind, "home");
        assert_eq!(found[0].name, "Inicio");
        assert!(!found.iter().any(|p| p.kind == "desktop"));
    }
}
