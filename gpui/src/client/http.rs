/// Converts a WebSocket URL (`ws://h:p/ws` or `wss://h:p/ws`) to HTTP base (`http://h:p`).
pub fn http_base_of(ws_url: &str) -> String {
    let http = if let Some(rest) = ws_url.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = ws_url.strip_prefix("ws://") {
        format!("http://{rest}")
    } else {
        ws_url.to_string()
    };
    let start = http.find("://").map(|i| i + 3).unwrap_or(0);
    match http[start..].find('/') {
        Some(rel) => http[..start + rel].to_string(),
        None => http,
    }
}

/// Exchanges a 6-digit PIN for an auth token via `POST /pair`.
pub fn exchange_pin(ws_url: &str, pin: &str) -> Result<crate::launch::HubEndpoint, String> {
    let pin: String = pin.chars().filter(|c| !c.is_whitespace()).collect();
    if pin.is_empty() {
        return Err("El PIN está vacío.".to_string());
    }
    let url = format!("{}/pair", http_base_of(ws_url));
    let body = serde_json::json!({ "pin": pin }).to_string();
    let mut res = ureq::post(&url)
        .header("content-type", "application/json")
        .send(body)
        .map_err(|e| format!("No se pudo emparejar: {e}"))?;
    let raw = res
        .body_mut()
        .read_to_vec()
        .map_err(|e| format!("Error leyendo respuesta del hub: {e}"))?;
    let value: serde_json::Value = serde_json::from_slice(&raw)
        .map_err(|e| format!("Respuesta inválida del hub: {e}"))?;
    if let Some(error) = value.get("error").and_then(|v| v.as_str()) {
        return Err(error.to_string());
    }
    let token = value
        .get("token")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "El hub no devolvió un token.".to_string())?;
    Ok(crate::launch::HubEndpoint {
        url: ws_url.to_string(),
        token: token.to_string(),
    })
}

/// Downloads raw bytes from an absolute HTTP(S) URL (e.g. signed evidence link).
pub fn fetch_bytes(url: &str) -> Result<Vec<u8>, String> {
    let mut res = ureq::get(url)
        .call()
        .map_err(|e| format!("HTTP error: {e}"))?;
    res.body_mut()
        .read_to_vec()
        .map_err(|e| format!("Error leyendo respuesta HTTP: {e}"))
}
