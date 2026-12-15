use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use crate::error::{AppError, ErrorCode};

#[cfg(target_os = "macos")]
pub async fn export_webview_to_pdf(
    webview: &tauri::WebviewWindow,
    target_path: &Path,
) -> Result<(), AppError> {
    use std::ffi::{c_void, CString};
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Bool, NSObject};
    use objc2::{class, define_class, msg_send, sel, ClassType, Encode, Encoding, MainThreadOnly};

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct NSPoint {
        x: f64,
        y: f64,
    }

    unsafe impl Encode for NSPoint {
        const ENCODING: Encoding = Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]);
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct NSSize {
        width: f64,
        height: f64,
    }

    unsafe impl Encode for NSSize {
        const ENCODING: Encoding = Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]);
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct NSRect {
        origin: NSPoint,
        size: NSSize,
    }

    unsafe impl Encode for NSRect {
        const ENCODING: Encoding =
            Encoding::Struct("CGRect", &[NSPoint::ENCODING, NSSize::ENCODING]);
    }

    struct PrintOpContext {
        tx: mpsc::Sender<bool>,
        _op: Retained<AnyObject>,
        _delegate: Retained<MarkdownCatPrintDelegate>,
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "MarkdownCatPrintDelegate"]
        struct MarkdownCatPrintDelegate;

        impl MarkdownCatPrintDelegate {
            #[unsafe(method(printOperationDidRun:success:contextInfo:))]
            fn print_operation_did_run(
                &self,
                _op: *mut AnyObject,
                success: Bool,
                context_info: *mut c_void,
            ) {
                if !context_info.is_null() {
                    let ctx = unsafe { Box::from_raw(context_info as *mut PrintOpContext) };
                    let _ = ctx.tx.send(success.as_bool());
                }
            }
        }
    );

    #[link(name = "AppKit", kind = "framework")]
    extern "C" {
        static NSPrintJobDisposition: *mut AnyObject;
        static NSPrintSaveJob: *mut AnyObject;
        static NSPrintJobSavingURL: *mut AnyObject;
    }

    if target_path.exists() {
        let _ = std::fs::remove_file(target_path);
    }

    let path_str = target_path.to_str().ok_or_else(|| {
        AppError::new(ErrorCode::EXPORT_FAILED, "PDF 导出路径包含无效的 UTF-8 字符")
    })?;
    let c_path = CString::new(path_str).map_err(|_| {
        AppError::new(ErrorCode::EXPORT_FAILED, "PDF 导出路径包含空字符")
    })?;

    let (tx, rx) = mpsc::channel::<bool>();

    webview
        .with_webview(move |platform_webview| unsafe {
            let wk_webview = platform_webview.inner() as *mut AnyObject;
            if wk_webview.is_null() {
                let _ = tx.send(false);
                return;
            }
            let ns_window: *mut AnyObject = msg_send![wk_webview, window];
            if ns_window.is_null() {
                let _ = tx.send(false);
                return;
            }

            let shared_info: *mut AnyObject = msg_send![class!(NSPrintInfo), sharedPrintInfo];
            let print_info: Option<Retained<AnyObject>> = msg_send![shared_info, copy];
            let Some(print_info) = print_info else {
                let _ = tx.send(false);
                return;
            };

            let ns_path: Option<Retained<AnyObject>> =
                msg_send![class!(NSString), stringWithUTF8String: c_path.as_ptr()];
            let Some(ns_path) = ns_path else {
                let _ = tx.send(false);
                return;
            };
            let ns_url: Option<Retained<AnyObject>> =
                msg_send![class!(NSURL), fileURLWithPath: &*ns_path];
            let Some(ns_url) = ns_url else {
                let _ = tx.send(false);
                return;
            };

            // Use small AppKit margins (18pt ~ 6mm) and let @page { margin: 18mm; } provide clean Word-like spacing
            let _: () = msg_send![&*print_info, setTopMargin: 18.0f64];
            let _: () = msg_send![&*print_info, setBottomMargin: 18.0f64];
            let _: () = msg_send![&*print_info, setLeftMargin: 18.0f64];
            let _: () = msg_send![&*print_info, setRightMargin: 18.0f64];

            let dict: *mut AnyObject = msg_send![&*print_info, dictionary];
            let _: () = msg_send![dict, setObject: NSPrintSaveJob, forKey: NSPrintJobDisposition];
            let _: () = msg_send![dict, setObject: &*ns_url, forKey: NSPrintJobSavingURL];

            let op: Option<Retained<AnyObject>> =
                msg_send![wk_webview, printOperationWithPrintInfo: &*print_info];
            let Some(op) = op else {
                let _ = tx.send(false);
                return;
            };

            let paper_size: NSSize = msg_send![&*print_info, paperSize];
            let op_view: *mut AnyObject = msg_send![&*op, view];
            if !op_view.is_null() {
                let frame = NSRect {
                    origin: NSPoint { x: 0.0, y: 0.0 },
                    size: paper_size,
                };
                let _: () = msg_send![op_view, setFrame: frame];
            }

            let _: () = msg_send![&*op, setShowsPrintPanel: Bool::NO];
            let _: () = msg_send![&*op, setShowsProgressPanel: Bool::NO];

            let delegate: Retained<MarkdownCatPrintDelegate> =
                msg_send![MarkdownCatPrintDelegate::class(), new];
            let op_ptr: *const AnyObject = &*op;
            let delegate_ptr: *const MarkdownCatPrintDelegate = &*delegate;

            let ctx = Box::new(PrintOpContext {
                tx,
                _op: op,
                _delegate: delegate,
            });
            let ctx_ptr = Box::into_raw(ctx) as *mut c_void;

            let _: () = msg_send![
                op_ptr,
                runOperationModalForWindow: ns_window,
                delegate: delegate_ptr,
                didRunSelector: sel!(printOperationDidRun:success:contextInfo:),
                contextInfo: ctx_ptr
            ];
        })
        .map_err(|err| {
            AppError::new(
                ErrorCode::EXPORT_FAILED,
                format!("无法访问 WebView 导出 PDF: {}", err),
            )
        })?;

    let ok = tauri::async_runtime::spawn_blocking(move || {
        rx.recv_timeout(Duration::from_secs(30)).unwrap_or(false)
    })
    .await
    .map_err(|_| AppError::new(ErrorCode::EXPORT_FAILED, "导出 PDF 任务异常"))?;

    if !ok {
        return Err(AppError::new(ErrorCode::EXPORT_FAILED, "生成分页 PDF 文件失败"));
    }

    verify_exported_pdf_file(target_path)
}

