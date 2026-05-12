use serde::Serialize;

#[derive(Serialize)]
pub struct AppInfo {
    pub name: &'static str,
    pub version: &'static str,
    pub build_profile: &'static str,
}

#[tauri::command]
pub fn get_app_info() -> AppInfo {
    AppInfo {
        name: env!("CARGO_PKG_NAME"),
        version: env!("CARGO_PKG_VERSION"),
        build_profile: if cfg!(debug_assertions) { "debug" } else { "release" },
    }
}

#[derive(Serialize)]
pub struct PlatformInfo {
    pub os: &'static str,
    pub arch: &'static str,
    pub family: &'static str,
}

#[tauri::command]
pub fn get_platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        family: std::env::consts::FAMILY,
    }
}

/// Read the user's Win11 accent colour from the registry and return
/// it as a CSS hex string (`#RRGGBB`). Returns `None` on non-Windows
/// platforms, on Windows builds where the key is missing, or when
/// the value can't be parsed.
///
/// We use `reg query` instead of pulling in a registry crate
/// (`windows-registry`, `winreg`) for a single read — keeps the
/// dependency tree lean. See DECISIONS 072.
#[tauri::command]
pub fn get_win11_accent() -> Option<String> {
    #[cfg(not(target_os = "windows"))]
    {
        return None;
    }
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let output = Command::new("reg")
            .args([
                "query",
                "HKCU\\Software\\Microsoft\\Windows\\DWM",
                "/v",
                "AccentColor",
            ])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        // "    AccentColor    REG_DWORD    0xff0078d4"
        for line in stdout.lines() {
            if !line.contains("REG_DWORD") {
                continue;
            }
            let hex_token = line.split_whitespace().last()?;
            let hex = hex_token.strip_prefix("0x").unwrap_or(hex_token);
            let value = u32::from_str_radix(hex, 16).ok()?;
            // 0xAABBGGRR — strip the alpha byte, swap to RR GG BB.
            let r = (value & 0xff) as u8;
            let g = ((value >> 8) & 0xff) as u8;
            let b = ((value >> 16) & 0xff) as u8;
            return Some(format!("#{:02X}{:02X}{:02X}", r, g, b));
        }
        None
    }
}
