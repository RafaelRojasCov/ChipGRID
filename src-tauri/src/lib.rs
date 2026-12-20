mod folders;
mod info;
#[cfg(target_os = "macos")]
mod menu;
mod opened;
#[cfg(target_os = "macos")]
mod quit;
mod save;

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_fs::FsExt;

use opened::Opened;
use save::SaveError;

/// Evento con la ruta de una canción que el sistema pidió abrir con la aplicación ya en marcha.
const OPEN_EVENT: &str = "open-file";

type Pending = Mutex<Opened>;

/// Permite leer y escribir ese archivo, y lo da como texto a la interfaz.
fn allow(app: &AppHandle, path: &Path) -> Option<String> {
    let text = path.to_str()?.to_owned();
    app.fs_scope().allow_file(path).ok()?;
    Some(text)
}

fn offer(app: &AppHandle, path: PathBuf) {
    let ready = app
        .state::<Pending>()
        .lock()
        .ok()
        .and_then(|mut o| o.offer(path));
    if let Some(text) = ready.as_ref().and_then(|path| allow(app, path)) {
        let _ = app.emit(OPEN_EVENT, text);
    }
}

/// La interfaz ya escucha el evento: devuelve la canción con la que se abrió la aplicación, si hubo.
#[tauri::command]
fn frontend_ready(app: AppHandle, pending: State<'_, Pending>) -> Option<String> {
    let path = pending.lock().ok()?.ready()?;
    allow(&app, &path)
}

/// La ruta del archivo que se guarda, en la cabecera `path` (codificada como en una URL).
fn header_path(request: &tauri::ipc::Request<'_>) -> Option<PathBuf> {
    let raw = request.headers().get("path")?;
    let text = percent_encoding::percent_decode(raw.as_bytes())
        .decode_utf8()
        .ok()?;
    Some(PathBuf::from(text.into_owned()))
}

/// Los bytes que se guardan: el cuerpo tal cual o, si llegó como JSON, una lista de bytes.
fn body_bytes(request: &tauri::ipc::Request<'_>) -> Option<Vec<u8>> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Some(bytes.clone()),
        tauri::ipc::InvokeBody::Json(serde_json::Value::Array(values)) => values
            .iter()
            .map(|v| v.as_u64().and_then(|v| u8::try_from(v).ok()))
            .collect(),
        _ => None,
    }
}

/// Guarda una canción, un paquete, un WAV o un MP3 sin dejarlo a medias (ver `save`), en la ruta
/// que la ventana de guardado eligió. Solo escribe esas cuatro extensiones.
#[tauri::command]
async fn save_file(request: tauri::ipc::Request<'_>) -> Result<(), SaveError> {
    let path = header_path(&request).ok_or_else(SaveError::not_allowed)?;
    let bytes = body_bytes(&request).ok_or_else(SaveError::not_allowed)?;
    tauri::async_runtime::spawn_blocking(move || {
        save::save_checked(&path, &bytes, save::allowed_extension)
    })
    .await
    .unwrap_or_else(|e| {
        Err(SaveError {
            kind: "other",
            message: e.to_string(),
        })
    })
}

/// Corre un trabajo de disco fuera del hilo de la interfaz.
async fn blocking<T: Send + 'static>(
    job: impl FnOnce() -> Result<T, SaveError> + Send + 'static,
) -> Result<T, SaveError> {
    tauri::async_runtime::spawn_blocking(job)
        .await
        .unwrap_or_else(|e| {
            Err(SaveError {
                kind: "other",
                message: e.to_string(),
            })
        })
}

/// Los sitios de siempre y los discos, los que existan. Mirar un disco de red caído puede tardar:
/// va fuera del hilo de la interfaz.
#[tauri::command]
async fn places(app: AppHandle) -> Result<Vec<folders::Place>, SaveError> {
    let path = app.path();
    let (home, desktop, documents, downloads, music) = (
        path.home_dir().ok(),
        path.desktop_dir().ok(),
        path.document_dir().ok(),
        path.download_dir().ok(),
        path.audio_dir().ok(),
    );
    blocking(move || Ok(folders::places(home, desktop, documents, downloads, music))).await
}

#[tauri::command]
async fn list_dir(path: String) -> Result<folders::Listing, SaveError> {
    blocking(move || folders::list_dir(Path::new(&path))).await
}

#[tauri::command]
async fn make_dir(parent: String, name: String) -> Result<String, SaveError> {
    blocking(move || {
        let made = folders::make_dir(Path::new(&parent), &name)?;
        Ok(made.to_string_lossy().into_owned())
    })
    .await
}

/// Lo pregunta al sistema de archivos, que sabe si el disco distingue mayúsculas.
#[tauri::command]
async fn file_exists(path: String) -> Result<bool, SaveError> {
    blocking(move || Ok(Path::new(&path).exists())).await
}

/// Rebuilds the native menu in "es" or "en" (a no-op outside macOS, which has no app menu here).
#[tauri::command]
fn set_menu_locale(app: AppHandle, locale: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return menu::apply(&app, &locale).map_err(|e| e.to_string());
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, locale);
        Ok(())
    }
}

pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| menu::build(app, menu::system_locale()))
        .on_menu_event(menu::on_event);
    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Pending::default())
        .invoke_handler(tauri::generate_handler![
            frontend_ready,
            save_file,
            places,
            list_dir,
            make_dir,
            file_exists,
            set_menu_locale,
            info::open_url,
            info::system_info
        ])
        .setup(|app| {
            // macOS: salir desde el Dock o al cerrar la sesión pasa por el cierre de la ventana.
            #[cfg(target_os = "macos")]
            quit::install(app.handle());
            // Windows y Linux: el sistema pasa la canción como primer argumento.
            if let Some(path) = opened::from_args(std::env::args()) {
                offer(app.handle(), path);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error al ejecutar ChipGRID");

    app.run(|app, event| {
        // macOS: el sistema avisa con un evento, al arrancar y con la aplicación abierta.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = &event {
            let paths = urls.iter().filter_map(|url| url.to_file_path().ok());
            if let Some(path) = opened::first_song(paths) {
                offer(app, path);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app, event);
    });
}