#[cfg(target_os = "windows")]
pub async fn export_webview_to_pdf(
    webview: &tauri::WebviewWindow,
    target_path: &Path,
) -> Result<(), AppError> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment6, ICoreWebView2_7,
    };
    use webview2_com::PrintToPdfCompletedHandler;
    use windows::core::{Interface, HSTRING};

    if target_path.exists() {
        let _ = std::fs::remove_file(target_path);
    }

    let path_string = target_path
        .to_str()
        .ok_or_else(|| {
            AppError::new(ErrorCode::EXPORT_FAILED, "PDF 导出路径包含无效的 UTF-8 字符")
        })?
        .to_string();

    let (tx, rx) = mpsc::channel::<bool>();

    webview
        .with_webview(move |platform_webview| unsafe {
            let controller = platform_webview.controller();
            let Ok(core_webview) = controller.CoreWebView2() else {
                let _ = tx.send(false);
                return;
            };
            let Ok(webview_7) = core_webview.cast::<ICoreWebView2_7>() else {
                let _ = tx.send(false);
                return;
            };

            let settings = platform_webview
                .environment()
                .cast::<ICoreWebView2Environment6>()
                .ok()
                .and_then(|env6| env6.CreatePrintSettings().ok());

            if let Some(ref s) = settings {
                let _ = s.SetShouldPrintBackgrounds(true);
                let _ = s.SetShouldPrintHeaderAndFooter(false);
                let _ = s.SetMarginTop(0.0);
                let _ = s.SetMarginBottom(0.0);
                let _ = s.SetMarginLeft(0.0);
                let _ = s.SetMarginRight(0.0);
            }

            let tx_cb = tx.clone();
            let handler = PrintToPdfCompletedHandler::create(Box::new(move |error_code, is_successful| {
                let _ = tx_cb.send(error_code.is_ok() && is_successful);
                Ok(())
            }));

            let output_path = HSTRING::from(path_string.as_str());
            if webview_7
                .PrintToPdf(&output_path, settings.as_ref(), &handler)
                .is_err()
            {
                let _ = tx.send(false);
            }
        })
        .map_err(|err| {
            AppError::new(
                ErrorCode::EXPORT_FAILED,
                format!("无法访问 WebView 导出 PDF: {}", err),
            )
        })?;

    let ok = tauri::async_runtime::spawn_blocking(move || {
        rx.recv_timeout(Duration::from_secs(30)).unwrap_or(false)
    })
    .await
    .map_err(|_| AppError::new(ErrorCode::EXPORT_FAILED, "导出 PDF 任务异常"))?;

    if !ok {
        return Err(AppError::new(ErrorCode::EXPORT_FAILED, "生成分页 PDF 文件失败"));
    }

    verify_exported_pdf_file(target_path)
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
fn verify_exported_pdf_file(target_path: &Path) -> Result<(), AppError> {
    let meta = std::fs::metadata(target_path).map_err(|err| {
        AppError::new(
            ErrorCode::EXPORT_FAILED,
            format!("未能读取生成的 PDF 文件: {}", err),
        )
    })?;
    if meta.len() == 0 {
        return Err(AppError::new(
            ErrorCode::EXPORT_FAILED,
            "生成的 PDF 文件为空",
        ));
    }
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub async fn export_webview_to_pdf(
    _webview: &tauri::WebviewWindow,
    _target_path: &Path,
) -> Result<(), AppError> {
    Err(AppError::new(
        ErrorCode::EXPORT_FAILED,
        "当前平台暂不支持直接另存为 PDF，请使用顶部「打印」功能另存为 PDF",
    ))
}
