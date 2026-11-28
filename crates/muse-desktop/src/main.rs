#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

#[cfg(not(all(target_os = "windows", target_arch = "x86_64")))]
compile_error!("Muse Desktop currently supports Windows x64 only.");

mod account_cache;
mod assets;
mod browser;
mod canvas_host;
mod canvas_store;
mod diagnostics;
mod input;
mod motion;
mod page_observer;
mod platform;
mod session_guard;
mod session_probe;
mod sidebar_state;
mod site_avatar;
mod studio;
mod studio_image;
mod studio_reference;
mod theme;
mod ui;
mod window_state;
#[cfg(target_os = "windows")]
mod windows_caption;
#[cfg(target_os = "windows")]
mod windows_host;

use gpui::{
    App, AppContext, Application, Bounds, TitlebarOptions, WindowBounds, WindowOptions, px, size,
};
use std::path::PathBuf;

fn main() {
    let arguments: Vec<String> = std::env::args().collect();
    let launch_directory =
        std::env::current_dir().expect("Cannot determine the original launch directory");
    // GPUI's default DirectComposition target sits above child HWNDs. Wry's
    // WebView2 child must be able to paint over the native workspace surface.
    // SAFETY: this runs at process entry before any application threads start.
    unsafe { std::env::set_var("GPUI_DISABLE_DIRECT_COMPOSITION", "1") };
    let data_dir = arguments
        .windows(2)
        .find(|pair| pair[0] == "--data-dir")
        .map(|pair| PathBuf::from(&pair[1]))
        .unwrap_or_else(platform::data_dir);
    let data_dir = if data_dir.is_absolute() {
        data_dir
    } else {
        launch_directory.join(data_dir)
    };
    // The app has no console window, so a panic would otherwise close it silently.
    // Keep the last panic (message, source location and backtrace) next to the data.
    {
        let crash_log = data_dir.join("crash.log");
        let default_hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |info| {
            let thread = std::thread::current();
            let report = format!(
                "thread: {}\n{}\n\n{}\n",
                thread.name().unwrap_or("<unnamed>"),
                info,
                std::backtrace::Backtrace::force_capture()
            );
            if let Some(parent) = crash_log.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if let Ok(mut file) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&crash_log)
            {
                let _ = std::io::Write::write_all(&mut file, report.as_bytes());
            }
            default_hook(info);
        }));
    }
    let smoke = arguments.iter().any(|arg| arg == "--smoke-test");
    let diagnostics = smoke || arguments.iter().any(|arg| arg == "--diagnostics");
    let diagnostic_home = if diagnostics {
        Some(diagnostics::start().expect("Cannot bind local diagnostic server"))
    } else {
        None
    };
    Application::new()
        .with_assets(assets::Assets)
        .run(move |cx: &mut App| {
            input::bind_keys(cx);
            ui::bind_keys(cx);
            let bounds = Bounds::centered(None, size(px(1360.), px(880.)), cx);
            let displays = cx
                .displays()
                .iter()
                .map(|display| display.bounds())
                .collect::<Vec<_>>();
            let saved_bounds = window_state::SavedWindow::load(&data_dir)
                .or_else(|| window_state::SavedWindow::capture(WindowBounds::Windowed(bounds)))
                .and_then(|saved| saved.restore(&displays))
                .unwrap_or(WindowBounds::Windowed(bounds));
            cx.open_window(
                WindowOptions {
                    window_bounds: Some(saved_bounds),
                    window_min_size: Some(size(px(1030.), px(680.))),
                    titlebar: Some(TitlebarOptions {
                        title: Some("Muse".into()),
                        appears_transparent: true,
                        ..Default::default()
                    }),
                    ..Default::default()
                },
                move |window, cx| {
                    cx.new(|cx| ui::MuseWindow::new(data_dir, diagnostic_home, smoke, window, cx))
                },
            )
            .expect("Cannot open GPUI window");
            cx.activate(true);
        });
}
