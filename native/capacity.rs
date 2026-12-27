//! Linux admission for optional executable ranks. Mapped checkpoint pages
//! compete with these anonymous pages, so do not spend reclaimable file cache.
use std::{
    fs,
    io::{self, Error, ErrorKind},
    path::Path,
};

fn invalid() -> Error {
    Error::from(ErrorKind::InvalidData)
}
fn number(s: &str) -> io::Result<usize> {
    s.trim().parse().map_err(|_| invalid())
}
fn field(info: &str, key: &str) -> io::Result<usize> {
    let line = info
        .lines()
        .find_map(|l| l.strip_prefix(key))
        .ok_or_else(invalid)?;
    number(line.trim().strip_suffix(" kB").ok_or_else(invalid)?)?
        .checked_mul(1024)
        .ok_or_else(invalid)
}
// An underfunded host can recall ranks already resident at the last join.
fn limit(live: usize, capacity: usize, used: usize) -> usize {
    if used > capacity {
        live.saturating_sub(used - capacity)
    } else {
        live.saturating_add(capacity - used)
    }
}
fn hierarchy(root: &Path, group: &str, live: usize, mut grant: usize) -> io::Result<usize> {
    let rel = Path::new(group).strip_prefix("/").map_err(|_| invalid())?;
    if rel
        .components()
        .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return Err(invalid());
    }
    for ancestor in rel.ancestors() {
        let dir = root.join(ancestor);
        let mut bound = None;
        for file in ["memory.max", "memory.high"] {
            match fs::read_to_string(dir.join(file)) {
                Ok(v) if v.trim() == "max" => (),
                Ok(v) => {
                    let n = number(&v)?;
                    bound = Some(bound.map_or(n, |v: usize| v.min(n)));
                }
                Err(e) if e.kind() == ErrorKind::NotFound && dir.is_dir() => (),
                Err(e) => return Err(e),
            }
        }
        if let Some(capacity) = bound {
            let used = number(&fs::read_to_string(dir.join("memory.current"))?)?;
            grant = grant.min(limit(live, capacity, used));
        }
    }
    Ok(grant)
}
pub(crate) fn grant(live: usize) -> io::Result<usize> {
    let mem = fs::read_to_string("/proc/meminfo")?;
    let free = field(&mem, "MemFree:")?;
    let available = field(&mem, "MemAvailable:")?;
    let reserve = number(&fs::read_to_string("/proc/sys/vm/min_free_kbytes")?)?
        .checked_mul(1024)
        .ok_or_else(invalid)?;
    let bound = limit(live, free, reserve).min(live.saturating_add(available));
    let membership = fs::read_to_string("/proc/self/cgroup")?;
    let path = membership
        .lines()
        .find_map(|l| l.strip_prefix("0::"))
        .ok_or_else(invalid)?;
    hierarchy(Path::new("/sys/fs/cgroup"), path, live, bound)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pressure_recalls_unpinned_storage() {
        assert_eq!(limit(50, 100, 70), 80);
        assert_eq!(limit(50, 100, 120), 30);
        assert_eq!(limit(50, 100, 180), 0);
        assert_eq!(field("MemFree:  45 kB", "MemFree:").unwrap(), 45 * 1024);
        assert!(field("MemFree: 45", "MemFree:").is_err());
    }
    #[test]
    fn ancestors_compete_with_all_descendants() {
        let root = std::env::temp_dir().join(format!("prism-limit-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let child = root.join("a");
        fs::create_dir(&child).unwrap();
        fs::write(root.join("memory.high"), "400").unwrap();
        fs::write(root.join("memory.max"), "max").unwrap();
        fs::write(root.join("memory.current"), "420").unwrap();
        fs::write(child.join("memory.max"), "380").unwrap();
        fs::write(child.join("memory.current"), "300").unwrap();
        assert_eq!(hierarchy(&root, "/a", 50, 200).unwrap(), 30);
        fs::write(root.join("memory.high"), "max").unwrap();
        assert_eq!(hierarchy(&root, "/a", 50, 200).unwrap(), 130);
        assert_eq!(hierarchy(&root, "/a", 50, 70).unwrap(), 70);
        fs::write(child.join("memory.current"), "invalid").unwrap();
        assert!(hierarchy(&root, "/a", 50, 70).is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
