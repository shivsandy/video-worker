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
    #[serde(default = "default_style")] style: String,
    #[serde(default)] visual_bible: Option<VisualBible>,
    #[serde(default)] negative_prompt: String,
    #[serde(default)] fps: u32,
}

#[derive(Debug, Deserialize, Clone)]
struct Scene {
    #[serde(default = "default_scene_duration")] duration: u32,
    #[serde(default = "default_background")] background: String,
    #[serde(default)] subtitle: String,
    #[serde(default)] characters: Vec<Character>,
    #[serde(default)] props: Vec<Prop>,
    #[serde(default)] location: String,
    #[serde(default = "default_camera")] camera: String,
    #[serde(default = "default_lighting")] lighting: String,
    #[serde(default)] mood: String,
    #[serde(default)] effects: Vec<String>,
    #[serde(default)] parallax: bool,
}

#[derive(Debug, Deserialize, Clone, Default)]
struct VisualBible {
    #[serde(default)] hero: String,
    #[serde(default)] costume: String,
    #[serde(default)] palette: Vec<String>,
    #[serde(default)] enemy: String,
    #[serde(default)] environment: String,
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
fn default_style() -> String { "retro".to_owned() }
fn default_camera() -> String { "wide".to_owned() }
fn default_lighting() -> String { "ambient".to_owned() }

fn escape_xml(value: &str) -> String { value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;") }
fn valid_hex(value: &str) -> bool { value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit()) }
fn pct(value: f32, max: u32) -> f32 { value / 100.0 * max as f32 }

fn scene_fx(scene: &Scene, width: u32, height: u32, start: u32, total: u32) -> String {
    let effects = scene.effects.iter().map(|e| e.to_lowercase()).collect::<Vec<_>>().join(" ");
    let lighting = scene.lighting.to_lowercase();
    let mut out = String::new();
    if scene.parallax {
        let _ = write!(out, r##"<g opacity=".3"><path d="M0 {h} L0 {m} Q{q} {t} {w} {m} L{w} {h}Z" fill="#172554"><animateTransform attributeName="transform" type="translate" values="0 0;-{shift} 0;0 0" begin="{start}s" dur="{total}s" repeatCount="indefinite"/></path><path d="M0 {h} L0 {n} Q{q2} {u} {w} {n} L{w} {h}Z" fill="#1e3a8a"><animateTransform attributeName="transform" type="translate" values="0 0;{shift} 0;0 0" begin="{start}s" dur="{total}s" repeatCount="indefinite"/></path></g>"##, w=width, h=height, m=height as f32 * 0.55, n=height as f32 * 0.68, t=height as f32 * 0.45, u=height as f32 * 0.58, q=width as f32 * 0.35, q2=width as f32 * 0.7, shift=width as f32 * 0.04, start=start, total=total);
    }
    if effects.contains("rain") || effects.contains("storm") {
        let _ = write!(out, r##"<g stroke="#93c5fd" stroke-width="3" opacity=".65"><path d="M100 0L70 70M260 20L230 90M420 0L390 70M580 25L550 95M740 0L710 70M900 20L870 90M1060 0L1030 70M1220 20L1190 90M1380 0L1350 70M1540 20L1510 90"><animateTransform attributeName="transform" type="translate" values="0 0;40 180" begin="{start}s" dur=".8s" repeatCount="indefinite"/></path></g>"##, start=start);
    }
    if effects.contains("fire") || effects.contains("flame") {
        let _ = write!(out, r##"<g fill="#fb923c" opacity=".85"><circle cx="18%" cy="78%" r="12"><animate attributeName="cy" values="78%;73%;78%" dur=".5s" repeatCount="indefinite"/></circle><circle cx="23%" cy="80%" r="8"><animate attributeName="cy" values="80%;74%;80%" dur=".7s" repeatCount="indefinite"/></circle><circle cx="77%" cy="79%" r="10"><animate attributeName="cy" values="79%;72%;79%" dur=".6s" repeatCount="indefinite"/></circle></g>"##);
    }
    if effects.contains("lightning") {
        out.push_str(r##"<path d="M68% 0L60% 35% 66% 35% 58% 72% 78% 28% 70% 28% 78% 0Z" fill="#fef08a"><animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/></path>"##);
    }
    if lighting.contains("moon") || lighting.contains("blue") {
        let _ = write!(out, r##"<rect width="100%" height="100%" fill="#2563eb" opacity=".12"><animate attributeName="opacity" values=".08;.2;.08" dur="3s" repeatCount="indefinite"/></rect>"##);
    } else if lighting.contains("fire") || lighting.contains("warm") {
        out.push_str(r##"<rect width="100%" height="100%" fill="#f97316" opacity=".08"/>"##);
    }
    out
}

fn camera_group(scene: &Scene, start: u32, total: u32) -> String {
    let camera = scene.camera.to_lowercase();
    let values = if camera.contains("zoom") { "1 1;1.08 1.08;1 1" } else if camera.contains("pan") { "1 0;1 -3;1 0" } else if camera.contains("shake") { "1 0;1 3;1 -3;1 0" } else { "1 1;1 1" };
    format!(r##"<g><animateTransform attributeName="transform" type="scale" values="{values}" begin="{start}s" dur="{total}s" repeatCount="indefinite"/>"##, values=values, start=start, total=total)
}

fn character_svg(character: &Character, width: u32, height: u32, scene_start: u32, scene_duration: u32, total: u32) -> String {
    let x = pct(character.x, width);
    let y = pct(character.y, height);
    let scale = character.scale.clamp(0.3, 3.0);
    let color = if valid_hex(&character.color) { character.color.as_str() } else { "#5eead4" };
    let action = character.action.to_lowercase();
    let mut body = String::new();
    let _ = write!(body, r##"<g transform="translate({x:.1} {y:.1}) scale({scale:.2})">
      <ellipse cx="0" cy="98" rx="48" ry="10" fill="#020617" opacity=".28"/>
      <animateTransform attributeName="transform" type="translate" values="{x:.1} {y:.1};{x:.1} {y2:.1};{x:.1} {y:.1}" begin="{start}s" dur="{dur}s" repeatCount="indefinite"/>
      <circle cx="-35" cy="-74" r="13" fill="#ffd6b3" stroke="#172033" stroke-width="3"/><circle cx="35" cy="-74" r="13" fill="#ffd6b3" stroke="#172033" stroke-width="3"/>
      <circle cx="0" cy="-74" r="37" fill="#ffd6b3" stroke="#172033" stroke-width="4"/>
      <path d="M-37-78 Q-30-118 0-112 Q30-118 37-78 Q21-92 0-92 Q-21-92-37-78Z" fill="{color}" stroke="#172033" stroke-width="4"/>
      <path d="M-22-86 Q-8-100 4-91" fill="none" stroke="#fff" stroke-width="5" opacity=".45"/>
      <g fill="#172033"><ellipse cx="-13" cy="-73" rx="5" ry="7"><animate attributeName="ry" values="7;1;7" begin="{blink_start}s" dur="3.4s" repeatCount="indefinite"/></ellipse><ellipse cx="13" cy="-73" rx="5" ry="7"><animate attributeName="ry" values="7;1;7" begin="{blink_start}s" dur="3.4s" repeatCount="indefinite"/></ellipse></g>
      <path d="M0-70 l-4 10 8 0" fill="#f59e8b" stroke="#172033" stroke-width="2"/>
      <path d="M-11-50 Q0-41 11-50" fill="none" stroke="#172033" stroke-width="3"><animate attributeName="d" values="M-11-50 Q0-41 11-50;M-11-50 Q0-64 11-50;M-11-50 Q0-41 11-50" begin="{start}s" dur="{mouth_dur}s" repeatCount="indefinite"/></path>
      <path d="M-40-32 Q0-46 40-32 L34 49 Q0 65-34 49Z" fill="{color}" stroke="#172033" stroke-width="4"/>
      <path d="M-24-31 L0-5 24-31" fill="none" stroke="#fff" stroke-width="4" opacity=".55"/>
      <circle cx="0" cy="15" r="6" fill="#fef3c7" stroke="#172033" stroke-width="2"/>
      <g stroke="#ffd6b3" stroke-width="16" stroke-linecap="round"><path d="M-35-20 L-78 20"><animateTransform attributeName="transform" type="rotate" values="0 -35 -20;{wave} -35 -20;0 -35 -20" begin="{start}s" dur="{arm_dur}s" repeatCount="indefinite"/></path><path d="M35-20 L78 20"/></g>
      <g stroke="#172033" stroke-width="17" stroke-linecap="round"><path d="M-17 48 L-27 89"><animateTransform attributeName="transform" type="rotate" values="0 -17 48;{leg} -17 48;0 -17 48" begin="{start}s" dur="{leg_dur}s" repeatCount="indefinite"/></path><path d="M17 48 L27 89"><animateTransform attributeName="transform" type="rotate" values="0 17 48;{leg_other} 17 48;0 17 48" begin="{start}s" dur="{leg_dur}s" repeatCount="indefinite"/></path></g>
      <path d="M-43 92 Q-25 82-8 94 L-10 105 Q-32 108-48 101Z M43 92 Q25 82 8 94 L10 105 Q32 108 48 101Z" fill="#334155" stroke="#172033" stroke-width="3"/>
    </g>"##, x=x, y=y, y2=y+3.0, scale=scale, color=color, start=scene_start, dur=total.max(scene_duration), blink_start=scene_start + 1, mouth_dur=if action == "talk" { "0.35s" } else { "2s" }, arm_dur=if action == "wave" { "0.8s" } else { "3s" }, leg_dur=if action == "walk" { "0.5s" } else { "3s" }, wave=if action == "wave" { "-35" } else { "0" }, leg=if action == "walk" { "18" } else { "0" }, leg_other=if action == "walk" { "-18" } else { "0" });
    body
}

fn special_character_svg(character: &Character, width: u32, height: u32, scene_start: u32, total: u32) -> Option<String> {
    let role = character.name.to_lowercase();
    if !role.contains("monster") && !role.contains("dog") { return None; }
    let x = pct(character.x, width); let y = pct(character.y, height); let scale = character.scale.clamp(0.5, 3.0);
    if role.contains("dog") {
        return Some(format!(r##"<g transform="translate({x:.1} {y:.1}) scale({scale:.2})" shape-rendering="crispEdges"><ellipse cx="0" cy="62" rx="48" ry="8" fill="#020617" opacity=".4"/><rect x="-45" y="-45" width="90" height="70" rx="12" fill="#d97706"/><rect x="-55" y="-70" width="110" height="70" rx="20" fill="#f59e0b"/><rect x="-50" y="-80" width="22" height="40" fill="#b45309" transform="rotate(-20 -50 -80)"/><rect x="28" y="-80" width="22" height="40" fill="#b45309" transform="rotate(20 28 -80)"/><rect x="-28" y="-48" width="12" height="12" fill="#0f172a"/><rect x="16" y="-48" width="12" height="12" fill="#0f172a"/><rect x="-8" y="-25" width="16" height="10" fill="#0f172a"/><path d="M-45 20 L-70 45 M45 20 L70 45" stroke="#d97706" stroke-width="16" stroke-linecap="square"><animateTransform attributeName="transform" type="rotate" values="0 45 20;12 45 20;0 45 20" begin="{start}s" dur=".6s" repeatCount="indefinite"/></path><animateTransform attributeName="transform" type="translate" values="{x:.1} {y:.1};{x:.1} {y2:.1};{x:.1} {y:.1}" begin="{start}s" dur="{total}s" repeatCount="indefinite"/></g>"##, x=x, y=y, y2=y+2.0, scale=scale, start=scene_start, total=total));
    }
    Some(format!(r##"<g transform="translate({x:.1} {y:.1}) scale({scale:.2})" shape-rendering="crispEdges"><ellipse cx="0" cy="90" rx="70" ry="12" fill="#020617" opacity=".5"/><path d="M-70 80 L-58-70 0-110 58-70 70 80Z" fill="#312e81" stroke="#020617" stroke-width="8"/><rect x="-44" y="-48" width="22" height="22" fill="#ef4444"><animate attributeName="opacity" values=".2;1;.2" dur=".6s" repeatCount="indefinite"/></rect><rect x="22" y="-48" width="22" height="22" fill="#ef4444"><animate attributeName="opacity" values="1;.2;1" dur=".6s" repeatCount="indefinite"/></rect><path d="M-38 12 Q0 40 38 12" fill="none" stroke="#ef4444" stroke-width="8"/><path d="M-50 10 L-105 55 M50 10 L105 55" stroke="#312e81" stroke-width="24"/><animateTransform attributeName="transform" type="translate" values="{x:.1} {y:.1};{x:.1} {y2:.1};{x:.1} {y:.1}" begin="{start}s" dur="{total}s" repeatCount="indefinite"/></g>"##, x=x, y=y, y2=y+4.0, scale=scale, start=scene_start, total=total))
}

fn pixel_character_svg(character: &Character, width: u32, height: u32, scene_start: u32, total: u32) -> String {
    if let Some(special) = special_character_svg(character, width, height, scene_start, total) { return special; }
    let x = pct(character.x, width); let y = pct(character.y, height); let scale = character.scale.clamp(0.5, 3.0); let color = if valid_hex(&character.color) { character.color.as_str() } else { "#22d3ee" }; let action = character.action.to_lowercase();
    let walk = if action == "walk" { "12" } else { "0" }; let walk_other = if action == "walk" { "-12" } else { "0" }; let wave = if action == "wave" { "-28" } else { "0" }; let mouth = if action == "talk" { "0.3s" } else { "2s" };
    format!(r##"<g shape-rendering="crispEdges" transform="translate({x:.1} {y:.1}) scale({scale:.2})">
      <ellipse cx="0" cy="92" rx="34" ry="6" fill="#020617" opacity=".5"/>
      <animateTransform attributeName="transform" type="translate" values="{x:.1} {y:.1};{x:.1} {y2:.1};{x:.1} {y:.1}" begin="{start}s" dur="{total}s" repeatCount="indefinite"/>
      <rect x="-24" y="-112" width="48" height="12" fill="#facc15"/><rect x="-32" y="-100" width="64" height="36" fill="#ffd6b3"/>
      <rect x="-32" y="-100" width="10" height="24" fill="#f59e0b"/><rect x="22" y="-100" width="10" height="24" fill="#f59e0b"/>
      <rect x="-20" y="-88" width="8" height="8" fill="#0f172a"/><rect x="12" y="-88" width="8" height="8" fill="#0f172a"/>
      <rect x="-8" y="-70" width="16" height="6" fill="#ef4444"><animate attributeName="width" values="16;6;16" begin="{start}s" dur="{mouth}s" repeatCount="indefinite"/></rect>
      <rect x="-28" y="-62" width="56" height="60" fill="{color}"/><rect x="-20" y="-54" width="40" height="8" fill="#f8fafc" opacity=".65"/>
      <rect x="-48" y="-54" width="20" height="10" fill="#ffd6b3"><animateTransform attributeName="transform" type="rotate" values="0 -28 -49;{wave} -28 -49;0 -28 -49" begin="{start}s" dur=".8s" repeatCount="indefinite"/></rect>
      <rect x="28" y="-54" width="20" height="10" fill="#ffd6b3"/>
      <rect x="-20" y="-2" width="14" height="54" fill="#334155"><animateTransform attributeName="transform" type="rotate" values="0 -13 -2;{walk} -13 -2;0 -13 -2" begin="{start}s" dur=".5s" repeatCount="indefinite"/></rect>
      <rect x="6" y="-2" width="14" height="54" fill="#334155"><animateTransform attributeName="transform" type="rotate" values="0 13 -2;{walk_other} 13 -2;0 13 -2" begin="{start}s" dur=".5s" repeatCount="indefinite"/></rect>
      <rect x="-25" y="48" width="24" height="10" fill="#a855f7"/><rect x="8" y="48" width="24" height="10" fill="#a855f7"/>
    </g>"##, x=x, y=y, y2=y+2.0, scale=scale, color=color, start=scene_start, total=total, mouth=mouth, walk=walk, walk_other=walk_other, wave=wave)
}

fn prop_svg(prop: &Prop, width: u32, height: u32) -> String {
    let x = pct(prop.x, width); let y = pct(prop.y, height); let color = if valid_hex(&prop.color) { prop.color.as_str() } else { "#5eead4" };
    match prop.kind.to_lowercase().as_str() {
        "tree" => format!(r##"<g transform="translate({x:.1} {y:.1})"><rect x="-10" y="-80" width="20" height="80" fill="#8b5a2b"/><circle cx="0" cy="-100" r="48" fill="{color}"/></g>"##),
        "cloud" => format!(r##"<g transform="translate({x:.1} {y:.1})" fill="{color}" opacity=".8"><circle cx="-35" cy="0" r="28"/><circle cx="0" cy="-15" r="38"/><circle cx="38" cy="0" r="28"/><rect x="-40" y="0" width="80" height="28" rx="14"/></g>"##),
        "coin" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-12" y="-24" width="24" height="48" fill="{color}"/><rect x="-20" y="-12" width="40" height="24" fill="{color}"/><rect x="-4" y="-16" width="8" height="32" fill="#fff7ad"><animateTransform attributeName="transform" type="translate" values="0 0;0 -10;0 0" dur="1s" repeatCount="indefinite"/></rect></g>"##),
        "brick" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-48" y="-20" width="96" height="40" fill="{color}" stroke="#451a03" stroke-width="5"/><path d="M-16-20V20M16-20V20M-48 0H48" stroke="#451a03" stroke-width="4"/></g>"##),
        "bush" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-52" y="-22" width="104" height="34" fill="{color}"/><rect x="-34" y="-42" width="68" height="22" fill="{color}"/><rect x="-16" y="-58" width="32" height="18" fill="{color}"/></g>"##),
        "flag" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-3" y="-130" width="6" height="130" fill="#e2e8f0"/><path d="M3-125 H60 L3-82Z" fill="{color}"/><rect x="-14" y="0" width="28" height="8" fill="#475569"/></g>"##),
        "mountain" => format!(r##"<path d="M{x:.1} {y:.1} l100 -180 100 180z" fill="{color}" opacity=".9"/><path d="M{x:.1} {y:.1} l100 -180 30 55-28-10-25 45-20-12z" fill="#e0f2fe" opacity=".8"/>"##),
        "village" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-110" y="-70" width="70" height="70" fill="{color}"/><path d="M-120-70 L-75-115 -30-70Z" fill="#334155"/><rect x="-90" y="-40" width="16" height="20" fill="#facc15"/><rect x="25" y="-55" width="75" height="55" fill="{color}"/><path d="M15-55 L62-100 110-55Z" fill="#334155"/><rect x="52" y="-32" width="18" height="32" fill="#0f172a"/></g>"##),
        "sun" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-30" y="-30" width="60" height="60" fill="{color}"/><path d="M-10-55H10M-10 55H10M-55-10H-35M35-10H55" stroke="{color}" stroke-width="10"/></g>"##),
        "blue_pixel" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-18" y="-18" width="36" height="36" fill="#38bdf8"><animate attributeName="opacity" values=".4;1;.4" dur=".7s" repeatCount="indefinite"/></rect><rect x="-9" y="-9" width="18" height="18" fill="#e0f2fe"/></g>"##),
        "eyes" => format!(r##"<g transform="translate({x:.1} {y:.1})" fill="{color}" shape-rendering="crispEdges"><rect x="-38" y="-10" width="20" height="20"><animate attributeName="opacity" values=".2;1;.2" dur="1.1s" repeatCount="indefinite"/></rect><rect x="18" y="-10" width="20" height="20"><animate attributeName="opacity" values="1;.2;1" dur="1.1s" repeatCount="indefinite"/></rect></g>"##),
        "rock" => format!(r##"<path d="M{x:.1} {y:.1} l25-55 55-15 42 35-20 55-72 15z" fill="{color}" stroke="#0f172a" stroke-width="6" shape-rendering="crispEdges"><animateTransform attributeName="transform" type="translate" values="0 0;0 55;0 0" dur="1.2s" repeatCount="indefinite"/></path>"##),
        "lava" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-360" y="-35" width="720" height="70" fill="#ef4444"/><rect x="-360" y="-15" width="720" height="20" fill="#facc15"><animate attributeName="x" values="-360;-300;-360" dur="1s" repeatCount="indefinite"/></rect></g>"##),
        "tower" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-80" y="-260" width="160" height="260" fill="{color}" stroke="#0f172a" stroke-width="8"/><path d="M-100-260H100L0-330Z" fill="#334155"/><rect x="-25" y="-105" width="50" height="50" fill="#38bdf8"><animate attributeName="opacity" values=".3;1;.3" dur="1s" repeatCount="indefinite"/></rect></g>"##),
        "energy" => format!(r##"<g transform="translate({x:.1} {y:.1})" fill="none" stroke="{color}" stroke-width="8"><circle r="40"><animate attributeName="r" values="20;180;20" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.1;1" dur="2s" repeatCount="indefinite"/></circle><circle r="70"><animate attributeName="r" values="40;240;40" dur="2s" repeatCount="indefinite"/></circle></g>"##),
        "flowers" => format!(r##"<g transform="translate({x:.1} {y:.1})" shape-rendering="crispEdges"><rect x="-80" y="-45" width="8" height="45" fill="#16a34a"/><rect x="0" y="-60" width="8" height="60" fill="#16a34a"/><rect x="70" y="-38" width="8" height="38" fill="#16a34a"/><rect x="-100" y="-65" width="48" height="24" fill="{color}"/><rect x="-20" y="-80" width="48" height="24" fill="#f472b6"/><rect x="50" y="-58" width="48" height="24" fill="#facc15"/></g>"##),
        "sword" => format!(r##"<g transform="translate({x:.1} {y:.1}) rotate(-35)" shape-rendering="crispEdges"><rect x="-8" y="-90" width="16" height="90" fill="#e0f2fe"/><rect x="-28" y="-5" width="56" height="12" fill="#facc15"/><rect x="-8" y="7" width="16" height="30" fill="#92400e"/></g>"##),
        "explosion" => format!(r##"<path d="M{x:.1} {y:.1} l20-70 20 45 55-50-25 70 70 20-75 20 25 70-55-50-20 70-20-70-60 50 30-70-70-20 75-20-30-70 60 50z" fill="{color}" shape-rendering="crispEdges"><animateTransform attributeName="transform" type="scale" values=".3;1;.3" dur=".5s" repeatCount="indefinite"/></path>"##),
        "light_wave" => format!(r##"<g transform="translate({x:.1} {y:.1})" fill="none" stroke="{color}" stroke-width="12" opacity=".8"><circle r="40"><animate attributeName="r" values="20;700" dur="3s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="3s" repeatCount="indefinite"/></circle></g>"##),
        _ => format!(r##"<path d="M{x:.1} {y:.1} l12 28 30 3-23 19 7 30-26-16-26 16 7-30-23-19 30-3z" fill="{color}"/>"##),
    }
}

fn render_svg(request: RenderRequest) -> Result<RenderResponse, String> {
    let width = request.width; let height = request.height;
    if !(320..=1920).contains(&width) || !(180..=1080).contains(&height) { return Err("width/height are outside the supported range".to_owned()); }
    let mut scenes = request.scenes;
    if scenes.is_empty() { scenes.push(Scene { duration: if request.duration == 0 { 10 } else { request.duration.min(60) }, background: if valid_hex(&request.background) { request.background.clone() } else { default_background() }, subtitle: request.title.clone(), characters: vec![Character { name: request.visual_bible.as_ref().map(|v| if v.hero.is_empty() { "Hero".to_owned() } else { v.hero.clone() }).unwrap_or_else(|| "Hero".to_owned()), x: 50.0, y: 68.0, scale: 1.0, color: if valid_hex(&request.accent) { request.accent.clone() } else { default_accent() }, action: "wave".to_owned() }], props: vec![Prop { kind: "cloud".to_owned(), x: 80.0, y: 22.0, color: "#dbeafe".to_owned() }], location: "opening".to_owned(), camera: "wide".to_owned(), lighting: "ambient".to_owned(), mood: "hopeful".to_owned(), effects: Vec::new(), parallax: true }); }
    let total: u32 = scenes.iter().map(|scene| scene.duration.max(1)).sum();
    if total > 60 { return Err("total scene duration cannot exceed 60 seconds".to_owned()); }
    let render_hint = if request.style.to_lowercase() == "retro" { " shape-rendering=\"crispEdges\"" } else { "" };
    let mut svg = format!(r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}"{render_hint}><title>{}</title>"##, escape_xml(&request.title));
    let mut start = 0;
    for scene in &scenes {
        let bg = if valid_hex(&scene.background) { scene.background.as_str() } else { "#101827" };
        let end = start + scene.duration.max(1);
        let _ = write!(svg, r##"<g opacity="0"><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.9;1" begin="{start}s" dur="{dur}s" fill="freeze"/><rect width="100%" height="100%" fill="{bg}"/>"##, start=start, dur=total, bg=bg);
        svg.push_str(&camera_group(scene, start, total));
        svg.push_str(&scene_fx(scene, width, height, start, total));
        for prop in &scene.props { svg.push_str(&prop_svg(prop, width, height)); }
        for character in &scene.characters { if request.style.to_lowercase() == "retro" { svg.push_str(&pixel_character_svg(character, width, height, start, total)); } else { svg.push_str(&character_svg(character, width, height, start, scene.duration, total)); } }
        if !scene.subtitle.is_empty() { let _ = write!(svg, r##"<rect x="5%" y="86%" width="90%" height="9%" rx="18" fill="#000" opacity=".6"/><text x="50%" y="91.5%" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-size="{size}px">{subtitle}</text>"##, size=height/28, subtitle=escape_xml(&scene.subtitle)); }
        svg.push_str("</g></g>"); start = end;
    }
    svg.push_str("</svg>");
    Ok(RenderResponse { format: "animated-svg", duration: total, width, height, svg, audio: request.narration_url })
}

async fn render(headers: HeaderMap, Json(request): Json<RenderRequest>) -> impl IntoResponse {
    let expected = std::env::var("WORKER_SECRET").unwrap_or_default();
    let provided = headers.get("authorization").and_then(|v| v.to_str().ok()).unwrap_or_default();
    if expected.is_empty() || provided != format!("Bearer {expected}") { return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Unauthorized" }))).into_response(); }
    if request.style == "reel" {
        let seconds = request.duration;
        let n = request.scenes.len();
        if !(15..=90).contains(&seconds) || n==0 || n>18 || n*2>seconds as usize ||
            request.scenes.iter().any(|s| s.subtitle.trim().is_empty() || s.subtitle.len()>600 || s.location.len()>48) {
            return (StatusCode::BAD_REQUEST,Json(json!({"error":"Use 15–90 seconds and 1–18 narrated scenes with at least two seconds each."}))).into_response();
        }
        let weight = |s:&Scene| s.subtitle.split_whitespace().count() as u32;
        let total:u32=request.scenes.iter().map(weight).sum();
        let mut cursor=0;
        let mut shots=Vec::new();
        for (i,s) in request.scenes.iter().enumerate(){
            let extra=seconds-2*n as u32;
            let start=2*i as u32+extra*cursor/total;
            cursor+=weight(s);
            let end=2*(i+1) as u32+extra*cursor/total;
            shots.push(json!({"start":start,"duration":end-start,"location":s.location,"subtitle":s.subtitle,"camera":s.camera}));
        }
        return Json(json!({"format":"reel-v1","width":1080,"height":1920,"fps":24,"duration":seconds,"shots":shots})).into_response();
    }
    if request.style == "32bit" {
        let fps = if request.fps == 0 {24} else {request.fps};
        if !matches!(fps,24|30) || request.duration > 60 || request.scenes.len()>60 {
            return (StatusCode::BAD_REQUEST, Json(json!({"error":"Expected 24/30 fps and up to 60 seconds"}))).into_response();
        }
        let mut shots = Vec::new();
        if request.scenes.is_empty() {
            let duration = if request.duration==0 {60} else {request.duration};
            let lines: Vec<_> = request.title.split(['.', '!', '?', '\n']).map(str::trim).filter(|x| !x.is_empty()).take(duration as usize).collect();
            let count=lines.len().max(1) as u32;
            for (i,line) in lines.iter().enumerate() {
                let cue=line.to_lowercase();
                let camera=if cue.contains("pan") {"pan"} else if cue.contains("wide") {"wide"} else if cue.contains("back") {"pull"} else {"push"};
                shots.push(json!({"duration":duration/count+u32::from((i as u32)<duration%count),"cue":line,"camera":camera,"rain":!cue.contains("still"),"flash":!cue.contains("quiet")}));
            }
        } else {
            for scene in request.scenes {
                let camera=match scene.camera.as_str() {"wide"=>"wide","pull"=>"pull","pan"=>"pan",_=>"push"};
                shots.push(json!({"duration":scene.duration,"cue":scene.subtitle,"camera":camera,"rain":!scene.effects.iter().any(|x|x=="still"),"flash":!scene.effects.iter().any(|x|x=="quiet")}));
            }
        }
        let duration:u64=shots.iter().map(|x| x["duration"].as_u64().unwrap_or(0)).sum();
        if duration>60 || shots.is_empty() || shots.iter().any(|x| x["duration"]==0) {
            return (StatusCode::BAD_REQUEST,Json(json!({"error":"Use positive shot durations totaling 1–60 seconds"}))).into_response();
        }
        return Json(json!({"format":"pixel-plan","pack":"storm-village-v1","width":1920,"height":1080,"fps":fps,"duration":duration,"shots":shots})).into_response();
    }
    match render_svg(request) { Ok(result) => (StatusCode::OK, Json(result)).into_response(), Err(error) => (StatusCode::BAD_REQUEST, Json(json!({ "error": error }))).into_response() }
}

async fn fallback(uri: Uri) -> impl IntoResponse { (StatusCode::NOT_FOUND, format!("Render endpoint is /api/render; received {}", uri.path())) }

#[tokio::main]
async fn main() -> Result<(), Error> {
    let router = Router::new().route("/", post(render)).route("/api/render", post(render)).fallback(fallback);
    let app = ServiceBuilder::new().layer(VercelLayer::new()).service(router);
    vercel_runtime::run(app).await
}
