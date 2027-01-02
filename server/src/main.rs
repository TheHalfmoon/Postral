#![forbid(unsafe_code)]

mod studio;
mod worker;

use axum::{
    Json, Router,
    body::to_bytes,
    extract::{Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use serde_json::Value;
use std::{env, io, net::Ipv4Addr, path::PathBuf, sync::Arc};
use subtle::ConstantTimeEq;
use tokio::net::TcpListener;

type Error = Box<dyn std::error::Error>;

#[derive(Clone)]
struct Owner {
    host: String,
    origin: String,
    bearer: Arc<[u8]>,
}

fn credential() -> Result<Arc<[u8]>, Error> {
    let token = env::var("POSTRAL_SERVER_TOKEN").unwrap_or_default();
    if token.len() != 64 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Set POSTRAL_SERVER_TOKEN to a random 32-byte value in hex".into());
    }
    Ok(format!("Bearer {token}").into_bytes().into())
}

fn profile() -> Result<PathBuf, Error> {
    let dir = PathBuf::from(env::var_os("POSTRAL_SERVER_HOME").unwrap_or_default());
    if !dir.is_absolute() || dir.file_name().is_none() {
        return Err("Set POSTRAL_SERVER_HOME to a private absolute local directory".into());
    }
    #[cfg(windows)]
    if !matches!(
        dir.components().next(),
        Some(std::path::Component::Prefix(p)) if matches!(p.kind(),std::path::Prefix::Disk(_))
    ) {
        return Err("Use a local drive path for POSTRAL_SERVER_HOME".into());
    }
    Ok(dir)
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Error> {
    let bearer = credential()?;
    let dir = profile()?;
    let port = match env::var("POSTRAL_SERVER_PORT") {
        Ok(s) => s.parse::<u16>()?,
        Err(env::VarError::NotPresent) => 3737,
        Err(_) => return Err("Invalid POSTRAL_SERVER_PORT".into()),
    };
    let assets = studio::bundle()?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port)).await?;
    let host = listener.local_addr()?.to_string();
    let origin = format!("http://{host}");
    let owner = Owner {
        host,
        origin: origin.clone(),
        bearer,
    };
    let (worker, thread) = worker::start(&dir)?;

    let app = Router::new()
        .route("/", get(move || async move { Html(assets.page) }))
        .route(
            "/owner.js",
            get(|| async { studio::javascript(include_str!("../web/owner.js")) }),
        )
        .route(
            "/studio.js",
            get(move || async move { studio::javascript(assets.script) }),
        )
        .route(
            "/notices",
            get(|| async { include_str!("../../prototype/NOTICES.txt") }),
        )
        .route("/license", get(|| async { include_str!("../../LICENSE") }))
        .route("/health", get(health))
        .route("/api/command", post(command))
        .with_state(worker)
        .layer(middleware::from_fn_with_state(owner, boundary));

    println!("Postral personal studio {origin}");
    let server = axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await;
    thread
        .join()
        .map_err(|_| io::Error::other("Worker stopped unexpectedly"))?;
    server?;
    Ok(())
}

fn single<'a>(headers: &'a HeaderMap, key: &'static str) -> Option<&'a [u8]> {
    let mut values = headers.get_all(key).iter();
    let value = values.next()?;
    values.next().is_none().then_some(value.as_bytes())
}

fn check(owner: &Owner, request: &Request) -> Result<(), StatusCode> {
    let h = request.headers();
    let uri = request.uri();
    if uri.authority().is_some()
        || uri.query().is_some()
        || single(h, "host") != Some(owner.host.as_bytes())
        || h.contains_key("origin") && single(h, "origin") != Some(owner.origin.as_bytes())
        || h.contains_key("sec-fetch-site")
            && !matches!(single(h, "sec-fetch-site"), Some(b"same-origin" | b"none"))
    {
        return Err(StatusCode::FORBIDDEN);
    }
    if uri.path() == "/api/command" {
        let auth = single(h, "authorization").unwrap_or_default();
        if !bool::from(owner.bearer.as_ref().ct_eq(auth)) {
            return Err(StatusCode::UNAUTHORIZED);
        }
        if single(h, "content-type") != Some(b"application/json") {
            return Err(StatusCode::UNSUPPORTED_MEDIA_TYPE);
        }
    }
    Ok(())
}

async fn boundary(State(owner): State<Owner>, request: Request, next: Next) -> Response {
    let mut response = match check(&owner, &request) {
        Ok(()) => next.run(request).await,
        Err(code) => code.into_response(),
    };
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "cross-origin-resource-policy",
        HeaderValue::from_static("same-origin"),
    );
    headers.insert(
        "cross-origin-opener-policy",
        HeaderValue::from_static("same-origin"),
    );
    headers.insert("content-security-policy", HeaderValue::from_static(
        "default-src 'none'; script-src 'self'; connect-src 'self'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
    ));
    response
}

async fn health(State(worker): State<worker::Worker>) -> StatusCode {
    if worker.healthy() {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    }
}

async fn command(
    State(worker): State<worker::Worker>,
    request: Request,
) -> Result<Json<Value>, StatusCode> {
    let bytes = to_bytes(request.into_body(), 64 * 1024)
        .await
        .map_err(|_| StatusCode::PAYLOAD_TOO_LARGE)?;
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| StatusCode::BAD_REQUEST)?;
    if !matches!(
        data["op"].as_str(),
        Some(
            "snapshot"
                | "brand"
                | "draft"
                | "edit"
                | "approve"
                | "schedule"
                | "reschedule"
                | "cancel"
                | "reopen"
                | "history"
                | "set_priority"
                | "search"
                | "purge"
                | "storage_stats"
        )
    ) {
        return Err(StatusCode::BAD_REQUEST);
    }
    worker.send(data).await.map(Json)
}
