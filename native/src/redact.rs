//! Sensitive log redaction for tokens, cookies, credentials and draft bodies (PR-PRIV-3506).

/// Redact bearer tokens, authorization/cookie headers, credential key-value pairs and inline secrets.
pub fn redact_line(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while !rest.is_empty() {
        if let Some(next) = strip_prefix_ci(rest, "bearer ") {
            out.push_str("Bearer [REDACTED]");
            rest = skip_token(next);
            continue;
        }
        let mut matched_key = false;
        for key in [
            "authorization=",
            "authorization:",
            "cookie=",
            "cookie:",
            "token=",
            "token:",
            "password=",
            "password:",
            "apikey=",
            "apikey:",
            "secret=",
            "secret:",
            "prl_",
        ] {
            if let Some(after) = strip_prefix_ci(rest, key) {
                if key == "prl_" {
                    out.push_str("[REDACTED_TOKEN]");
                    rest = skip_token(after);
                } else {
                    out.push_str(&rest[..key.len()]);
                    let trimmed = after.trim_start_matches(' ');
                    let spaces = after.len() - trimmed.len();
                    for _ in 0..spaces {
                        out.push(' ');
                    }
                    if key.starts_with("authorization") {
                        if let Some(after_bearer) = strip_prefix_ci(trimmed, "bearer ") {
                            out.push_str("Bearer [REDACTED]");
                            rest = skip_token(after_bearer.trim_start_matches(' '));
                            matched_key = true;
                            break;
                        }
                    }
                    out.push_str("[REDACTED]");
                    rest = skip_value(trimmed);
                }
                matched_key = true;
                break;
            }
        }
        if matched_key {
            continue;
        }
        let ch = rest.chars().next().unwrap();
        out.push(ch);
        rest = &rest[ch.len_utf8()..];
    }
    out
}

fn strip_prefix_ci<'a>(text: &'a str, lower_prefix: &str) -> Option<&'a str> {
    if text.len() < lower_prefix.len() || !text.is_char_boundary(lower_prefix.len()) {
        return None;
    }
    if text[..lower_prefix.len()].eq_ignore_ascii_case(lower_prefix) {
        Some(&text[lower_prefix.len()..])
    } else {
        None
    }
}

fn skip_token(s: &str) -> &str {
    let idx = s
        .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | ',' | ';' | '&' | ')' | '}'))
        .unwrap_or(s.len());
    &s[idx..]
}

fn skip_value(s: &str) -> &str {
    if let Some(quoted) = s.strip_prefix('"') {
        if let Some(end) = quoted.find('"') {
            return &quoted[end + 1..];
        }
        return "";
    }
    skip_token(s)
}

#[cfg(test)]
mod tests {
    use super::redact_line;

    #[test]
    fn redacts_tokens_passwords_and_cookies_while_preserving_context() {
        let sample = "HTTP 401 Authorization: Bearer eyJhbGciOi.secret.sig cookie=auth=abc123; password=\"hunter2\" token=prl_deadbeef1234";
        let clean = redact_line(sample);
        assert!(!clean.contains("eyJhbGciOi"));
        assert!(!clean.contains("abc123"));
        assert!(!clean.contains("hunter2"));
        assert!(!clean.contains("deadbeef1234"));
        assert!(clean.contains("HTTP 401"));
        assert!(clean.contains("[REDACTED]"));
    }
}
