use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[allow(non_camel_case_types)]
pub enum ErrorCode {
    CONFIG_READ_FAILED,
    CONFIG_WRITE_FAILED,
    DIR_NOT_FOUND,
    DIR_NOT_WRITABLE,
    FILE_NOT_FOUND,
    FILE_READ_FAILED,
    FILE_WRITE_FAILED,
    INVALID_PATH,
    DIALOG_FAILED,
    UNSUPPORTED_IMAGE_FORMAT,
    IMAGE_TOO_LARGE,
    EXPORT_FAILED,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppError {
    pub code: ErrorCode,
    pub message: String,
}

impl AppError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}
