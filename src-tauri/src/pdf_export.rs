use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use crate::error::{AppError, ErrorCode};

#[cfg(target_os = "macos")]
pub fn export_webview_to_pdf(
    webview: &tauri::WebviewWindow,
    target_path: &Path,
) -> Result<(), AppError> {
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Bool};
    use objc2::{class, msg_send};
    use std::ffi::CString;

    #[link(name = "AppKit", kind = "framework")]
    extern "C" {
        static NSPrintJobDisposition: *mut AnyObject;
        static NSPrintSaveJob: *mut AnyObject;
        static NSPrintJobSavingURL: *mut AnyObject;
    }

    let path_str = target_path.to_str().ok_or_else(|| {
        AppError::new(ErrorCode::EXPORT_FAILED, "PDF 导出路径包含无效的 UTF-8 字符")
    })?;
    let c_path = CString::new(path_str).map_err(|_| {
        AppError::new(ErrorCode::EXPORT_FAILED, "PDF 导出路径包含空字符")
    })?;

    let (tx, rx) = mpsc::channel::<Result<(), AppError>>();

    webview
        .with_webview(move |platform_webview| {
            let res: Result<(), AppError> = unsafe {
                let wk_webview = platform_webview.inner() as *mut AnyObject;
                if wk_webview.is_null() {
                    let _ = tx.send(Err(AppError::new(
                        ErrorCode::EXPORT_FAILED,
                        "无法获取 WebView 实例",
                    )));
                    return;
                }

                let shared_info: *mut AnyObject =
                    msg_send![class!(NSPrintInfo), sharedPrintInfo];
                let print_info: Option<Retained<AnyObject>> = msg_send![shared_info, copy];
                let Some(print_info) = print_info else {
                    let _ = tx.send(Err(AppError::new(
                        ErrorCode::EXPORT_FAILED,
                        "无法创建打印配置对象",
                    )));
                    return;
                };

                // Zero NSPrintInfo margins so CSS @page { margin: 25mm 25mm; } controls page margins consistently
                let _: () = msg_send![&*print_info, setTopMargin: 0.0f64];
                let _: () = msg_send![&*print_info, setBottomMargin: 0.0f64];
                let _: () = msg_send![&*print_info, setLeftMargin: 0.0f64];
                let _: () = msg_send![&*print_info, setRightMargin: 0.0f64];
                let _: () = msg_send![&*print_info, setHorizontalPagination: 1isize]; // NSPrintingPaginationModeFit
                let _: () = msg_send![&*print_info, setVerticalPagination: 0isize]; // NSPrintingPaginationModeAutomatic

                let ns_path: Option<Retained<AnyObject>> =
                    msg_send![class!(NSString), stringWithUTF8String: c_path.as_ptr()];
                let Some(ns_path) = ns_path else {
                    let _ = tx.send(Err(AppError::new(
                        ErrorCode::EXPORT_FAILED,
                        "无法构造 PDF 目标路径字符串",
                    )));
                    return;
                };
                let ns_url: Option<Retained<AnyObject>> =
                    msg_send![class!(NSURL), fileURLWithPath: &*ns_path];
                let Some(ns_url) = ns_url else {
                    let _ = tx.send(Err(AppError::new(
                        ErrorCode::EXPORT_FAILED,
                        "无法构造 PDF 目标文件 URL",
                    )));
                    return;
                };

                let dict: *mut AnyObject = msg_send![&*print_info, dictionary];
                let _: () = msg_send![dict, setObject: NSPrintSaveJob, forKey: NSPrintJobDisposition];
                let _: () = msg_send![dict, setObject: &*ns_url, forKey: NSPrintJobSavingURL];

                let op: Option<Retained<AnyObject>> =
                    msg_send![wk_webview, printOperationWithPrintInfo: &*print_info];
                let Some(op) = op else {
                    let _ = tx.send(Err(AppError::new(
                        ErrorCode::EXPORT_FAILED,
                        "当前 WebView 不支持原生 PDF 打印操作",
                    )));
                    return;
                };

                let _: () = msg_send![&*op, setShowsPrintPanel: Bool::NO];
                let _: () = msg_send![&*op, setShowsProgressPanel: Bool::NO];

                let ok: Bool = msg_send![&*op, runOperation];
                if ok.as_bool() {
                    Ok(())
                } else {
                    Err(AppError::new(
                        ErrorCode::EXPORT_FAILED,
                        "生成分页 PDF 文件失败",
                    ))
                }
            };
            let _ = tx.send(res);
        })
        .map_err(|err| {
            AppError::new(
                ErrorCode::EXPORT_FAILED,
                format!("无法访问 WebView 导出 PDF: {}", err),
            )
        })?;

    rx.recv_timeout(Duration::from_secs(30)).map_err(|_| {
        AppError::new(ErrorCode::EXPORT_FAILED, "导出 PDF 超时或未收到完成响应")
    })?
}

#[cfg(not(target_os = "macos"))]
pub fn export_webview_to_pdf(
    _webview: &tauri::WebviewWindow,
    _target_path: &Path,
) -> Result<(), AppError> {
    Err(AppError::new(
        ErrorCode::EXPORT_FAILED,
        "当前平台暂不支持直接另存为 PDF，请使用顶部「打印」功能另存为 PDF",
    ))
}
