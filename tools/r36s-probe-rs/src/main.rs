use std::fs;
use std::process::Command;

fn read_text(path: &str) -> Option<String> {
    fs::read_to_string(path).ok()
}

fn command_text(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn first_value<'a>(text: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    text.lines().find_map(|line| {
        prefixes.iter().find_map(|prefix| {
            line.strip_prefix(prefix).map(str::trim)
        })
    })
}

fn parse_meminfo_kib(text: &str, key: &str) -> Option<u64> {
    text.lines().find_map(|line| {
        let (name, rest) = line.split_once(':')?;
        if name != key {
            return None;
        }
        rest.split_whitespace().next()?.parse().ok()
    })
}

fn json_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 8);
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

fn json_string(value: Option<String>) -> String {
    match value {
        Some(value) => format!("\"{}\"", json_escape(&value)),
        None => "null".to_string(),
    }
}

fn main() {
    let cpuinfo = read_text("/proc/cpuinfo").unwrap_or_default();
    let meminfo = read_text("/proc/meminfo").unwrap_or_default();
    let model = read_text("/proc/device-tree/model")
        .map(|s| s.replace('\0', "").trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| first_value(&cpuinfo, &["Model", "model name", "Hardware"]).map(str::to_string));
    let graphics_nodes = [
        "/dev/mali0",
        "/dev/mali",
        "/dev/dri/card0",
        "/dev/dri/renderD128",
    ]
    .iter()
    .filter(|path| fs::metadata(path).is_ok())
    .map(|path| format!("\"{}\"", path))
    .collect::<Vec<_>>()
    .join(", ");

    let mem_total = parse_meminfo_kib(&meminfo, "MemTotal");
    let mem_available = parse_meminfo_kib(&meminfo, "MemAvailable");
    let kernel = command_text("uname", &["-r"]);
    let glibc = command_text("getconf", &["GNU_LIBC_VERSION"]);
    let os_release = read_text("/etc/os-release")
        .and_then(|s| first_value(&s, &["PRETTY_NAME="]).map(|v| v.trim_matches('"').to_string()));

    println!("{{");
    println!("  \"schema\": \"darkz-r36s-probe/v1\",");
    println!("  \"probe_mode\": \"read-only\",");
    println!("  \"architecture\": {},", json_string(Some(std::env::consts::ARCH.to_string())));
    println!("  \"pointer_width\": {},", std::mem::size_of::<usize>() * 8);
    println!("  \"kernel_release\": {},", json_string(kernel));
    println!("  \"glibc\": {},", json_string(glibc));
    println!("  \"os\": {},", json_string(os_release));
    println!("  \"device_or_cpu_model\": {},", json_string(model));
    println!("  \"memory_total_kib\": {},", mem_total.map_or("null".to_string(), |v| v.to_string()));
    println!("  \"memory_available_kib\": {},", mem_available.map_or("null".to_string(), |v| v.to_string()));
    println!("  \"graphics_device_nodes\": [{}],", graphics_nodes);
    println!("  \"gles_version\": null,");
    println!("  \"vulkan_version\": null,");
    println!("  \"notes\": [");
    println!("    \"GLES and Vulkan are intentionally not inferred from device-node presence.\",");
    println!("    \"Run on the actual R36S to collect target facts; CI cross-compilation is not hardware validation.\"");
    println!("  ]");
    println!("}}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_meminfo_values() {
        let sample = "MemTotal:        1024000 kB\nMemAvailable:     512000 kB\n";
        assert_eq!(parse_meminfo_kib(sample, "MemTotal"), Some(1_024_000));
        assert_eq!(parse_meminfo_kib(sample, "MemAvailable"), Some(512_000));
        assert_eq!(parse_meminfo_kib(sample, "SwapTotal"), None);
    }

    #[test]
    fn escapes_json_strings() {
        assert_eq!(json_escape("a\"b\\c\n"), "a\\\"b\\\\c\\n");
    }
}
