//! Comandos de apoyo para la interfaz: abrir enlaces del proyecto y datos del sistema.

use std::process::Command;

use serde::Serialize;

const REPO_URL: &str = "https://github.com/RafaelRojasCov/ChipGRID";

/// Only the project's repository is allowed: the URL must end there or continue with `/` or `?`.
pub fn is_allowed_url(url: &str) -> bool {
    match url.strip_prefix(REPO_URL) {
        Some(rest) => rest.is_empty() || rest.starts_with('/') || rest.starts_with('?'),
        None => false,
    }
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !is_allowed_url(&url) || url.chars().any(|c| c.is_control() || c == ' ') {
        return Err("url not allowed".into());
    }
    #[cfg(target_os = "macos")]
    let mut cmd = Command::new("open");
    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = Command::new("cmd");
        c.args(["/c", "start", ""]);
        c
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut cmd = Command::new("xdg-open");
    cmd.arg(&url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    os: String,
    os_version: String,
    arch: String,
    app_version: String,
}

fn os_name() -> &'static str {
    match std::env::consts::OS {
        "macos" => "macOS",
        "windows" => "Windows",
        "linux" => "Linux",
        other => other,
    }
}

fn os_version() -> String {
    #[cfg(target_os = "macos")]
    let found = Command::new("sw_vers")
        .arg("-productVersion")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_owned());
    #[cfg(target_os = "linux")]
    let found = std::fs::read_to_string("/etc/os-release")
        .ok()
        .and_then(|text| {
            text.lines()
                .find_map(|l| l.strip_prefix("PRETTY_NAME="))
                .map(|v| v.trim_matches('"').to_owned())
        });
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    let found: Option<String> = None;
    found
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "unknown".into())
}

#[tauri::command]
pub fn system_info() -> SystemInfo {
    SystemInfo {
        os: os_name().into(),
        os_version: os_version(),
        arch: std::env::consts::ARCH.into(),
        app_version: env!("CARGO_PKG_VERSION").into(),
    }
}

#[cfg(test)]
mod tests {
    use super::is_allowed_url;

    #[test]
    fn accepts_the_repo_and_its_pages() {
        assert!(is_allowed_url("https://github.com/RafaelRojasCov/ChipGRID"));
        assert!(is_allowed_url(
            "https://github.com/RafaelRojasCov/ChipGRID/issues/new?template=bug.yml&title=x"
        ));
        assert!(is_allowed_url("https://github.com/RafaelRojasCov/ChipGRID?tab=readme"));
    }

    #[test]
    fn rejects_look_alikes() {
        assert!(!is_allowed_url("https://github.com/RafaelRojasCov/ChipGRIDevil"));
        assert!(!is_allowed_url("https://github.com/RafaelRojasCov/ChipGRID@evil.com"));
        assert!(!is_allowed_url("http://github.com/RafaelRojasCov/ChipGRID"));
        assert!(!is_allowed_url("https://evil.com/?https://github.com/RafaelRojasCov/ChipGRID"));
    }
}
