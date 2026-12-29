use axum::{extract::Json, http::{HeaderMap, StatusCode, Uri}, response::IntoResponse, routing::post, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use vercel_runtime::axum::VercelLayer;
use vercel_runtime::Error;
use tower::ServiceBuilder;

#[derive(Debug, Deserialize)]
struct RenderRequest {
    #[serde(default = "default_title")]
    title: String,
    #[serde(default = "default_duration")]
    duration: u32,
    #[serde(default = "default_width")]
    width: u32,
    #[serde(default = "default_height")]
    height: u32,
    #[serde(default = "default_background")]
    background: String,
    #[serde(default = "default_accent")]
    accent: String,
}

#[derive(Debug, Serialize)]
struct RenderResponse {
    format: &'static str,
    duration: u32,
    width: u32,
    height: u32,
    svg: String,
}

fn default_title() -> String { "CPU 2D Animation".to_owned() }
fn default_duration() -> u32 { 10 }
fn default_width() -> u32 { 1280 }
fn default_height() -> u32 { 720 }
fn default_background() -> String { "#101827".to_owned() }
fn default_accent() -> String { "#5eead4".to_owned() }

fn valid_hex(value: &str) -> bool {
    value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit())
}

fn escape_xml(value: &str) -> String {
    value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

fn animation(request: RenderRequest) -> Result<RenderResponse, String> {
    if !(1..=60).contains(&request.duration) { return Err("duration must be between 1 and 60 seconds".to_owned()); }
    if !(320..=1920).contains(&request.width) || !(180..=1080).contains(&request.height) { return Err("width/height are outside the supported range".to_owned()); }
    if !valid_hex(&request.background) || !valid_hex(&request.accent) { return Err("background and accent must be #RRGGBB colors".to_owned()); }
    let title = escape_xml(&request.title);
    let svg = format!(r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">
  <title>{title}</title>
  <rect width="100%" height="100%" fill="{bg}"/>
  <circle cx="{cx}" cy="{cy}" r="{r}" fill="{accent}">
    <animate attributeName="cx" values="{left};{right};{left}" dur="{duration}s" repeatCount="indefinite"/>
    <animate attributeName="cy" values="{top};{bottom};{top}" dur="{duration}s" repeatCount="indefinite"/>
  </circle>
  <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="white" font-family="Arial, sans-serif" font-size="{font_size}px">{title}</text>
</svg>"#, w=request.width, h=request.height, title=title, bg=request.background, accent=request.accent, cx=request.width / 2, cy=request.height / 2, r=request.height / 10, left=request.width / 4, right=request.width * 3 / 4, top=request.height / 3, bottom=request.height * 2 / 3, duration=request.duration, font_size=request.height / 16);
    Ok(RenderResponse { format: "animated-svg", duration: request.duration, width: request.width, height: request.height, svg })
}

async fn render(headers: HeaderMap, Json(request): Json<RenderRequest>) -> impl IntoResponse {
    let expected = std::env::var("WORKER_SECRET").unwrap_or_default();
    let provided = headers.get("authorization").and_then(|v| v.to_str().ok()).unwrap_or_default();
    if expected.is_empty() || provided != format!("Bearer {expected}") { return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Unauthorized" }))).into_response(); }
    match animation(request) {
        Ok(result) => (StatusCode::OK, Json(result)).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({ "error": error }))).into_response(),
    }
}

async fn fallback(uri: Uri) -> impl IntoResponse { (StatusCode::NOT_FOUND, format!("Render endpoint is /api/render; received {}", uri.path())) }

#[tokio::main]
async fn main() -> Result<(), Error> {
    let router = Router::new().route("/", post(render)).route("/api/render", post(render)).fallback(fallback);
    let app = ServiceBuilder::new().layer(VercelLayer::new()).service(router);
    vercel_runtime::run(app).await
}
