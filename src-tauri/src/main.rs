#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Instant;

fn main() {
    let t0 = Instant::now();
    markdown_cat_lib::run(t0);
}
