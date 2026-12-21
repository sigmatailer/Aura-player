use crate::{audio_check, get_soundcloud_stream, search_soundcloud};
use std::time::Duration;

// A replacement must match the requested recording, not just be the first search result.
fn key(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

async fn part(client: &reqwest::Client, url: Option<&&str>) -> Option<Vec<u8>> {
    let Some(url) = url else { return Some(vec![]) };
    let host = url.strip_prefix("https://")?.split('/').next()?;
    if !(host.ends_with(".sndcdn.com") || host=="playback.media-streaming.soundcloud.cloud") || host.contains('@') {
        return None;
    }
    let bytes = client
        .get(*url)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .bytes()
        .await
        .ok()?;
    if bytes.len() < 8 || !matches!(&bytes[4..8], b"ftyp" | b"styp" | b"moof" | b"sidx") {
        return None;
    }
    Some(bytes.to_vec())
}

async fn audio(client: &reqwest::Client, url: &str, expected: f64) -> Option<Vec<u8>> {
    let bytes = client
        .get(url)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .bytes()
        .await
        .ok()?;
    if !bytes.starts_with(b"#EXTM3U") {
        return audio_check::matches(&bytes, Some(expected)).then(|| bytes.to_vec());
    }
    // Only public, unencrypted, complete fragmented MP4 playlists.
    let body = std::str::from_utf8(&bytes).ok()?;
    if body.contains("#EXT-X-KEY")
        || !body.contains("#EXT-X-ENDLIST")
        || body.contains("#EXT-X-BYTERANGE")
    {
        return None;
    }
    let init = body
        .lines()
        .find_map(|l| l.strip_prefix("#EXT-X-MAP:URI=\""))?
        .split('"')
        .next()?;
    let times = body
        .lines()
        .filter_map(|l| l.strip_prefix("#EXTINF:"))
        .map(|l| l.split(',').next()?.parse::<f64>().ok())
        .collect::<Option<Vec<_>>>()?;
    let urls = body
        .lines()
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect::<Vec<_>>();
    if urls.is_empty()
        || urls.len() > 180
        || urls.len() != times.len()
        || (times.iter().sum::<f64>() - expected).abs() > 4.0
    {
        return None;
    }
    let mut out = part(client, Some(&init)).await?;
    for group in urls.chunks(4) {
        let (a, b, c, d) = tokio::join!(
            part(client, group.first()),
            part(client, group.get(1)),
            part(client, group.get(2)),
            part(client, group.get(3))
        );
        for data in [a, b, c, d] {
            out.extend(data?)
        }
        if out.len() > 60_000_000 {
            return None;
        }
    }
    Some(out)
}

pub async fn find(artist: &str, title: &str, duration: f64) -> Option<Vec<u8>> {
    let artist = artist.split(',').next()?.trim();
    let who = key(artist);
    let song = key(title);
    if who.is_empty() || song.is_empty() || duration <= 0. {
        return None;
    }
    let json = search_soundcloud(format!("{} - {}", artist, title))
        .await
        .ok()?;
    let parsed: serde_json::Value = serde_json::from_str(&json).ok()?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .ok()?;
    for row in parsed.as_array()? {
        let name = key(row["title"].as_str()?);
        let author = key(row["author"].as_str()?);
        if !(name == song && (author == who || author == format!("{}official", who))
            || name == format!("{}{}", who, song))
        {
            continue;
        }
        if (row["lengthSeconds"].as_f64()? - duration).abs() > 4. {
            continue;
        }
        if let Ok(url) = get_soundcloud_stream(
            row["videoId"].as_str()?.into(),
            row["clientId"].as_str()?.into(),
        )
        .await
        {
            if let Some(data) = audio(&client, &url, duration).await {
                return Some(data);
            }
        }
    }
    None
}
