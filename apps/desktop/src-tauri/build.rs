fn main() {
    #[cfg(target_os = "macos")]
    {
        // Les tests de disponibilité d'API dans ggml-metal nécessitent
        // __isPlatformVersionAtLeast. Rust omet les bibliothèques Clang
        // par défaut lors de la liaison de l'exécutable.
        let clang = std::process::Command::new("xcrun")
            .args(["clang", "-print-resource-dir"])
            .output()
            .expect("Installe les outils de développement Xcode.");
        assert!(clang.status.success(), "Clang est introuvable.");
        let runtime = std::path::PathBuf::from(String::from_utf8_lossy(&clang.stdout).trim())
            .join("lib/darwin/libclang_rt.osx.a");
        assert!(
            runtime.is_file(),
            "Bibliothèque système de Clang introuvable."
        );
        println!("cargo:rustc-link-arg={}", runtime.display());
    }
    tauri_build::build()
}
