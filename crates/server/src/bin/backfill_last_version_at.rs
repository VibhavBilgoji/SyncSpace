//! One-off repair: sets `documents.last_version_at` from the versions that exist.
//! `cargo run -p server --bin backfill_last_version_at` is a dry run; add `--apply` to write.
//! Reads `MONGODB_URI` (required) and `MONGODB_DB` (default `syncspace`).

use std::process::ExitCode;

use mongodb::options::ClientOptions;
use server::db::versions::{Backfill, backfill_last_version_at};

async fn run(uri: &str, database: &str, apply: bool) -> Result<Backfill, mongodb::error::Error> {
    let mut options = ClientOptions::parse(uri).await?;
    options.app_name = Some("syncspace-backfill".to_string());
    let db = mongodb::Client::with_options(options)?.database(database);
    backfill_last_version_at(&db, apply).await
}

#[tokio::main]
async fn main() -> ExitCode {
    let _ = dotenvy::dotenv();
    let args: Vec<String> = std::env::args().skip(1).collect();
    let apply = match args.as_slice() {
        [] => false,
        [flag] if flag == "--apply" => true,
        _ => {
            eprintln!("usage: backfill_last_version_at [--apply]");
            return ExitCode::from(2);
        }
    };
    let Ok(uri) = std::env::var("MONGODB_URI") else {
        eprintln!("MONGODB_URI is not set (put it in the environment or in .env)");
        return ExitCode::from(2);
    };
    let database = std::env::var("MONGODB_DB").unwrap_or_else(|_| "syncspace".to_string());
    match run(&uri, &database, apply).await {
        Ok(report) => {
            println!(
                "{}: database \"{database}\": {} documents, {} with versions, {} with a missing or old last_version_at, {} updated",
                if apply { "applied" } else { "dry run" },
                report.documents,
                report.with_versions,
                report.stale,
                report.updated
            );
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("the backfill failed: {error}");
            ExitCode::FAILURE
        }
    }
}
