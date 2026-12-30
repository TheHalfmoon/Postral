use rusqlite::Connection;
fn main()->rusqlite::Result<()>{
let db="durability-test.db"; let mut c=Connection::open(db)?;
c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; DROP TABLE IF EXISTS jobs; CREATE TABLE jobs(scope TEXT, seq INTEGER,state TEXT,PRIMARY KEY(scope,seq));")?;
let t=std::time::Instant::now();
let tx=c.transaction()?;
{let mut q=tx.prepare("INSERT INTO jobs VALUES ('alpha',?,'due')")?;for i in 0..100000 {q.execute([i])?;}}
tx.commit()?;
println!("insert_ms={} sqlite={}",t.elapsed().as_millis(),rusqlite::version());
let n=c.execute("update jobs set state='inflight' where seq=1 and state='due'",[])?;
drop(c);
let c=Connection::open(db)?;
let duplicate=c.execute("update jobs set state='inflight' where seq=1 and state='due'",[])?;
let isolated=c.execute("update jobs set state='canceled' where scope='beta'",[])?;
let recover=c.execute("update jobs set state='uncertain' where state='inflight'",[])?;
assert_eq!((n,duplicate,isolated,recover),(1,0,0,1));
println!("claim={n} duplicate={duplicate} bleed={isolated} held={recover}");
Ok(())}
