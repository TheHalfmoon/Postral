use axum::http::header;
use axum::response::IntoResponse;

pub struct Assets {
    pub page: String,
    pub script: String,
}

pub fn javascript(body: impl IntoResponse) -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        body,
    )
}

pub fn bundle() -> Result<Assets, super::Error> {
    let (shell, script) = include_str!("../../prototype/index.html")
        .split_once("<script>")
        .ok_or("Missing studio bundle")?;
    let script = script
        .trim_end()
        .strip_suffix("</script></body></html>")
        .ok_or("Unexpected studio bundle")?;
    if !script.contains("window.__TAURI__?.core") || !shell.contains("<main id=\"app\">") {
        return Err("Shared studio contract changed".into());
    }
    let page = shell.replace("<main id=\"app\">", "<main id=\"app\" hidden>")
        + include_str!("../web/login.html");
    // Preserve the shared bridge path and replace only its environment label.
    let script = script.replace("Desktop rehearsal", "Personal server rehearsal")
        .replace(r"\u0645\u062D\u0627\u0643\u0627\u0629 \u0633\u0637\u062D \u0627\u0644\u0645\u0643\u062A\u0628", "محاكاة الخادم الشخصي");
    Ok(Assets { page, script })
}
