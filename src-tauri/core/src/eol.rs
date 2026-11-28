//! Line-ending analysis and normalisation (architecture §5.4).

use crate::models::Eol;

/// Returns (majority EOL, mixed). Lone `\r` counts as LF. Ties and no breaks → LF.
pub fn analyze(text: &str) -> (Eol, bool) {
    let b = text.as_bytes();
    let (mut crlf, mut lf) = (0usize, 0usize);
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'\r' if b.get(i + 1) == Some(&b'\n') => {
                crlf += 1;
                i += 1;
            }
            b'\r' | b'\n' => lf += 1,
            _ => {}
        }
        i += 1;
    }
    (if crlf > lf { Eol::Crlf } else { Eol::Lf }, crlf > 0 && lf > 0)
}

/// Rewrites every `\r\n`, `\r` and `\n` as `eol`.
pub fn normalise(text: &str, eol: Eol) -> String {
    let sep = match eol {
        Eol::Lf => "\n",
        Eol::Crlf => "\r\n",
    };
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\r' => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                out.push_str(sep);
            }
            '\n' => out.push_str(sep),
            _ => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn majority_and_mixed() {
        assert_eq!(analyze("a\nb\n"), (Eol::Lf, false));
        assert_eq!(analyze("a\r\nb\r\n"), (Eol::Crlf, false));
        assert_eq!(analyze("a\r\nb\r\nc\n"), (Eol::Crlf, true));
        assert_eq!(analyze("a\r\nb\n"), (Eol::Lf, true));
        assert_eq!(analyze("no breaks"), (Eol::Lf, false));
        assert_eq!(analyze("a\rb\r\n"), (Eol::Lf, true));
    }

    #[test]
    fn normalise_all_styles() {
        assert_eq!(normalise("a\r\nb\rc\nd", Eol::Crlf), "a\r\nb\r\nc\r\nd");
        assert_eq!(normalise("a\r\nb\rc\nd", Eol::Lf), "a\nb\nc\nd");
        assert_eq!(normalise("a\n", Eol::Lf), "a\n");
        assert_eq!(normalise("no final newline", Eol::Crlf), "no final newline");
    }
}
