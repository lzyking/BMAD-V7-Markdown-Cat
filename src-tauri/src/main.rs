#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Instant;

fn main() {
    markdown_cat_lib::windows_guard::ensure_webview2_or_exit();
    let t0 = Instant::now();
    markdown_cat_lib::run(t0);
}
