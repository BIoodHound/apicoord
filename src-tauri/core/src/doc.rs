//! Document-level helpers: open from bytes, encode an edited save (architecture §5.1, §5.4).

use crate::{
    eol,
    error::AppResult,
    models::{Eol, OpenApiVersion, TextEncoding},
    sniff, textcodec,
};

#[derive(Debug)]
pub struct OpenedDoc {
    pub text: String,
    pub encoding: TextEncoding,
    pub has_bom: bool,
    pub eol: Eol,
    pub mixed_eol: bool,
    pub openapi_version: Option<OpenApiVersion>,
}

pub fn open_bytes(bytes: &[u8]) -> AppResult<OpenedDoc> {
    let d = textcodec::decode(bytes)?;
    let (eol, mixed_eol) = eol::analyze(&d.text);
    let openapi_version = sniff::openapi_version(&d.text);
    Ok(OpenedDoc {
        text: d.text,
        encoding: d.encoding,
        has_bom: d.has_bom,
        eol,
        mixed_eol,
        openapi_version,
    })
}

/// Bytes for an edited save: normalise to the document's EOL, then encode.
pub fn encode_edited(text: &str, encoding: TextEncoding, has_bom: bool, eol: Eol) -> Vec<u8> {
    textcodec::encode(&eol::normalise(text, eol), encoding, has_bom)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn decodes_losslessly(bytes: &[u8]) {
        let d = open_bytes(bytes).unwrap();
        assert_eq!(textcodec::encode(&d.text, d.encoding, d.has_bom), bytes);
    }

    #[test]
    fn eol_and_encoding_variants_round_trip() {
        decodes_losslessly(b"openapi: 3.1.0\ninfo: {}\n");
        decodes_losslessly(b"openapi: 3.1.0\r\ninfo: {}\r\n");
        decodes_losslessly(b"a: 1\r\nb: 2\r\nc: 3\nd: 4");
        decodes_losslessly(&[&[0xEF, 0xBB, 0xBF][..], b"a: 1\n"].concat());
        decodes_losslessly(&textcodec::encode("a: 1\r\n", TextEncoding::Utf16Le, true));
    }

    #[test]
    fn edited_save_keeps_encoding_bom_and_majority_eol() {
        let orig = textcodec::encode("a: 1\r\nb: 2\r\nc: 3\n", TextEncoding::Utf16Le, true);
        let d = open_bytes(&orig).unwrap();
        assert_eq!((d.eol, d.mixed_eol), (Eol::Crlf, true));
        let out = encode_edited("a: 1\nb: 2\nc: 4\nd: 5", d.encoding, d.has_bom, d.eol);
        let back = open_bytes(&out).unwrap();
        assert_eq!(back.text, "a: 1\r\nb: 2\r\nc: 4\r\nd: 5");
        assert_eq!(
            (back.encoding, back.has_bom, back.mixed_eol),
            (TextEncoding::Utf16Le, true, false)
        );
    }
}
