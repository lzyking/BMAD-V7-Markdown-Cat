use std::fmt;

/// Error notice returned when Microsoft Edge WebView2 Runtime is missing or invalid.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WebView2MissingNotice {
    pub title: String,
    pub message: String,
}

impl fmt::Display for WebView2MissingNotice {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.title, self.message)
    }
}

impl std::error::Error for WebView2MissingNotice {}

/// Abstraction for probing installed WebView2 Runtime version without side effects.
pub trait WebView2Probe {
    fn installed_version(&self) -> Option<String>;
}

/// Validates that a usable WebView2 Runtime version is present.
///
/// Treats `None`, empty/whitespace strings, and `"0.0.0.0"` as missing.
pub fn ensure_webview2_available(probe: &dyn WebView2Probe) -> Result<(), WebView2MissingNotice> {
    let is_valid = probe
        .installed_version()
        .map(|v| {
            let trimmed = v.trim();
            !trimmed.is_empty() && trimmed != "0.0.0.0"
        })
        .unwrap_or(false);

    if is_valid {
        Ok(())
    } else {
        Err(WebView2MissingNotice {
            title: "Markdown Cat - 缺少运行环境 (WebView2)".to_string(),
            message: concat!(
                "未检测到 Microsoft Edge WebView2 Runtime。\n\n",
                "Markdown Cat 为纯离线绿色单文件应用，不会自动发起网络下载。\n",
                "请由系统管理员或从离线安装包安装 WebView2 Evergreen Runtime 后重新启动本程序。"
            )
            .to_string(),
        })
    }
}

/// Alias for `ensure_webview2_available` kept for clarity at call sites.
pub fn check_webview2_or_notice(probe: &dyn WebView2Probe) -> Result<(), WebView2MissingNotice> {
    ensure_webview2_available(probe)
}

#[cfg(windows)]
mod win32 {
    use super::{ensure_webview2_available, WebView2MissingNotice, WebView2Probe};
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER,
        HKEY_LOCAL_MACHINE, KEY_READ, REG_SZ,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

    const WEBVIEW2_SUBKEY_WOW64: &str =
        r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    const WEBVIEW2_SUBKEY_NATIVE: &str =
        r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    const WEBVIEW2_SUBKEY_HKCU: &str =
        r"Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    fn read_reg_sz(hkey_root: HKEY, subkey: &str, value_name: &str) -> Option<String> {
        let wide_subkey = to_wide_null(subkey);
        let wide_value = to_wide_null(value_name);
        let mut hkey: HKEY = std::ptr::null_mut();

        // Strictly read-only registry open (KEY_READ); never writes or creates keys.
        let open_status =
            unsafe { RegOpenKeyExW(hkey_root, wide_subkey.as_ptr(), 0, KEY_READ, &mut hkey) };
        if open_status != ERROR_SUCCESS {
            return None;
        }

        let mut reg_type: u32 = 0;
        let mut byte_len: u32 = 0;
        let size_status = unsafe {
            RegQueryValueExW(
                hkey,
                wide_value.as_ptr(),
                std::ptr::null_mut(),
                &mut reg_type,
                std::ptr::null_mut(),
                &mut byte_len,
            )
        };
        if size_status != ERROR_SUCCESS || reg_type != REG_SZ || byte_len == 0 {
            unsafe {
                RegCloseKey(hkey);
            }
            return None;
        }

        let word_len = (byte_len as usize).div_ceil(2);
        let mut buf: Vec<u16> = vec![0; word_len];
        let mut actual_bytes = (word_len * 2) as u32;
        let query_status = unsafe {
            RegQueryValueExW(
                hkey,
                wide_value.as_ptr(),
                std::ptr::null_mut(),
                &mut reg_type,
                buf.as_mut_ptr() as *mut u8,
                &mut actual_bytes,
            )
        };
        unsafe {
            RegCloseKey(hkey);
        }

        if query_status != ERROR_SUCCESS {
            return None;
        }

        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let decoded = String::from_utf16_lossy(&buf[..end]).trim().to_string();
        if decoded.is_empty() || decoded == "0.0.0.0" {
            None
        } else {
            Some(decoded)
        }
    }

    pub struct WindowsRegistryWebView2Probe;

    impl WebView2Probe for WindowsRegistryWebView2Probe {
        fn installed_version(&self) -> Option<String> {
            read_reg_sz(HKEY_LOCAL_MACHINE, WEBVIEW2_SUBKEY_WOW64, "pv")
                .or_else(|| read_reg_sz(HKEY_LOCAL_MACHINE, WEBVIEW2_SUBKEY_NATIVE, "pv"))
                .or_else(|| read_reg_sz(HKEY_CURRENT_USER, WEBVIEW2_SUBKEY_HKCU, "pv"))
        }
    }

    pub fn show_offline_notice(notice: &WebView2MissingNotice) {
        let wide_title = to_wide_null(&notice.title);
        let wide_msg = to_wide_null(&notice.message);
        unsafe {
            MessageBoxW(
                std::ptr::null_mut(),
                wide_msg.as_ptr(),
                wide_title.as_ptr(),
                MB_OK | MB_ICONERROR,
            );
        }
    }

    pub fn ensure_webview2_or_exit() {
        let probe = WindowsRegistryWebView2Probe;
        if let Err(notice) = ensure_webview2_available(&probe) {
            show_offline_notice(&notice);
            std::process::exit(1);
        }
    }
}

/// Checks for WebView2 Runtime on Windows before creating the Tauri window.
/// On non-Windows platforms this is a no-op.
pub fn ensure_webview2_or_exit() {
    #[cfg(windows)]
    win32::ensure_webview2_or_exit();
}

#[cfg(test)]
mod tests {
    use super::*;

    struct MockProbe(Option<&'static str>);

    impl WebView2Probe for MockProbe {
        fn installed_version(&self) -> Option<String> {
            self.0.map(str::to_string)
        }
    }

    #[test]
    fn missing_webview2_returns_offline_notice() {
        let err = check_webview2_or_notice(&MockProbe(None)).unwrap_err();
        assert!(err.title.contains("WebView2"));
        assert!(err.message.contains("离线"));
        assert!(err.message.contains("WebView2"));
    }

    #[test]
    fn empty_or_zero_version_is_treated_as_missing() {
        assert!(ensure_webview2_available(&MockProbe(Some(""))).is_err());
        assert!(ensure_webview2_available(&MockProbe(Some("   "))).is_err());
        assert!(ensure_webview2_available(&MockProbe(Some("0.0.0.0"))).is_err());
    }

    #[test]
    fn valid_webview2_version_passes_guard() {
        assert!(ensure_webview2_available(&MockProbe(Some("120.0.2210.91"))).is_ok());
    }
}
