//! CLI and Studio must resolve the same workspace before creating any files.
use std::{env, io, path::PathBuf};

pub fn default_database() -> io::Result<PathBuf> {
    let home = env::var_os("HOME").map(PathBuf::from);
    let root = env::var_os("LOCALAPPDATA")
        .or_else(|| env::var_os("XDG_DATA_HOME"))
        .map(PathBuf::from)
        .or_else(|| home.as_ref().map(|h| h.join(".local/share")))
        .ok_or_else(|| io::Error::other("Select a workspace with POSTRAL_DB"))?;
    let legacy = root.join("Postral").join("postral.db");
    #[cfg(target_os = "macos")]
    {
        let home = home.ok_or_else(|| io::Error::other("Missing HOME"))?;
        let preferred = home.join("Library/Application Support/Postral/postral.db");
        return select_mac(preferred, legacy);
    }
    #[cfg(not(target_os = "macos"))]
    Ok(legacy)
}

#[cfg(any(target_os = "macos", test))]
fn select_mac(preferred: PathBuf, legacy: PathBuf) -> io::Result<PathBuf> {
    if !preferred.is_absolute() || !legacy.is_absolute() {
        return Err(io::Error::other("Expected an absolute workspace path"));
    }
    if preferred == legacy || !legacy.try_exists()? {
        return Ok(preferred);
    }
    if preferred.try_exists()? {
        return Err(io::Error::other(
            "Two workspaces found. Select one with POSTRAL_DB",
        ));
    }
    Ok(legacy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mac_profile_selection_never_moves_or_overwrites_existing_data() {
        let root = env::temp_dir().join(format!("postral-profile-{}", std::process::id()));
        std::fs::create_dir(&root).unwrap();
        let current = root.join("preferred");
        let prior = root.join("prior");
        let choose = || select_mac(current.clone(), prior.clone());
        assert_eq!(choose().unwrap(), current);
        std::fs::write(&prior, b"old").unwrap();
        assert_eq!(choose().unwrap(), prior);
        std::fs::write(&current, b"new").unwrap();
        assert!(choose().is_err());
        assert_eq!(std::fs::read(&prior).unwrap(), b"old");
        assert_eq!(std::fs::read(&current).unwrap(), b"new");
        std::fs::remove_file(prior).unwrap();
        std::fs::remove_file(current).unwrap();
        std::fs::remove_dir(root).unwrap();
    }
}
