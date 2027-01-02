use axum::http::StatusCode;
use serde_json::Value;
use std::{
    fs::{DirBuilder, File},
    io,
    path::Path,
    sync::{
        Arc, Mutex,
        mpsc::{self, RecvTimeoutError, SyncSender},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
use tokio::sync::oneshot;

const PERIOD: Duration = Duration::from_secs(3);
type Reply = Result<Value, StatusCode>;
type Task = (Value, oneshot::Sender<Reply>);

#[derive(Clone)]
pub struct Worker {
    queue: SyncSender<Task>,
    heartbeat: Arc<Mutex<Option<Instant>>>,
}

impl Worker {
    pub fn healthy(&self) -> bool {
        self.heartbeat
            .lock()
            .is_ok_and(|last| last.is_some_and(|at| at.elapsed() < PERIOD * 4))
    }

    pub async fn send(&self, data: Value) -> Reply {
        let (send, receive) = oneshot::channel();
        self.queue
            .try_send((data, send))
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        receive.await.map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?
    }
}

// A single bounded mailbox keeps synchronous SQLite work off Axum's runtime.
// Tick deadlines are checked even under a continuous stream of requests.
pub fn start(dir: &Path) -> Result<(Worker, JoinHandle<()>), super::Error> {
    let mut builder = DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
        builder.mode(0o700);
        if dir.exists() && dir.metadata()?.permissions().mode() & 0o077 != 0 {
            return Err("POSTRAL_SERVER_HOME must be owner-only".into());
        }
    }
    builder.recursive(true).create(dir)?;
    let lock = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("personal.lock"))?;
    lock.try_lock()
        .map_err(|_| io::Error::other("Personal profile is already in use or cannot be locked"))?;
    let mut db = postral::open(&dir.join("personal.sqlite3")).map_err(io::Error::other)?;
    let _ = postral::recover_now(&mut db).map_err(io::Error::other)?;
    let (queue, incoming) = mpsc::sync_channel::<Task>(16);
    let heartbeat = Arc::new(Mutex::new(None));
    let worker = Worker {
        queue,
        heartbeat: heartbeat.clone(),
    };
    let thread = thread::Builder::new()
        .name("postral-personal-worker".into())
        .spawn(move || {
            let _guard = lock;
            let mut deadline = Instant::now();
            loop {
                if Instant::now() >= deadline {
                    let result = postral::tick(&mut db);
                    let now = Instant::now();
                    *heartbeat.lock().expect("heartbeat") = result.is_ok().then_some(now);
                    deadline = now + PERIOD;
                }
                match incoming.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                    Ok((data, reply)) => {
                        let result =
                            postral::dispatch(&mut db, data).map_err(|reason| {
                                match reason.as_str() {
                                    "invalid" => StatusCode::BAD_REQUEST,
                                    "conflict" => StatusCode::CONFLICT,
                                    "busy" => StatusCode::SERVICE_UNAVAILABLE,
                                    _ => StatusCode::INTERNAL_SERVER_ERROR,
                                }
                            });
                        let _ = reply.send(result);
                    }
                    Err(RecvTimeoutError::Timeout) => continue,
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
        })?;
    Ok((worker, thread))
}
