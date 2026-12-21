use reqwest::{Client, RequestBuilder, Url};
use std::sync::OnceLock;
use uuid::Uuid;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

struct Session {
    log_id: Uuid,
    client_id: Uuid,
    device: String,
}

fn session() -> &'static Session {
    static SESSION: OnceLock<Session> = OnceLock::new();
    SESSION.get_or_init(|| Session {
        log_id: Uuid::new_v4(),
        client_id: Uuid::new_v4(),
        device: format!("os=Android; os_version=15; manufacturer=Google; model=Pixel 9; clid=2346618; device_id={}; uuid={}",Uuid::new_v4().simple(),Uuid::new_v4().simple()),
    })
}

pub fn api_url(value: &str) -> Result<Url, &'static str> {
    let url = Url::parse(value).map_err(|_| "invalid_api_url")?;
    if url.scheme() != "https"
        || url.host_str() != Some("api.music.yandex.net")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("invalid_api_url");
    }
    Ok(url)
}

pub fn headers(req: RequestBuilder) -> RequestBuilder {
    let identity = session();
    web(req)
        .header("X-Yandex-Music-Client", "Web")
        .header("X-Yandex-Log-OTID", identity.log_id.to_string())
        .header("X-Yandex-Music-Client-ID", identity.client_id.to_string())
        .header("X-Yandex-Music-Device", identity.device.as_str())
}

// Media links are separate from API requests. Never add authorization or device IDs here.
pub fn web(req: RequestBuilder) -> RequestBuilder {
    req.header("User-Agent", UA)
        .header("Origin", "https://music.yandex.ru")
        .header("Referer", "https://music.yandex.ru/")
}

pub fn download(client: &Client, id: &str) -> RequestBuilder {
    headers(client.get(format!(
        "https://api.music.yandex.net/tracks/{id}/download-info"
    )))
    .query(&[
        ("from", "web-main"),
        ("external-domain", "music.yandex.ru"),
        ("overloading", "false"),
    ])
}

pub fn xml_url(raw: &str) -> Result<Url, &'static str> {
    let mut url = Url::parse(raw).map_err(|_| "invalid_media_url")?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return Err("invalid_media_url");
    }
    // Preserve the host and the encoding/order of signed parameters.
    if url.path().contains("service-10-track") {
        url.set_path(&url.path().replace("service-10-track", "web-main"));
    }
    if let Some(q) = url.query() {
        let query = q
            .split('&')
            .map(|pair| match pair.split_once('=') {
                Some((name, "service-10-track")) => format!("{name}=web-main"),
                _ => pair.to_owned(),
            })
            .collect::<Vec<_>>()
            .join("&");
        url.set_query(Some(&query));
    }
    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn consistent_identity() {
        let c = Client::new();
        let a = download(&c, "123").build().unwrap();
        let b = headers(c.post("https://api.music.yandex.net/test"))
            .build()
            .unwrap();
        assert_eq!(a.url().as_str(),"https://api.music.yandex.net/tracks/123/download-info?from=web-main&external-domain=music.yandex.ru&overloading=false");
        let h = a.headers();
        assert_eq!(h["user-agent"], UA);
        assert_eq!(h["origin"], "https://music.yandex.ru");
        assert_eq!(h["referer"], "https://music.yandex.ru/");
        assert_eq!(h["x-yandex-music-client"], "Web");
        assert!(h["x-yandex-music-device"]
            .to_str()
            .unwrap()
            .contains("model=Pixel 9;"));
        for k in ["x-yandex-log-otid", "x-yandex-music-client-id"] {
            assert_eq!(h[k], b.headers()[k]);
            assert_eq!(
                Uuid::parse_str(h[k].to_str().unwrap())
                    .unwrap()
                    .get_version_num(),
                4
            );
        }
        assert_ne!(h["x-yandex-log-otid"], h["x-yandex-music-client-id"]);
    }
    #[test]
    fn media_is_separate() {
        let url=xml_url("https://example.org/a%20b/service-10-track?from=service-10-track&sig=x%2By%3D&x=abc-service-10-track").unwrap();
        assert_eq!(
            url.as_str(),
            "https://example.org/a%20b/web-main?from=web-main&sig=x%2By%3D&x=abc-service-10-track"
        );
        let req = web(Client::new().get(url)).build().unwrap();
        for k in [
            "authorization",
            "x-yandex-music-device",
            "x-yandex-music-client-id",
        ] {
            assert!(!req.headers().contains_key(k));
        }
        assert!(xml_url("http://example.org/test").is_err());
        assert!(api_url("https://api.music.yandex.net/account/status").is_ok());
        assert!(api_url("https://api.music.yandex.net.example.org/").is_err());
        assert!(api_url("https://api.music.yandex.net@other.org/").is_err());
    }
}
