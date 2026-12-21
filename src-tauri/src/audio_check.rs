// Count MPEG Layer III frames rather than trusting Content-Length or a filename.
// Handles CBR/VBR, ID3 artwork and MPEG 1/2/2.5.
fn frame(h: &[u8]) -> Option<(usize, f64)> {
    if h.len() < 4 || h[0] != 255 || h[1] & 0xe6 != 0xe2 {
        return None;
    }
    let version = (h[1] >> 3) & 3;
    if version == 1 {
        return None;
    }
    let rate = [44100, 48000, 32000].get(((h[2] >> 2) & 3) as usize)?
        / match version {
            3 => 1,
            2 => 2,
            _ => 4,
        };
    let rates = if version == 3 {
        [
            0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
        ]
    } else {
        [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
    };
    let bitrate = *rates.get((h[2] >> 4) as usize)?;
    if bitrate == 0 {
        return None;
    }
    let samples = if version == 3 { 1152 } else { 576 };
    Some((
        samples * 125 * bitrate / rate + ((h[2] >> 1) & 1) as usize,
        samples as f64 / rate as f64,
    ))
}

pub fn matches(bytes: &[u8], duration: Option<f64>) -> bool {
    let mut pos = 0;
    if bytes.starts_with(b"ID3") && bytes.len() >= 10 {
        pos = 10
            + bytes[6..10]
                .iter()
                .fold(0usize, |n, b| (n << 7) | (b & 127) as usize);
    }
    let mut seconds = 0.;
    let mut skipped = 0;
    while pos < bytes.len() && skipped < 8192 {
        match frame(&bytes[pos..]) {
            Some((size, time)) if pos + size <= bytes.len() => {
                seconds += time;
                pos += size;
            }
            _ => {
                pos += 1;
                skipped += 1;
            }
        }
    }
    match duration {
        Some(d) if d > 0. => seconds > 0. && (seconds - d).abs() <= 2.0_f64.max(d * 0.025),
        _ => seconds > 35.,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn promo_and_bad_cache() {
        let mut frame = vec![0; 417];
        frame[..4].copy_from_slice(&[255, 251, 144, 0]);
        assert!(!matches(&frame.repeat(1150), Some(185.)));
        assert!(!matches(&frame.repeat(7100), Some(110.)));
        assert!(matches(&frame.repeat(7100), Some(185.)));
        assert!(matches(&frame.repeat(460), Some(12.)));
        assert!(!matches(&vec![0; 2000000], Some(185.)));
    }
}
