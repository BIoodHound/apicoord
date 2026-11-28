//! Text decode/encode for UTF-8, UTF-16LE, UTF-16BE (architecture §5.4). std only.

use crate::{
    error::{AppError, AppResult},
    models::TextEncoding,
};

const UNSUPPORTED: &str = "This file isn't UTF-8 or UTF-16 and can't be opened safely.";

#[derive(Debug, PartialEq, Eq)]
pub struct Decoded {
    pub text: String,
    pub encoding: TextEncoding,
    pub has_bom: bool,
}

pub fn decode(bytes: &[u8]) -> AppResult<Decoded> {
    let unsupported = || AppError::UnsupportedEncoding(UNSUPPORTED.into());
    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        let text = std::str::from_utf8(rest).map_err(|_| unsupported())?.to_string();
        return Ok(Decoded { text, encoding: TextEncoding::Utf8, has_bom: true });
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return Ok(Decoded {
            text: decode16(rest, u16::from_le_bytes)?,
            encoding: TextEncoding::Utf16Le,
            has_bom: true,
        });
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return Ok(Decoded {
            text: decode16(rest, u16::from_be_bytes)?,
            encoding: TextEncoding::Utf16Be,
            has_bom: true,
        });
    }
    let text = std::str::from_utf8(bytes).map_err(|_| unsupported())?.to_string();
    Ok(Decoded { text, encoding: TextEncoding::Utf8, has_bom: false })
}

fn decode16(bytes: &[u8], conv: fn([u8; 2]) -> u16) -> AppResult<String> {
    let unsupported = || AppError::UnsupportedEncoding(UNSUPPORTED.into());
    if bytes.len() % 2 != 0 {
        return Err(unsupported());
    }
    let units = bytes.chunks_exact(2).map(|c| conv([c[0], c[1]]));
    char::decode_utf16(units)
        .collect::<Result<String, _>>()
        .map_err(|_| unsupported())
}

pub fn encode(text: &str, encoding: TextEncoding, has_bom: bool) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len() + 4);
    match encoding {
        TextEncoding::Utf8 => {
            if has_bom {
                out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            }
            out.extend_from_slice(text.as_bytes());
        }
        TextEncoding::Utf16Le => {
            if has_bom {
                out.extend_from_slice(&[0xFF, 0xFE]);
            }
            text.encode_utf16().for_each(|u| out.extend_from_slice(&u.to_le_bytes()));
        }
        TextEncoding::Utf16Be => {
            if has_bom {
                out.extend_from_slice(&[0xFE, 0xFF]);
            }
            text.encode_utf16().for_each(|u| out.extend_from_slice(&u.to_be_bytes()));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_every_encoding() {
        let text = "openapi: 3.1.0\r\ninfo: {title: héllo 🌍}\n";
        for (enc, bom) in [
            (TextEncoding::Utf8, false),
            (TextEncoding::Utf8, true),
            (TextEncoding::Utf16Le, true),
            (TextEncoding::Utf16Be, true),
        ] {
            let bytes = encode(text, enc, bom);
            let d = decode(&bytes).unwrap();
            assert_eq!(d, Decoded { text: text.into(), encoding: enc, has_bom: bom });
            assert_eq!(encode(&d.text, d.encoding, d.has_bom), bytes);
        }
    }

    #[test]
    fn rejects_latin1_and_malformed_utf16() {
        assert!(matches!(decode(b"caf\xe9: 1"), Err(AppError::UnsupportedEncoding(_))));
        assert!(matches!(decode(&[0xFF, 0xFE, 0x61]), Err(AppError::UnsupportedEncoding(_))));
        assert!(matches!(decode(&[0xFF, 0xFE, 0x00, 0xD8]), Err(AppError::UnsupportedEncoding(_))));
    }

    #[test]
    fn empty_file_is_utf8() {
        let d = decode(b"").unwrap();
        assert_eq!((d.text.as_str(), d.encoding, d.has_bom), ("", TextEncoding::Utf8, false));
    }
}
