#[cfg(feature = "desktop")]
fn main() {
    use std::fs;
    const SOURCE: &str = "../prototype/index.html";
    const TARGET: &str = "ui/index.html";
    println!("cargo:rerun-if-changed={SOURCE}");
    println!("cargo:rerun-if-changed={TARGET}");
    let ui = fs::read(SOURCE).expect("The bundled Postral Studio page is required");
    if fs::read(TARGET).ok().as_ref() != Some(&ui) {
        fs::create_dir_all("ui").expect("Cannot prepare UI directory");
        fs::write(TARGET, ui).expect("Cannot stage Postral Studio");
    }
    tauri_build::build();
}

#[cfg(not(feature = "desktop"))]
fn main() {}
