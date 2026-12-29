use axum::{extract::Json, http::{HeaderMap, StatusCode, Uri}, response::IntoResponse, routing::post, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::fmt::Write;
use tower::ServiceBuilder;
use vercel_runtime::axum::VercelLayer;
use vercel_runtime::Error;

#[derive(Debug, Deserialize, Clone)]
struct RenderRequest {
    #[serde(default)] title: String,
    #[serde(default)] duration: u32,
    #[serde(default = "default_width")] width: u32,
    #[serde(default = "default_height")] height: u32,
    #[serde(default)] background: String,
    #[serde(default)] accent: String,
    #[serde(default)] scenes: Vec<Scene>,
    #[serde(default)] narration_url: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct Scene {
    #[serde(default = "default_scene_duration")] duration: u32,
    #[serde(default = "default_background")] background: String,
    #[serde(default)] subtitle: String,
    #[serde(default)] characters: Vec<Character>,
    #[serde(default)] props: Vec<Prop>,
}

#[derive(Debug, Deserialize, Clone)]
struct Character {
    #[serde(default = "default_character_name")] name: String,
    #[serde(default = "default_x")] x: f32,
    #[serde(default = "default_character_y")] y: f32,
    #[serde(default = "default_scale")] scale: f32,
    #[serde(default = "default_accent")] color: String,
    #[serde(default = "default_action")] action: String,
}

#[derive(Debug, Deserialize, Clone)]
struct Prop {
    #[serde(default = "default_prop_kind")] kind: String,
    #[serde(default = "default_x")] x: f32,
    #[serde(default = "default_prop_y")] y: f32,
    #[serde(default = "default_accent")] color: String,
}

#[derive(Debug, Serialize)]
struct RenderResponse { format: &'static str, duration: u32, width: u32, height: u32, svg: String, audio: Option<String> }

fn default_width() -> u32 { 1280 }
fn default_height() -> u32 { 720 }
fn default_scene_duration() -> u32 { 5 }
fn default_background() -> String { "#101827".to_owned() }
fn default_accent() -> String { "#5eead4".to_owned() }
fn default_x() -> f32 { 50.0 }
fn default_character_y() -> f32 { 68.0 }
fn default_prop_y() -> f32 { 78.0 }
fn default_scale() -> f32 { 1.0 }
fn default_character_name() -> String { "Character".to_owned() }
fn default_action() -> String { "idle".to_owned() }
fn default_prop_kind() -> String { "star".to_owned() }

fn escape_xml(value: &str) -> String { value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;") }
fn valid_hex(value: &str) -> bool { value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit()) }
fn pct(value: f32, max: u32) -> f32 { value / 100.0 * max as f32 }

fn character_svg(character: &Character, width: u32, height: u32, scene_start: u32, scene_duration: u32, total: u32) -> String {
    let x = pct(character.x, width);
    let y = pct(character.y, height);
    let scale = character.scale.clamp(0.3, 3.0);
    let color = if valid_hex(&character.color) { character.color.as_str() } else { "#5eead4" };
    let action = character.action.to_lowercase();
    let mut body = String::new();
    let _ = write!(body, r##"<g transform="translate({x:.1} {y:.1}) scale({scale:.2})">
      <animateTransform attributeName="transform" type="translate" values="{x:.1} {y:.1};{x:.1} {y2:.1};{x:.1} {y:.1}" begin="{start}s" dur="{dur}s" repeatCount="indefinite"/>
      <circle cx="0" cy="-72" r="34" fill="#ffd6b3" stroke="#172033" stroke-width="4"/>
      <path d="M-34-75 Q0-115 34-75 Q24-104 0-104 Q-24-104-34-75" fill="{color}"/>
      <circle cx="-12" cy="-72" r="4" fill="#172033"/><circle cx="12" cy="-72" r="4" fill="#172033"/>
      <path d="M-10-52 Q0-44 10-52" fill="none" stroke="#172033" stroke-width="3">
        <animate attributeName="d" values="M-10-52 Q0-44 10-52;M-10-52 Q0-60 10-52;M-10-52 Q0-44 10-52" begin="{start}s" dur="{mouth_dur}s" repeatCount="indefinite"/>
      </path>
      <rect x="-38" y="-36" width="76" height="86" rx="20" fill="{color}" stroke="#172033" stroke-width="4"/>
      <path d="M-38-18 L-78 24" stroke="#ffd6b3" stroke-width="16" stroke-linecap="round">
        <animateTransform attributeName="transform" type="rotate" values="0 -38 -18;{wave} -38 -18;0 -38 -18" begin="{start}s" dur="{arm_dur}s" repeatCount="indefinite"/>
      </path>
      <path d="M38-18 L78 24" stroke="#ffd6b3" stroke-width="16" stroke-linecap="round"/>
      <path d="M-18 50 L-24 92 M18 50 L24 92" stroke="#172033" stroke-width="16" stroke-linecap="round">
        <animateTransform attributeName="transform" type="rotate" values="0 -18 50;{leg} -18 50;0 -18 50" begin="{start}s" dur="{leg_dur}s" repeatCount="indefinite"/>
      </path>
    </g>"##, x=x, y=y, y2=y+3.0, scale=scale, color=color, start=scene_start, dur=total.max(scene_duration), mouth_dur=if action == "talk" { "0.35s" } else { "2s" }, arm_dur=if action == "wave" { "0.8s" } else { "3s" }, leg_dur=if action == "walk" { "0.5s" } else { "3s" }, wave=if action == "wave" { "-35" } else { "0" }, leg=if action == "walk" { "18" } else { "0" });
    body
}

fn prop_svg(prop: &Prop, width: u32, height: u32) -> String {
    let x = pct(prop.x, width); let y = pct(prop.y, height); let color = if valid_hex(&prop.color) { prop.color.as_str() } else { "#5eead4" };
    match prop.kind.to_lowercase().as_str() {
        "tree" => format!(r##"<g transform="translate({x:.1} {y:.1})"><rect x="-10" y="-80" width="20" height="80" fill="#8b5a2b"/><circle cx="0" cy="-100" r="48" fill="{color}"/></g>"##),
        "cloud" => format!(r##"<g transform="translate({x:.1} {y:.1})" fill="{color}" opacity=".8"><circle cx="-35" cy="0" r="28"/><circle cx="0" cy="-15" r="38"/><circle cx="38" cy="0" r="28"/><rect x="-40" y="0" width="80" height="28" rx="14"/></g>"##),
        _ => format!(r##"<path d="M{x:.1} {y:.1} l12 28 30 3-23 19 7 30-26-16-26 16 7-30-23-19 30-3z" fill="{color}"/>"##),
    }
}

fn render_svg(request: RenderRequest) -> Result<RenderResponse, String> {
    let width = request.width; let height = request.height;
    if !(320..=1920).contains(&width) || !(180..=1080).contains(&height) { return Err("width/height are outside the supported range".to_owned()); }
    let mut scenes = request.scenes;
    if scenes.is_empty() { scenes.push(Scene { duration: if request.duration == 0 { 10 } else { request.duration.min(60) }, background: if valid_hex(&request.background) { request.background.clone() } else { default_background() }, subtitle: request.title.clone(), characters: vec![Character { name: "Hero".to_owned(), x: 50.0, y: 68.0, scale: 1.0, color: if valid_hex(&request.accent) { request.accent.clone() } else { default_accent() }, action: "wave".to_owned() }], props: vec![Prop { kind: "cloud".to_owned(), x: 80.0, y: 22.0, color: "#dbeafe".to_owned() }] }); }
    let total: u32 = scenes.iter().map(|scene| scene.duration.max(1)).sum();
    if total > 60 { return Err("total scene duration cannot exceed 60 seconds".to_owned()); }
    let mut svg = format!(r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}"><title>{}</title>"##, escape_xml(&request.title));
    let mut start = 0;
    for scene in &scenes {
        let bg = if valid_hex(&scene.background) { scene.background.as_str() } else { "#101827" };
        let end = start + scene.duration.max(1);
        let _ = write!(svg, r##"<g opacity="0"><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.9;1" begin="{start}s" dur="{dur}s" fill="freeze"/><rect width="100%" height="100%" fill="{bg}"/>"##, start=start, dur=total, bg=bg);
        for prop in &scene.props { svg.push_str(&prop_svg(prop, width, height)); }
        for character in &scene.characters { svg.push_str(&character_svg(character, width, height, start, scene.duration, total)); }
        if !scene.subtitle.is_empty() { let _ = write!(svg, r##"<rect x="5%" y="86%" width="90%" height="9%" rx="18" fill="#000" opacity=".6"/><text x="50%" y="91.5%" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-size="{size}px">{subtitle}</text>"##, size=height/28, subtitle=escape_xml(&scene.subtitle)); }
        svg.push_str("</g>"); start = end;
    }
    svg.push_str("</svg>");
    Ok(RenderResponse { format: "animated-svg", duration: total, width, height, svg, audio: request.narration_url })
}

async fn render(headers: HeaderMap, Json(request): Json<RenderRequest>) -> impl IntoResponse {
    let expected = std::env::var("WORKER_SECRET").unwrap_or_default();
    let provided = headers.get("authorization").and_then(|v| v.to_str().ok()).unwrap_or_default();
    if expected.is_empty() || provided != format!("Bearer {expected}") { return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Unauthorized" }))).into_response(); }
    match render_svg(request) { Ok(result) => (StatusCode::OK, Json(result)).into_response(), Err(error) => (StatusCode::BAD_REQUEST, Json(json!({ "error": error }))).into_response() }
}

async fn fallback(uri: Uri) -> impl IntoResponse { (StatusCode::NOT_FOUND, format!("Render endpoint is /api/render; received {}", uri.path())) }

#[tokio::main]
async fn main() -> Result<(), Error> {
    let router = Router::new().route("/", post(render)).route("/api/render", post(render)).fallback(fallback);
    let app = ServiceBuilder::new().layer(VercelLayer::new()).service(router);
    vercel_runtime::run(app).await
}
