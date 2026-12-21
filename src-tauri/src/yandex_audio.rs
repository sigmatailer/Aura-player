fn yandex_file_info_sign(
    ts: u64,
    track_id: &str,
    quality: &str,
    codecs: &str,
    transports: &str,
) -> String {
    use base64::Engine;
    use hmac::{Hmac, Mac};
    let msg = format!(
        "{}{}{}{}{}",
        ts,
        track_id,
        quality,
        codecs.replace(',', ""),
        transports
    );
    let mut mac =
        <Hmac<sha2::Sha256> as Mac>::new_from_slice(b"kzqU4XhfCaY6B6JTHODeq5").expect("hmac key");
    mac.update(msg.as_bytes());
    let full = base64::engine::general_purpose::STANDARD.encode(mac.finalize().into_bytes());
    full[..full.len().saturating_sub(1)].to_string()
}

use super::{audio_check, format_yandex_auth_header};
use serde_json::Value;

pub fn status(code: u16) -> Result<(), &'static str> {
    match code {
        200..=299 => Ok(()),
        401 => Err("auth_required"),
        403 => Err("access_denied"),
        429 => Err("rate_limit"),
        _ => Err("network"),
    }
}

fn sources<'a>(result: &'a Value, id: &str) -> Result<Vec<&'a str>, &'static str> {
    let info = result
        .get("downloadInfo")
        .or_else(|| result.get("fileInfo"))
        .unwrap_or(result);
    if let Some(track) = info.get("trackId").or_else(|| result.get("trackId")) {
        if !track
            .as_str()
            .map(|s| s.split(':').next() == Some(id))
            .unwrap_or_else(|| track.to_string() == id)
        {
            return Err("wrong_audio");
        }
    }
    if info["preview"] == true || info["isPreview"] == true {
        return Err("preview_only");
    }
    if info["codec"] != "mp3"
        || !info["key"].as_str().unwrap_or("").is_empty()
        || info["transport"].as_str().is_some_and(|s| s != "raw")
    {
        return Err("unsupported");
    }
    let mut urls = Vec::new();
    for url in info["urls"]
        .as_array()
        .into_iter()
        .flatten()
        .chain(std::iter::once(&info["url"]))
        .filter_map(Value::as_str)
    {
        if url.starts_with("https://") && !urls.contains(&url) {
            urls.push(url)
        }
    }
    if urls.is_empty() {
        Err("unsupported")
    } else {
        Ok(urls)
    }
}

pub async fn fetch(
    client: &reqwest::Client,
    id: &str,
    token: &str,
    duration: Option<f64>,
) -> Result<Vec<u8>, &'static str> {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "network")?
        .as_secs();
    let quality = "hq";
    let codecs = "mp3";
    let transports = "raw";
    let sign = yandex_file_info_sign(ts, id, quality, codecs, transports);
    let mut api =
        reqwest::Url::parse("https://api.music.yandex.net/get-file-info").map_err(|_| "network")?;
    api.query_pairs_mut()
        .append_pair("ts", &ts.to_string())
        .append_pair("trackId", id)
        .append_pair("quality", quality)
        .append_pair("codecs", codecs)
        .append_pair("transports", transports)
        .append_pair("sign", &sign);
    let resp = client
        .get(api)
        .header("Authorization", format_yandex_auth_header(token))
        .header("X-Yandex-Music-Client", "YandexMusicAndroid/24023231")
        .send()
        .await
        .map_err(|_| "network")?;

    status(resp.status().as_u16())?;
    let json: Value = resp.json().await.map_err(|_| "network")?;
    if matches!(
        json["error"]["name"].as_str(),
        Some("Unauthorized" | "not-authorized")
    ) {
        return Err("auth_required");
    }
    for url in sources(&json["result"], id)?.into_iter().take(2) {
        let Ok(response) = client.get(url).send().await else {
            continue;
        };
        if !response.status().is_success() {
            continue;
        }
        if let Ok(bytes) = response.bytes().await {
            if !audio_check::matches(&bytes, duration) {
                return Err("wrong_audio");
            }
            return Ok(bytes.to_vec());
        }
    }
    Err("network")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn checks_source() {
        let mut value = json!({"downloadInfo":{"trackId":12,"urls":["http://a","https://b","https://b"],"codec":"mp3"}});
        assert_eq!(sources(&value, "12").unwrap(), vec!["https://b"]);
        assert_eq!(sources(&value, "13"), Err("wrong_audio"));
        value["downloadInfo"]["preview"] = json!(true);
        assert_eq!(sources(&value, "12"), Err("preview_only"));
        assert!(sources(
            &json!({"codec":"mp3","transport":"encraw","url":"https://a"}),
            "12"
        )
        .is_err());
    }
    #[test]
    fn errors() {
        assert_eq!(status(401), Err("auth_required"));
        assert_eq!(status(403), Err("access_denied"));
        assert_eq!(status(429), Err("rate_limit"));
    }
}
