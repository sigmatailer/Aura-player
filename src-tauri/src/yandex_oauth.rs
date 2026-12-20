use std::sync::atomic::{AtomicU64, Ordering};
static GENERATION: AtomicU64 = AtomicU64::new(0);
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tauri::{AppHandle, Emitter};

const CLIENT_ID: &str = "23cabbbdc6cd418abb4b39c32c41195d";
const CLIENT_SECRET: &str = "53bc75238f0c4d08a118e51fe9203300";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCodeResponse {
    #[serde(skip_serializing)]
    pub device_code: String,
    pub user_code: String,
    #[serde(default, alias = "verification_uri")]
    pub verification_url: String,
    pub expires_in: u64,
    #[serde(default)]
    pub interval: u64,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    pub access_token: Option<String>,
    pub error: Option<String>,
    #[allow(dead_code)]
    pub error_description: Option<String>,
}

#[tauri::command]
pub async fn start_yandex_oauth(app: AppHandle) -> Result<DeviceCodeResponse, String> {
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(18))
        .build()
        .map_err(|e| e.to_string())?;

    let mut params = HashMap::new();
    params.insert("client_id", CLIENT_ID);

    let res = client
        .post("https://oauth.yandex.ru/device/code")
        .form(&params)
        .send()
        .await
        .map_err(|e| format!("Ошибка запроса кода устройства: {}", e))?;

    if !res.status().is_success() {
        let err_text = res.status();
        return Err(format!("Не удалось получить код устройства: {}", err_text));
    }

    let device_info: DeviceCodeResponse = res
        .json()
        .await
        .map_err(|e| format!("Ошибка обработки ответа Яндекса: {}", e))?;

    let device_code = device_info.device_code.clone();
    let mut poll_interval = if device_info.interval > 0 {
        device_info.interval
    } else {
        5
    };
    let app_clone = app.clone();

    // Spawn background poller that waits for user confirmation on https://oauth.yandex.ru/device
    tauri::async_runtime::spawn(async move {
        let poller = client;
        let start_time = std::time::Instant::now();
        let max_duration = std::time::Duration::from_secs(device_info.expires_in.min(600));

        while start_time.elapsed() < max_duration {
            tokio::time::sleep(std::time::Duration::from_secs(poll_interval)).await;

            let mut poll_params = HashMap::new();
            poll_params.insert("grant_type", "device_code");
            poll_params.insert("client_id", CLIENT_ID);
            poll_params.insert("client_secret", CLIENT_SECRET);
            poll_params.insert("code", &device_code);
            if GENERATION.load(Ordering::SeqCst) != generation {
                return;
            }

            let response = match poller
                .post("https://oauth.yandex.ru/token")
                .form(&poll_params)
                .send()
                .await
            {
                Ok(resp) if resp.status().as_u16() == 429 => {
                    poll_interval += 5;
                    continue;
                }
                Ok(resp) if !resp.status().is_server_error() => resp,
                _ => continue,
            };
            let Ok(data) = response.json::<TokenResponse>().await else {
                continue;
            };
            if GENERATION.load(Ordering::SeqCst) != generation {
                return;
            }
            if let Some(token) = data.access_token {
                let _ = app_clone.emit("yandex-token", token);
                return;
            }
            let message = match data.error.as_deref() {
                Some("authorization_pending") => continue,
                Some("slow_down") => {
                    poll_interval += 5;
                    continue;
                }
                Some("access_denied") => "Вход в Яндекс отменён",
                Some("invalid_grant" | "expired_token" | "bad_verification_code") => {
                    "Код устарел. Запросите новый"
                }
                Some("invalid_client" | "unauthorized_client") => {
                    "Яндекс отклонил приложение. Проверьте настройки OAuth"
                }
                _ => "Яндекс не подтвердил вход. Повторите попытку",
            };
            let _ = app_clone.emit("yandex-error", message);
            return;
        }
        if GENERATION.load(Ordering::SeqCst) == generation {
            let _ = app_clone.emit("yandex-error", "Время входа в Яндекс истекло");
        }
    });
    Ok(device_info)
}
