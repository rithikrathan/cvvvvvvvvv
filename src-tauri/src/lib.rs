use tauri::Manager;

const EMBEDDED_BACKEND_PORT: u16 = 3001;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("cv_studio.db");

            if let Err(err) = cv_backend::spawn_embedded(db_path, EMBEDDED_BACKEND_PORT) {
                eprintln!("[cv-studio] failed to start embedded backend: {err}");
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
