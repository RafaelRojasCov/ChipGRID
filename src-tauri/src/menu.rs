//! Menú de macOS. El «Salir» predefinido termina la aplicación sin pasar por el cierre de la
//! ventana, y con él Cmd+Q se saltaría la pregunta de guardar. Aquí «Salir» pide cerrar la ventana,
//! que sigue el mismo camino que su botón de cerrar.

use tauri::menu::{
    Menu, MenuBuilder, MenuEvent, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager, Wry};

const QUIT_ID: &str = "salir";
const HELP_PREFIX: &str = "help-";
/// Event sent to the main window with `"star"`, `"feedback"` or `"issue"`.
const HELP_EVENT: &str = "help-action";

/// Menu texts for one locale.
struct Labels {
    quit: &'static str,
    about: &'static str,
    services: &'static str,
    hide: &'static str,
    hide_others: &'static str,
    show_all: &'static str,
    edit: &'static str,
    cut: &'static str,
    copy: &'static str,
    paste: &'static str,
    select_all: &'static str,
    window: &'static str,
    minimize: &'static str,
    zoom: &'static str,
    close_window: &'static str,
    help: &'static str,
    star: &'static str,
    feedback: &'static str,
    issue: &'static str,
}

const ES: Labels = Labels {
    quit: "Salir de ChipGRID",
    about: "Acerca de ChipGRID",
    services: "Servicios",
    hide: "Ocultar ChipGRID",
    hide_others: "Ocultar otras",
    show_all: "Mostrar todo",
    edit: "Edición",
    cut: "Cortar",
    copy: "Copiar",
    paste: "Pegar",
    select_all: "Seleccionar todo",
    window: "Ventana",
    minimize: "Minimizar",
    zoom: "Ampliar",
    close_window: "Cerrar ventana",
    help: "Ayuda",
    star: "Dar una estrella en GitHub",
    feedback: "Enviar comentarios",
    issue: "Reportar un problema",
};

const EN: Labels = Labels {
    quit: "Quit ChipGRID",
    about: "About ChipGRID",
    services: "Services",
    hide: "Hide ChipGRID",
    hide_others: "Hide Others",
    show_all: "Show All",
    edit: "Edit",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    select_all: "Select All",
    window: "Window",
    minimize: "Minimize",
    zoom: "Zoom",
    close_window: "Close Window",
    help: "Help",
    star: "Give a star on GitHub",
    feedback: "Send feedback",
    issue: "Report an issue",
};

/// "en" or "es"; anything else falls back to "es".
pub fn normalize(locale: &str) -> &'static str {
    if locale.trim().to_ascii_lowercase().starts_with("en") {
        "en"
    } else {
        "es"
    }
}

/// Locale from the system's preferred language (macOS `AppleLanguages`, else `LANG`).
pub fn system_locale() -> &'static str {
    let out = std::process::Command::new("defaults")
        .args(["read", "-g", "AppleLanguages"])
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .unwrap_or_default();
    // Output looks like `(\n    "en-US",\n    "es-CL"\n)`: the first quoted entry wins.
    let first = out.split('"').nth(1).map(str::to_owned);
    let lang = first.or_else(|| std::env::var("LANG").ok()).unwrap_or_default();
    normalize(&lang)
}

pub fn build(app: &AppHandle, locale: &str) -> tauri::Result<Menu<Wry>> {
    let l = if normalize(locale) == "en" { &EN } else { &ES };
    let quit = MenuItemBuilder::with_id(QUIT_ID, l.quit)
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;
    let app_menu = SubmenuBuilder::new(app, "ChipGRID")
        .item(&PredefinedMenuItem::about(app, Some(l.about), None)?)
        .separator()
        .item(&PredefinedMenuItem::services(app, Some(l.services))?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some(l.hide))?)
        .item(&PredefinedMenuItem::hide_others(app, Some(l.hide_others))?)
        .item(&PredefinedMenuItem::show_all(app, Some(l.show_all))?)
        .separator()
        .item(&quit)
        .build()?;
    // Sin Deshacer ni Rehacer: sus atajos (Cmd+Z) son de la canción y deben llegar a la página.
    let edit = SubmenuBuilder::new(app, l.edit)
        .item(&PredefinedMenuItem::cut(app, Some(l.cut))?)
        .item(&PredefinedMenuItem::copy(app, Some(l.copy))?)
        .item(&PredefinedMenuItem::paste(app, Some(l.paste))?)
        .item(&PredefinedMenuItem::select_all(app, Some(l.select_all))?)
        .build()?;
    let window = SubmenuBuilder::new(app, l.window)
        .item(&PredefinedMenuItem::minimize(app, Some(l.minimize))?)
        .item(&PredefinedMenuItem::maximize(app, Some(l.zoom))?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, Some(l.close_window))?)
        .build()?;
    let help = SubmenuBuilder::new(app, l.help)
        .text(format!("{HELP_PREFIX}star"), l.star)
        .text(format!("{HELP_PREFIX}feedback"), l.feedback)
        .text(format!("{HELP_PREFIX}issue"), l.issue)
        .build()?;
    let menu = MenuBuilder::new(app)
        .items(&[&app_menu, &edit, &window, &help])
        .build()?;
    let _ = help.set_as_help_menu_for_nsapp();
    Ok(menu)
}

/// Rebuilds the app menu in `locale`.
pub fn apply(app: &AppHandle, locale: &str) -> tauri::Result<()> {
    let menu = build(app, locale)?;
    app.set_menu(menu)?;
    Ok(())
}

pub fn on_event(app: &AppHandle, event: MenuEvent) {
    if let Some(action) = event.id().as_ref().strip_prefix(HELP_PREFIX) {
        let _ = app.emit_to("main", HELP_EVENT, action.to_owned());
        return;
    }
    if event.id() != QUIT_ID {
        return;
    }
    match app.get_webview_window("main") {
        // `close`, no `destroy`: así la página puede preguntar por los cambios sin guardar.
        Some(window) => {
            let _ = window.close();
        }
        None => app.exit(0),
    }
}
