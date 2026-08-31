use image::{DynamicImage, ImageFormat, ImageReader, RgbaImage};
use reqwest::{blocking::Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{Cursor, Read, Write},
    path::{Component, Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use zip::ZipArchive;
use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

use crate::codex_pets_directory;

const PETDEX_MANIFEST_URL: &str = "https://petdex.dev/api/manifest";
const PETDEX_ASSET_HOST: &str = "assets.petdex.dev";
const MANIFEST_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const MAX_MANIFEST_BYTES: usize = 8 * 1024 * 1024;
const MAX_PET_JSON_BYTES: usize = 256 * 1024;
const MAX_SPRITESHEET_BYTES: usize = 20 * 1024 * 1024;
const MAX_LOCAL_ARCHIVE_BYTES: u64 = 25 * 1024 * 1024;
const MAX_LOCAL_ARCHIVE_ENTRIES: usize = 64;
const MAX_LOCAL_ARCHIVE_EXPANDED_BYTES: u64 = 32 * 1024 * 1024;
const COMPANION_METADATA_FILE: &str = ".codex-usage-companion.json";

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteManifest {
    #[serde(default)]
    generated_at: String,
    #[serde(default)]
    total: usize,
    pets: Vec<RemotePet>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemotePet {
    slug: String,
    display_name: String,
    #[serde(default)]
    kind: Option<String>,
    #[serde(default)]
    submitted_by: Option<String>,
    spritesheet_url: String,
    pet_json_url: String,
    sprite_version_number: u8,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetdexPet {
    slug: String,
    display_name: String,
    kind: String,
    submitted_by: String,
    spritesheet_url: String,
    sprite_version_number: u8,
    installed: bool,
    installed_origin: Option<String>,
    update_available: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetdexManifestResult {
    generated_at: String,
    total: usize,
    pets: Vec<PetdexPet>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetdexInstallResult {
    slug: String,
    display_name: String,
    directory_path: String,
    already_installed: bool,
    sprite_version_number: u8,
    method: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetdexUninstallResult {
    slug: String,
    removed: bool,
    directory_path: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct CompanionPackageMetadata {
    schema_version: u8,
    origin: String,
    #[serde(default)]
    display_name: String,
    #[serde(default)]
    sprite_version_number: u8,
    #[serde(default)]
    spritesheet_name: String,
    #[serde(default)]
    source_path: String,
    #[serde(default)]
    source_url: String,
    #[serde(default)]
    source_spritesheet_url: String,
    #[serde(default)]
    submitted_by: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    license: String,
    #[serde(default)]
    package_version: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    spritesheet_sha256: String,
    installed_at: u128,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstalledPet {
    slug: String,
    display_name: String,
    description: String,
    kind: String,
    submitted_by: String,
    license: String,
    source_url: String,
    package_version: String,
    tags: Vec<String>,
    spritesheet_path: String,
    sprite_version_number: u8,
    origin: String,
    repairable: bool,
    healthy: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalPetImportResult {
    pet: InstalledPet,
    replaced: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetWorkshopMetadata {
    display_name: String,
    description: String,
    kind: String,
    submitted_by: String,
    license: String,
    source_url: String,
    package_version: String,
    tags: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetWorkshopExportResult {
    slug: String,
    destination_path: String,
    bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetSpriteFrameInspection {
    row: u8,
    frame: u8,
    visible_pixels: u32,
    coverage_percent: f32,
    touches_edge: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetSpriteInspection {
    sprite_version_number: u8,
    format: String,
    width: u32,
    height: u32,
    columns: u8,
    rows: u8,
    frame_width: u32,
    frame_height: u32,
    empty_frame_count: usize,
    edge_frame_count: usize,
    frames: Vec<PetSpriteFrameInspection>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetCreatorTemplateExportResult {
    sprite_version_number: u8,
    destination_path: String,
    bytes: u64,
}

struct LocalPackage {
    slug: String,
    display_name: String,
    description: String,
    kind: String,
    submitted_by: String,
    license: String,
    source_url: String,
    package_version: String,
    tags: Vec<String>,
    sprite_version_number: u8,
    spritesheet_extension: &'static str,
    spritesheet: Vec<u8>,
}

struct CachedManifest {
    loaded_at: Instant,
    manifest: RemoteManifest,
}

static MANIFEST_CACHE: OnceLock<Mutex<Option<CachedManifest>>> = OnceLock::new();

fn manifest_cache() -> &'static Mutex<Option<CachedManifest>> {
    MANIFEST_CACHE.get_or_init(|| Mutex::new(None))
}

fn http_client() -> Result<Client, String> {
    Client::builder()
        .user_agent(format!(
            "codex-usage-companion/{}",
            env!("CARGO_PKG_VERSION")
        ))
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(35))
        .build()
        .map_err(|error| {
            format!("PETDEX_NETWORK::Could not initialize the Petdex client ({error})")
        })
}

fn download_limited(
    client: &Client,
    url: Url,
    max_bytes: usize,
    error_code: &str,
) -> Result<Vec<u8>, String> {
    let mut response = client
        .get(url)
        .send()
        .map_err(|error| format!("PETDEX_NETWORK::Could not reach Petdex ({error})"))?
        .error_for_status()
        .map_err(|error| format!("PETDEX_RESPONSE::Petdex returned an error ({error})"))?;

    if response
        .content_length()
        .is_some_and(|length| length > max_bytes as u64)
    {
        return Err(format!("{error_code}::The Petdex response is too large"));
    }

    let mut bytes = Vec::with_capacity(
        response
            .content_length()
            .unwrap_or_default()
            .min(max_bytes as u64) as usize,
    );
    response
        .by_ref()
        .take(max_bytes as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("PETDEX_NETWORK::Could not read the Petdex response ({error})"))?;
    if bytes.len() > max_bytes {
        return Err(format!("{error_code}::The Petdex response is too large"));
    }
    Ok(bytes)
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= 96
        && slug
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or_default()
}

fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn required_string(value: &Value, key: &str, max_chars: usize) -> Result<String, String> {
    let text = value
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    if text.is_empty() || text.chars().count() > max_chars {
        return Err(format!(
            "PET_IMPORT_MANIFEST::pet.json field {key} is missing or too long"
        ));
    }
    Ok(text.to_string())
}

fn optional_string(value: &Value, keys: &[&str], max_chars: usize) -> Result<String, String> {
    for key in keys {
        if let Some(raw) = value.get(*key) {
            if raw.is_null() {
                continue;
            }
            let Some(text) = raw.as_str() else {
                return Err(format!(
                    "PET_IMPORT_MANIFEST::pet.json field {key} must be text"
                ));
            };
            let text = text.trim();
            if text.chars().count() > max_chars {
                return Err(format!(
                    "PET_IMPORT_MANIFEST::pet.json field {key} is too long"
                ));
            }
            if !text.is_empty() {
                return Ok(text.to_string());
            }
        }
    }
    Ok(String::new())
}

fn relative_spritesheet_path(raw: &str) -> Result<PathBuf, String> {
    let path = Path::new(raw);
    if path.is_absolute() {
        return Err("PET_IMPORT_PATH::spritesheetPath must be relative".into());
    }
    let mut safe = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(value) => safe.push(value),
            _ => {
                return Err(
                    "PET_IMPORT_PATH::spritesheetPath must stay inside the pet package".into(),
                )
            }
        }
    }
    if safe.components().count() == 0 || safe.components().count() > 4 {
        return Err("PET_IMPORT_PATH::spritesheetPath is invalid".into());
    }
    let extension = safe
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if extension != "png" && extension != "webp" {
        return Err("PET_IMPORT_PATH::spritesheetPath must reference PNG or WebP".into());
    }
    Ok(safe)
}

struct LocalDefinition {
    slug: String,
    display_name: String,
    description: String,
    kind: String,
    submitted_by: String,
    license: String,
    source_url: String,
    package_version: String,
    tags: Vec<String>,
    sprite_version_number: u8,
    spritesheet_path: PathBuf,
}

fn parse_local_definition(bytes: &[u8]) -> Result<LocalDefinition, String> {
    if bytes.len() > MAX_PET_JSON_BYTES {
        return Err("PET_IMPORT_SIZE::pet.json is too large".into());
    }
    let value: Value = serde_json::from_slice(bytes)
        .map_err(|_| "PET_IMPORT_MANIFEST::pet.json is not valid JSON".to_string())?;
    if !value.is_object() {
        return Err("PET_IMPORT_MANIFEST::pet.json must contain an object".into());
    }
    let slug = required_string(&value, "id", 96)?;
    if !valid_slug(&slug) {
        return Err(
            "PET_IMPORT_ID::Pet IDs may contain only letters, numbers, hyphens, and underscores"
                .into(),
        );
    }
    let display_name = required_string(&value, "displayName", 80)?;
    let spritesheet_path =
        relative_spritesheet_path(&required_string(&value, "spritesheetPath", 260)?)?;
    let sprite_version_number = match value.get("spriteVersionNumber") {
        None | Some(Value::Null) => 1,
        Some(number) => number
            .as_u64()
            .and_then(|number| u8::try_from(number).ok())
            .filter(|number| matches!(number, 1 | 2))
            .ok_or_else(|| "PET_IMPORT_VERSION::spriteVersionNumber must be 1 or 2".to_string())?,
    };
    let source_url = optional_string(&value, &["sourceUrl", "sourceURL"], 2_048)?;
    if !source_url.is_empty() {
        let url = Url::parse(&source_url)
            .map_err(|_| "PET_IMPORT_SOURCE::sourceUrl is invalid".to_string())?;
        if url.scheme() != "https" {
            return Err("PET_IMPORT_SOURCE::sourceUrl must use HTTPS".into());
        }
    }
    let mut tags = Vec::new();
    if let Some(raw_tags) = value.get("tags") {
        let items = raw_tags
            .as_array()
            .ok_or_else(|| "PET_IMPORT_MANIFEST::tags must be an array".to_string())?;
        if items.len() > 12 {
            return Err("PET_IMPORT_MANIFEST::A pet package may declare at most 12 tags".into());
        }
        for item in items {
            let tag = item
                .as_str()
                .map(str::trim)
                .filter(|tag| !tag.is_empty() && tag.chars().count() <= 32)
                .ok_or_else(|| "PET_IMPORT_MANIFEST::Each tag must be short text".to_string())?;
            if !tags.iter().any(|existing| existing == tag) {
                tags.push(tag.to_string());
            }
        }
    }
    Ok(LocalDefinition {
        slug,
        display_name,
        description: optional_string(&value, &["description"], 500)?,
        kind: optional_string(&value, &["kind"], 48)?,
        submitted_by: optional_string(&value, &["submittedBy", "author"], 80)?,
        license: optional_string(&value, &["license"], 160)?,
        source_url,
        package_version: optional_string(&value, &["packageVersion", "version"], 32)?,
        tags,
        sprite_version_number,
        spritesheet_path,
    })
}

fn read_bounded_file(path: &Path, max_bytes: usize, code: &str) -> Result<Vec<u8>, String> {
    let metadata = fs::symlink_metadata(path)
        .map_err(|error| format!("{code}::Could not inspect {} ({error})", path.display()))?;
    if !metadata.file_type().is_file() || metadata.file_type().is_symlink() {
        return Err(format!("{code}::Expected a regular file"));
    }
    if metadata.len() > max_bytes as u64 {
        return Err(format!("{code}::The selected file is too large"));
    }
    fs::read(path).map_err(|error| format!("{code}::Could not read the selected file ({error})"))
}

fn validate_asset_url(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw)
        .map_err(|_| "PETDEX_ASSET_URL::The Petdex asset URL is invalid".to_string())?;
    if url.scheme() != "https" || url.host_str() != Some(PETDEX_ASSET_HOST) {
        return Err("PETDEX_ASSET_URL::Pet assets must use the trusted Petdex asset host".into());
    }
    Ok(url)
}

fn fetch_remote_manifest() -> Result<RemoteManifest, String> {
    let client = http_client()?;
    let url = Url::parse(PETDEX_MANIFEST_URL)
        .map_err(|_| "PETDEX_MANIFEST::The Petdex manifest URL is invalid".to_string())?;
    let bytes = download_limited(&client, url, MAX_MANIFEST_BYTES, "PETDEX_MANIFEST_SIZE")?;
    let mut manifest: RemoteManifest = serde_json::from_slice(&bytes).map_err(|error| {
        format!("PETDEX_MANIFEST::Could not parse the Petdex manifest ({error})")
    })?;

    manifest.pets.retain(|pet| {
        valid_slug(&pet.slug)
            && !pet.display_name.trim().is_empty()
            && pet.display_name.chars().count() <= 80
            && matches!(pet.sprite_version_number, 1 | 2)
            && validate_asset_url(&pet.spritesheet_url).is_ok()
            && validate_asset_url(&pet.pet_json_url).is_ok()
    });
    if manifest.pets.is_empty() {
        return Err("PETDEX_MANIFEST::The Petdex manifest contains no compatible pets".into());
    }
    manifest.total = manifest.pets.len();
    Ok(manifest)
}

fn load_manifest(force: bool) -> Result<RemoteManifest, String> {
    if !force {
        let guard = manifest_cache()
            .lock()
            .map_err(|_| "PETDEX_CACHE::The Petdex cache lock was poisoned".to_string())?;
        if let Some(cached) = guard.as_ref() {
            if cached.loaded_at.elapsed() < MANIFEST_CACHE_TTL {
                return Ok(cached.manifest.clone());
            }
        }
    }

    let manifest = fetch_remote_manifest()?;
    let mut guard = manifest_cache()
        .lock()
        .map_err(|_| "PETDEX_CACHE::The Petdex cache lock was poisoned".to_string())?;
    *guard = Some(CachedManifest {
        loaded_at: Instant::now(),
        manifest: manifest.clone(),
    });
    Ok(manifest)
}

fn installed_pet_ids() -> HashSet<String> {
    let Ok(directory) = codex_pets_directory() else {
        return HashSet::new();
    };
    let Ok(entries) = fs::read_dir(directory) else {
        return HashSet::new();
    };
    entries
        .flatten()
        .filter(|entry| entry.path().join("pet.json").is_file())
        .filter_map(|entry| entry.file_name().to_str().map(str::to_owned))
        .collect()
}

fn read_companion_metadata(directory: &Path) -> Option<CompanionPackageMetadata> {
    let bytes = fs::read(directory.join(COMPANION_METADATA_FILE)).ok()?;
    if bytes.len() > 64 * 1024 {
        return None;
    }
    let metadata: CompanionPackageMetadata = serde_json::from_slice(&bytes).ok()?;
    let safe_spritesheet_name = metadata.spritesheet_name.is_empty()
        || (metadata.spritesheet_name.len() <= 96
            && Path::new(&metadata.spritesheet_name).components().count() == 1);
    let safe_source_url = metadata.source_url.is_empty()
        || (metadata.source_url.len() <= 2_048
            && Url::parse(&metadata.source_url)
                .ok()
                .is_some_and(|url| url.scheme() == "https"));
    let safe_tags = metadata.tags.len() <= 12
        && metadata
            .tags
            .iter()
            .all(|tag| !tag.is_empty() && tag.chars().count() <= 32);
    if metadata.schema_version != 1
        || !matches!(metadata.origin.as_str(), "petdex" | "local")
        || metadata.display_name.chars().count() > 80
        || !matches!(metadata.sprite_version_number, 0 | 1 | 2)
        || !safe_spritesheet_name
        || metadata.source_path.len() > 32_768
        || !safe_source_url
        || metadata.source_spritesheet_url.len() > 2_048
        || metadata.submitted_by.chars().count() > 80
        || metadata.kind.chars().count() > 48
        || metadata.license.chars().count() > 160
        || metadata.package_version.chars().count() > 32
        || !safe_tags
    {
        return None;
    }
    Some(metadata)
}

fn installed_pet_metadata() -> HashMap<String, CompanionPackageMetadata> {
    let Ok(directory) = codex_pets_directory() else {
        return HashMap::new();
    };
    let Ok(entries) = fs::read_dir(directory) else {
        return HashMap::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let slug = entry.file_name().to_str()?.to_owned();
            let metadata = read_companion_metadata(&entry.path())?;
            Some((slug, metadata))
        })
        .collect()
}

#[tauri::command]
pub(crate) async fn fetch_petdex_manifest(
    force: Option<bool>,
) -> Result<PetdexManifestResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let manifest = load_manifest(force.unwrap_or(false))?;
        let installed = installed_pet_ids();
        let installed_metadata = installed_pet_metadata();
        let pets = manifest
            .pets
            .into_iter()
            .map(|pet| {
                let local_metadata = installed_metadata.get(&pet.slug);
                let update_available = local_metadata.is_some_and(|metadata| {
                    metadata.origin == "petdex"
                        && !metadata.source_spritesheet_url.is_empty()
                        && metadata.source_spritesheet_url != pet.spritesheet_url
                });
                PetdexPet {
                    installed: installed.contains(&pet.slug),
                    installed_origin: local_metadata.map(|metadata| metadata.origin.clone()),
                    update_available,
                    slug: pet.slug,
                    display_name: pet.display_name,
                    kind: pet.kind.unwrap_or_default(),
                    submitted_by: pet.submitted_by.unwrap_or_default(),
                    spritesheet_url: pet.spritesheet_url,
                    sprite_version_number: pet.sprite_version_number,
                }
            })
            .collect::<Vec<_>>();
        Ok(PetdexManifestResult {
            generated_at: manifest.generated_at,
            total: pets.len(),
            pets,
        })
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

fn validate_spritesheet(bytes: &[u8], version: u8) -> Result<&'static str, String> {
    let reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|_| {
            "PETDEX_SPRITESHEET::The spritesheet format could not be detected".to_string()
        })?;
    let format = reader
        .format()
        .ok_or_else(|| "PETDEX_SPRITESHEET::The spritesheet format is missing".to_string())?;
    let (width, height) = reader.into_dimensions().map_err(|_| {
        "PETDEX_SPRITESHEET::The spritesheet dimensions could not be read".to_string()
    })?;
    let (rows, extension) = match (version, format) {
        (1, ImageFormat::Png) => (9, "png"),
        (1, ImageFormat::WebP) => (9, "webp"),
        (2, ImageFormat::Png) => (11, "png"),
        (2, ImageFormat::WebP) => (11, "webp"),
        _ => {
            return Err(
                "PETDEX_SPRITESHEET::Only PNG and WebP Petdex v1/v2 spritesheets are supported"
                    .into(),
            )
        }
    };
    let compatible_grid = width % 8 == 0
        && height % rows == 0
        && width <= 6144
        && height <= 9152
        && (width / 8) * 208 == (height / rows) * 192;
    if !compatible_grid {
        return Err(format!(
            "PETDEX_SPRITESHEET::The v{version} spritesheet has an incompatible {width}x{height} grid"
        ));
    }
    image::load_from_memory(bytes)
        .map_err(|_| "PETDEX_SPRITESHEET::The spritesheet image is damaged".to_string())?;
    Ok(extension)
}

fn inspect_spritesheet(bytes: &[u8], version: u8) -> Result<PetSpriteInspection, String> {
    let extension = validate_spritesheet(bytes, version)?;
    let image = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|error| {
            format!("PET_SPRITE_INSPECTION::The spritesheet format could not be read ({error})")
        })?
        .decode()
        .map_err(|error| {
            format!("PET_SPRITE_INSPECTION::The spritesheet pixels could not be read ({error})")
        })?
        .to_rgba8();
    let (width, height) = image.dimensions();
    let rows = if version == 2 { 11 } else { 9 };
    let columns = 8;
    let frame_width = width / columns;
    let frame_height = height / rows;
    let frame_pixels = (frame_width * frame_height) as f32;
    let mut frames = Vec::with_capacity((rows * columns) as usize);

    for row in 0..rows {
        for frame in 0..columns {
            let start_x = frame * frame_width;
            let start_y = row * frame_height;
            let mut visible_pixels = 0u32;
            let mut touches_edge = false;
            for local_y in 0..frame_height {
                for local_x in 0..frame_width {
                    if image.get_pixel(start_x + local_x, start_y + local_y)[3] == 0 {
                        continue;
                    }
                    visible_pixels += 1;
                    if local_x == 0
                        || local_y == 0
                        || local_x + 1 == frame_width
                        || local_y + 1 == frame_height
                    {
                        touches_edge = true;
                    }
                }
            }
            frames.push(PetSpriteFrameInspection {
                row: row as u8,
                frame: frame as u8,
                visible_pixels,
                coverage_percent: if frame_pixels > 0.0 {
                    ((visible_pixels as f32 / frame_pixels) * 10_000.0).round() / 100.0
                } else {
                    0.0
                },
                touches_edge,
            });
        }
    }

    let empty_frame_count = frames
        .iter()
        .filter(|frame| frame.visible_pixels == 0)
        .count();
    let edge_frame_count = frames.iter().filter(|frame| frame.touches_edge).count();
    Ok(PetSpriteInspection {
        sprite_version_number: version,
        format: extension.into(),
        width,
        height,
        columns: columns as u8,
        rows: rows as u8,
        frame_width,
        frame_height,
        empty_frame_count,
        edge_frame_count,
        frames,
    })
}

fn existing_package_is_compatible(directory: &Path, pet: &RemotePet) -> bool {
    let Ok(bytes) = fs::read(directory.join("pet.json")) else {
        return false;
    };
    let Ok(manifest) = serde_json::from_slice::<Value>(&bytes) else {
        return false;
    };
    let id_matches = manifest.get("id").and_then(Value::as_str) == Some(pet.slug.as_str());
    let name_matches =
        manifest.get("displayName").and_then(Value::as_str) == Some(pet.display_name.as_str());
    id_matches && name_matches
}

fn unique_work_directory(parent: &Path, prefix: &str, slug: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    parent.join(format!(".{prefix}-{slug}-{stamp}"))
}

fn replace_package_directory(staging: &Path, destination: &Path) -> Result<bool, String> {
    if !destination.exists() {
        fs::rename(staging, destination).map_err(|error| {
            format!("PET_WRITE::Could not finish installing the pet package ({error})")
        })?;
        return Ok(false);
    }
    if !destination.is_dir() {
        return Err("PET_INSTALL_CONFLICT::A non-directory item already uses this pet ID".into());
    }

    let parent = destination
        .parent()
        .ok_or_else(|| "PET_DIRECTORY::The pet directory has no parent".to_string())?;
    let slug = destination
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("pet");
    let backup = unique_work_directory(parent, "codex-usage-companion-backup", slug);
    fs::rename(destination, &backup).map_err(|error| {
        format!("PET_WRITE::Could not prepare the existing pet for update ({error})")
    })?;
    if let Err(error) = fs::rename(staging, destination) {
        let _ = fs::rename(&backup, destination);
        return Err(format!(
            "PET_WRITE::Could not finish updating the pet package ({error})"
        ));
    }
    let _ = fs::remove_dir_all(backup);
    Ok(true)
}

fn replace_export_file(staging: &Path, destination: &Path) -> Result<(), String> {
    if !destination.exists() {
        return fs::rename(staging, destination)
            .map_err(|error| format!("PET_EXPORT_WRITE::Could not finish the ZIP ({error})"));
    }
    let metadata = fs::symlink_metadata(destination).map_err(|error| {
        format!("PET_EXPORT_DESTINATION::Could not inspect the existing destination ({error})")
    })?;
    if !metadata.file_type().is_file() || metadata.file_type().is_symlink() {
        return Err("PET_EXPORT_DESTINATION::The destination must be a regular file".into());
    }
    let parent = destination
        .parent()
        .ok_or_else(|| "PET_EXPORT_DESTINATION::The destination has no parent".to_string())?;
    let name = destination
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("pet-package.zip");
    let backup = unique_work_directory(parent, "codex-usage-companion-export-backup", name);
    fs::rename(destination, &backup).map_err(|error| {
        format!("PET_EXPORT_WRITE::Could not prepare the existing ZIP for replacement ({error})")
    })?;
    if let Err(error) = fs::rename(staging, destination) {
        let _ = fs::rename(&backup, destination);
        return Err(format!(
            "PET_EXPORT_WRITE::Could not finish replacing the ZIP ({error})"
        ));
    }
    let _ = fs::remove_file(backup);
    Ok(())
}

fn local_package_from_parts(
    definition: LocalDefinition,
    spritesheet: Vec<u8>,
) -> Result<LocalPackage, String> {
    let spritesheet_extension =
        validate_spritesheet(&spritesheet, definition.sprite_version_number)
            .map_err(|error| error.replacen("PETDEX_", "PET_IMPORT_", 1))?;
    Ok(LocalPackage {
        slug: definition.slug,
        display_name: definition.display_name,
        description: definition.description,
        kind: definition.kind,
        submitted_by: definition.submitted_by,
        license: definition.license,
        source_url: definition.source_url,
        package_version: definition.package_version,
        tags: definition.tags,
        sprite_version_number: definition.sprite_version_number,
        spritesheet_extension,
        spritesheet,
    })
}

fn local_package_from_directory(source: &Path) -> Result<LocalPackage, String> {
    let metadata = fs::symlink_metadata(source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not inspect the selected folder ({error})")
    })?;
    if !metadata.file_type().is_dir() || metadata.file_type().is_symlink() {
        return Err("PET_IMPORT_SOURCE::Select a regular pet package folder".into());
    }
    let manifest_path = source.join("pet.json");
    let manifest_bytes =
        read_bounded_file(&manifest_path, MAX_PET_JSON_BYTES, "PET_IMPORT_MANIFEST")?;
    let definition = parse_local_definition(&manifest_bytes)?;
    let spritesheet_path = source.join(&definition.spritesheet_path);
    let source_root = fs::canonicalize(source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not resolve the selected folder ({error})")
    })?;
    let resolved_spritesheet = fs::canonicalize(&spritesheet_path).map_err(|error| {
        format!("PET_IMPORT_SPRITESHEET::Could not resolve the spritesheet ({error})")
    })?;
    if !resolved_spritesheet.starts_with(&source_root) {
        return Err("PET_IMPORT_PATH::The spritesheet must stay inside the selected folder".into());
    }
    let spritesheet = read_bounded_file(
        &resolved_spritesheet,
        MAX_SPRITESHEET_BYTES,
        "PET_IMPORT_SPRITESHEET",
    )?;
    local_package_from_parts(definition, spritesheet)
}

fn read_zip_entry(
    archive: &mut ZipArchive<File>,
    path: &Path,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("PET_IMPORT_ARCHIVE::Could not read ZIP entry ({error})"))?;
        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| "PET_IMPORT_ARCHIVE::The ZIP contains an unsafe path".to_string())?;
        if enclosed != path {
            continue;
        }
        if entry.is_dir()
            || entry
                .unix_mode()
                .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("PET_IMPORT_ARCHIVE::Expected a regular file in the ZIP".into());
        }
        if entry.size() > max_bytes as u64 {
            return Err("PET_IMPORT_SIZE::A pet package file is too large".into());
        }
        let mut bytes = Vec::with_capacity(entry.size() as usize);
        entry
            .by_ref()
            .take(max_bytes as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|error| {
                format!("PET_IMPORT_ARCHIVE::Could not extract ZIP entry ({error})")
            })?;
        if bytes.len() > max_bytes {
            return Err("PET_IMPORT_SIZE::A pet package file is too large".into());
        }
        return Ok(bytes);
    }
    Err("PET_IMPORT_ARCHIVE::A referenced package file is missing from the ZIP".into())
}

fn local_package_from_zip(source: &Path) -> Result<LocalPackage, String> {
    let metadata = fs::symlink_metadata(source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not inspect the selected ZIP ({error})")
    })?;
    if !metadata.file_type().is_file() || metadata.file_type().is_symlink() {
        return Err("PET_IMPORT_SOURCE::Select a regular ZIP package".into());
    }
    if metadata.len() > MAX_LOCAL_ARCHIVE_BYTES {
        return Err("PET_IMPORT_SIZE::The ZIP package is larger than 25 MB".into());
    }
    if source
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| !value.eq_ignore_ascii_case("zip"))
        .unwrap_or(true)
    {
        return Err("PET_IMPORT_SOURCE::The selected file must be a ZIP package".into());
    }
    let file = File::open(source)
        .map_err(|error| format!("PET_IMPORT_SOURCE::Could not open the selected ZIP ({error})"))?;
    let mut archive = ZipArchive::new(file)
        .map_err(|error| format!("PET_IMPORT_ARCHIVE::The selected ZIP is invalid ({error})"))?;
    if archive.len() == 0 || archive.len() > MAX_LOCAL_ARCHIVE_ENTRIES {
        return Err("PET_IMPORT_ARCHIVE::The ZIP contains an unsupported number of entries".into());
    }

    let mut expanded_bytes = 0_u64;
    let mut seen = HashSet::new();
    let mut manifest_paths = Vec::new();
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(|error| {
            format!("PET_IMPORT_ARCHIVE::Could not inspect ZIP entry ({error})")
        })?;
        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| "PET_IMPORT_ARCHIVE::The ZIP contains an unsafe path".to_string())?;
        if !seen.insert(enclosed.clone()) {
            return Err("PET_IMPORT_ARCHIVE::The ZIP contains duplicate paths".into());
        }
        if entry
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("PET_IMPORT_ARCHIVE::ZIP symlinks are not supported".into());
        }
        expanded_bytes = expanded_bytes.saturating_add(entry.size());
        if expanded_bytes > MAX_LOCAL_ARCHIVE_EXPANDED_BYTES {
            return Err("PET_IMPORT_SIZE::The expanded ZIP package is too large".into());
        }
        let ignored = enclosed
            .components()
            .next()
            .is_some_and(|component| component.as_os_str() == "__MACOSX");
        if !ignored
            && !entry.is_dir()
            && enclosed.file_name().is_some_and(|name| name == "pet.json")
            && enclosed.components().count() <= 2
        {
            manifest_paths.push(enclosed);
        }
    }
    if manifest_paths.len() != 1 {
        return Err(
            "PET_IMPORT_MANIFEST::The ZIP must contain exactly one root-level pet.json".into(),
        );
    }
    let manifest_path = manifest_paths.remove(0);
    let manifest_bytes = read_zip_entry(&mut archive, &manifest_path, MAX_PET_JSON_BYTES)?;
    let definition = parse_local_definition(&manifest_bytes)?;
    let manifest_parent = manifest_path.parent().unwrap_or_else(|| Path::new(""));
    let spritesheet_path = manifest_parent.join(&definition.spritesheet_path);
    let spritesheet = read_zip_entry(&mut archive, &spritesheet_path, MAX_SPRITESHEET_BYTES)?;
    local_package_from_parts(definition, spritesheet)
}

fn parse_local_package(source: &Path) -> Result<LocalPackage, String> {
    if source.is_dir() {
        local_package_from_directory(source)
    } else {
        local_package_from_zip(source)
    }
}

fn safe_local_manifest(package: &LocalPackage, spritesheet_name: &str) -> Value {
    let mut manifest = json!({
        "id": package.slug,
        "displayName": package.display_name,
        "description": package.description,
        "spriteVersionNumber": package.sprite_version_number,
        "spritesheetPath": spritesheet_name,
    });
    let Some(object) = manifest.as_object_mut() else {
        return manifest;
    };
    for (key, value) in [
        ("kind", package.kind.as_str()),
        ("submittedBy", package.submitted_by.as_str()),
        ("license", package.license.as_str()),
        ("sourceUrl", package.source_url.as_str()),
        ("packageVersion", package.package_version.as_str()),
    ] {
        if !value.is_empty() {
            object.insert(key.to_string(), Value::String(value.to_string()));
        }
    }
    if !package.tags.is_empty() {
        object.insert("tags".to_string(), json!(package.tags));
    }
    manifest
}

fn installed_pet_from_directory(directory: &Path) -> Result<InstalledPet, String> {
    let manifest_bytes = read_bounded_file(
        &directory.join("pet.json"),
        MAX_PET_JSON_BYTES,
        "PET_IMPORT_MANIFEST",
    )?;
    let definition = parse_local_definition(&manifest_bytes)?;
    let directory_root = fs::canonicalize(directory).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not resolve the installed pet folder ({error})")
    })?;
    let spritesheet_path =
        fs::canonicalize(directory.join(&definition.spritesheet_path)).map_err(|error| {
            format!("PET_IMPORT_SPRITESHEET::Could not resolve the spritesheet ({error})")
        })?;
    if !spritesheet_path.starts_with(&directory_root) {
        return Err("PET_IMPORT_PATH::The spritesheet must stay inside the pet folder".into());
    }
    let spritesheet = read_bounded_file(
        &spritesheet_path,
        MAX_SPRITESHEET_BYTES,
        "PET_IMPORT_SPRITESHEET",
    )?;
    validate_spritesheet(&spritesheet, definition.sprite_version_number)
        .map_err(|error| error.replacen("PETDEX_", "PET_IMPORT_", 1))?;
    let metadata = read_companion_metadata(directory);
    let origin = metadata
        .as_ref()
        .map(|value| value.origin.as_str())
        .filter(|value| matches!(*value, "petdex" | "local"))
        .unwrap_or("external")
        .to_string();
    let source_path = metadata
        .as_ref()
        .map(|value| value.source_path.as_str())
        .unwrap_or_default();
    Ok(InstalledPet {
        slug: definition.slug,
        display_name: definition.display_name,
        description: definition.description,
        kind: metadata
            .as_ref()
            .map(|value| value.kind.clone())
            .filter(|value| !value.is_empty())
            .unwrap_or(definition.kind),
        submitted_by: metadata
            .as_ref()
            .map(|value| value.submitted_by.clone())
            .filter(|value| !value.is_empty())
            .unwrap_or(definition.submitted_by),
        license: metadata
            .as_ref()
            .map(|value| value.license.clone())
            .filter(|value| !value.is_empty())
            .unwrap_or(definition.license),
        source_url: metadata
            .as_ref()
            .map(|value| value.source_url.clone())
            .filter(|value| !value.is_empty())
            .unwrap_or(definition.source_url),
        package_version: metadata
            .as_ref()
            .map(|value| value.package_version.clone())
            .filter(|value| !value.is_empty())
            .unwrap_or(definition.package_version),
        tags: metadata
            .as_ref()
            .map(|value| value.tags.clone())
            .filter(|value| !value.is_empty())
            .unwrap_or(definition.tags),
        spritesheet_path: spritesheet_path.to_string_lossy().into_owned(),
        sprite_version_number: definition.sprite_version_number,
        repairable: origin == "petdex" || (origin == "local" && Path::new(source_path).exists()),
        healthy: true,
        origin,
    })
}

fn invalid_managed_pet(directory: &Path) -> Option<InstalledPet> {
    let metadata = read_companion_metadata(directory)?;
    if !matches!(metadata.origin.as_str(), "petdex" | "local") {
        return None;
    }
    let slug = directory.file_name()?.to_str()?.to_string();
    if !valid_slug(&slug) {
        return None;
    }
    let repairable = metadata.origin == "petdex"
        || (metadata.origin == "local"
            && !metadata.source_path.is_empty()
            && Path::new(&metadata.source_path).exists());
    Some(InstalledPet {
        slug: slug.clone(),
        display_name: if metadata.display_name.is_empty() {
            slug
        } else {
            metadata.display_name.clone()
        },
        description: String::new(),
        kind: metadata.kind.clone(),
        submitted_by: metadata.submitted_by.clone(),
        license: metadata.license.clone(),
        source_url: metadata.source_url.clone(),
        package_version: metadata.package_version.clone(),
        tags: metadata.tags.clone(),
        spritesheet_path: if metadata.spritesheet_name.is_empty() {
            String::new()
        } else {
            directory
                .join(&metadata.spritesheet_name)
                .to_string_lossy()
                .into_owned()
        },
        sprite_version_number: if matches!(metadata.sprite_version_number, 1 | 2) {
            metadata.sprite_version_number
        } else {
            1
        },
        origin: metadata.origin,
        repairable,
        healthy: false,
    })
}

fn install_local_package(source: &Path) -> Result<LocalPetImportResult, String> {
    let package = parse_local_package(source)?;
    let pets_directory = codex_pets_directory()?;
    fs::create_dir_all(&pets_directory).map_err(|error| {
        format!("PET_DIRECTORY::Could not create the Codex pets directory ({error})")
    })?;
    let destination = pets_directory.join(&package.slug);
    if destination.exists() {
        let manifest_bytes = fs::read(destination.join("pet.json")).unwrap_or_default();
        let compatible = serde_json::from_slice::<Value>(&manifest_bytes).is_ok_and(|value| {
            value.get("id").and_then(Value::as_str) == Some(package.slug.as_str())
                && value.get("displayName").and_then(Value::as_str)
                    == Some(package.display_name.as_str())
        });
        if !compatible {
            return Err(
                "PET_INSTALL_CONFLICT::A different local pet already uses this package ID".into(),
            );
        }
    }

    let staging = unique_work_directory(
        &pets_directory,
        "codex-usage-companion-import",
        &package.slug,
    );
    fs::create_dir(&staging)
        .map_err(|error| format!("PET_DIRECTORY::Could not prepare the pet package ({error})"))?;
    let spritesheet_name = format!("spritesheet.{}", package.spritesheet_extension);
    let manifest_bytes =
        serde_json::to_vec_pretty(&safe_local_manifest(&package, &spritesheet_name))
            .map_err(|error| format!("PET_IMPORT_MANIFEST::Could not write pet.json ({error})"))?;
    let companion_metadata = CompanionPackageMetadata {
        schema_version: 1,
        origin: "local".into(),
        display_name: package.display_name.clone(),
        sprite_version_number: package.sprite_version_number,
        spritesheet_name: spritesheet_name.clone(),
        source_path: source.to_string_lossy().into_owned(),
        source_url: package.source_url.clone(),
        source_spritesheet_url: String::new(),
        submitted_by: package.submitted_by.clone(),
        kind: package.kind.clone(),
        license: package.license.clone(),
        package_version: package.package_version.clone(),
        tags: package.tags.clone(),
        spritesheet_sha256: sha256_hex(&package.spritesheet),
        installed_at: now_millis(),
    };
    let companion_bytes = serde_json::to_vec_pretty(&companion_metadata).map_err(|error| {
        format!("PET_IMPORT_MANIFEST::Could not write companion metadata ({error})")
    })?;
    let write_result = fs::write(staging.join(&spritesheet_name), &package.spritesheet)
        .and_then(|_| fs::write(staging.join(COMPANION_METADATA_FILE), companion_bytes))
        .and_then(|_| fs::write(staging.join("pet.json"), manifest_bytes));
    if let Err(error) = write_result {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!(
            "PET_WRITE::Could not write the pet package ({error})"
        ));
    }
    let replaced = match replace_package_directory(&staging, &destination) {
        Ok(replaced) => replaced,
        Err(error) => {
            let _ = fs::remove_dir_all(&staging);
            return Err(error);
        }
    };
    let pet = installed_pet_from_directory(&destination)?;
    Ok(LocalPetImportResult { pet, replaced })
}

fn workshop_package_from_installed(
    slug: &str,
    metadata: &PetWorkshopMetadata,
) -> Result<LocalPackage, String> {
    if !valid_slug(slug) {
        return Err("PETDEX_NOT_FOUND::The selected pet ID is invalid".into());
    }
    let pets_directory = codex_pets_directory()?;
    let source = pets_directory.join(slug);
    let source_metadata = fs::symlink_metadata(&source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not inspect the installed pet folder ({error})")
    })?;
    if !source_metadata.file_type().is_dir() || source_metadata.file_type().is_symlink() {
        return Err("PET_IMPORT_SOURCE::The installed pet must be a regular directory".into());
    }
    let manifest_bytes = read_bounded_file(
        &source.join("pet.json"),
        MAX_PET_JSON_BYTES,
        "PET_IMPORT_MANIFEST",
    )?;
    let current = parse_local_definition(&manifest_bytes)?;
    let spritesheet_path =
        fs::canonicalize(source.join(&current.spritesheet_path)).map_err(|error| {
            format!("PET_IMPORT_SPRITESHEET::Could not resolve the installed spritesheet ({error})")
        })?;
    let source_root = fs::canonicalize(&source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not resolve the installed pet folder ({error})")
    })?;
    if !spritesheet_path.starts_with(&source_root) {
        return Err("PET_IMPORT_PATH::The spritesheet must stay inside the pet folder".into());
    }
    let spritesheet = read_bounded_file(
        &spritesheet_path,
        MAX_SPRITESHEET_BYTES,
        "PET_IMPORT_SPRITESHEET",
    )?;
    let extension = validate_spritesheet(&spritesheet, current.sprite_version_number)
        .map_err(|error| error.replacen("PETDEX_", "PET_IMPORT_", 1))?;
    let candidate = json!({
        "id": slug,
        "displayName": metadata.display_name,
        "description": metadata.description,
        "kind": metadata.kind,
        "submittedBy": metadata.submitted_by,
        "license": metadata.license,
        "sourceUrl": metadata.source_url,
        "packageVersion": metadata.package_version,
        "tags": metadata.tags,
        "spriteVersionNumber": current.sprite_version_number,
        "spritesheetPath": format!("spritesheet.{extension}"),
    });
    let definition =
        parse_local_definition(&serde_json::to_vec(&candidate).map_err(|error| {
            format!("PET_IMPORT_MANIFEST::Could not prepare metadata ({error})")
        })?)?;
    local_package_from_parts(definition, spritesheet)
}

fn inspect_installed_spritesheet(slug: &str) -> Result<PetSpriteInspection, String> {
    if !valid_slug(slug) {
        return Err("PETDEX_NOT_FOUND::The selected pet ID is invalid".into());
    }
    let source = codex_pets_directory()?.join(slug);
    let source_metadata = fs::symlink_metadata(&source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not inspect the installed pet folder ({error})")
    })?;
    if !source_metadata.file_type().is_dir() || source_metadata.file_type().is_symlink() {
        return Err("PET_IMPORT_SOURCE::The installed pet must be a regular directory".into());
    }
    let manifest_bytes = read_bounded_file(
        &source.join("pet.json"),
        MAX_PET_JSON_BYTES,
        "PET_IMPORT_MANIFEST",
    )?;
    let definition = parse_local_definition(&manifest_bytes)?;
    let source_root = fs::canonicalize(&source).map_err(|error| {
        format!("PET_IMPORT_SOURCE::Could not resolve the installed pet folder ({error})")
    })?;
    let spritesheet_path =
        fs::canonicalize(source.join(&definition.spritesheet_path)).map_err(|error| {
            format!("PET_IMPORT_SPRITESHEET::Could not resolve the installed spritesheet ({error})")
        })?;
    if !spritesheet_path.starts_with(&source_root) {
        return Err("PET_IMPORT_PATH::The spritesheet must stay inside the pet folder".into());
    }
    let spritesheet = read_bounded_file(
        &spritesheet_path,
        MAX_SPRITESHEET_BYTES,
        "PET_IMPORT_SPRITESHEET",
    )?;
    inspect_spritesheet(&spritesheet, definition.sprite_version_number)
        .map_err(|error| error.replacen("PETDEX_", "PET_IMPORT_", 1))
}

fn write_workshop_package(
    package: &LocalPackage,
    destination: &Path,
    source_path: &str,
) -> Result<InstalledPet, String> {
    let parent = destination
        .parent()
        .ok_or_else(|| "PET_DIRECTORY::The pet directory has no parent".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("PET_DIRECTORY::Could not prepare the pet package ({error})"))?;
    let staging = unique_work_directory(parent, "codex-usage-companion-workshop", &package.slug);
    fs::create_dir(&staging).map_err(|error| {
        format!("PET_DIRECTORY::Could not prepare the workshop package ({error})")
    })?;
    let spritesheet_name = format!("spritesheet.{}", package.spritesheet_extension);
    let manifest_bytes =
        serde_json::to_vec_pretty(&safe_local_manifest(package, &spritesheet_name))
            .map_err(|error| format!("PET_IMPORT_MANIFEST::Could not write pet.json ({error})"))?;
    let companion_metadata = CompanionPackageMetadata {
        schema_version: 1,
        origin: "local".into(),
        display_name: package.display_name.clone(),
        sprite_version_number: package.sprite_version_number,
        spritesheet_name: spritesheet_name.clone(),
        source_path: source_path.to_string(),
        source_url: package.source_url.clone(),
        source_spritesheet_url: String::new(),
        submitted_by: package.submitted_by.clone(),
        kind: package.kind.clone(),
        license: package.license.clone(),
        package_version: package.package_version.clone(),
        tags: package.tags.clone(),
        spritesheet_sha256: sha256_hex(&package.spritesheet),
        installed_at: now_millis(),
    };
    let companion_bytes = serde_json::to_vec_pretty(&companion_metadata).map_err(|error| {
        format!("PET_IMPORT_MANIFEST::Could not write companion metadata ({error})")
    })?;
    let write_result = fs::write(staging.join(&spritesheet_name), &package.spritesheet)
        .and_then(|_| fs::write(staging.join(COMPANION_METADATA_FILE), companion_bytes))
        .and_then(|_| fs::write(staging.join("pet.json"), manifest_bytes));
    if let Err(error) = write_result {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!(
            "PET_WRITE::Could not write the workshop package ({error})"
        ));
    }
    if let Err(error) = replace_package_directory(&staging, destination) {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    installed_pet_from_directory(destination)
}

fn export_workshop_package(
    package: &LocalPackage,
    destination: &Path,
) -> Result<PetWorkshopExportResult, String> {
    let mut destination = destination.to_path_buf();
    if destination
        .extension()
        .and_then(|value| value.to_str())
        .is_none()
    {
        destination.set_extension("zip");
    }
    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or_else(|| "PET_EXPORT_DESTINATION::The export destination is invalid".to_string())?;
    fs::create_dir_all(parent).map_err(|error| {
        format!("PET_EXPORT_DESTINATION::Could not prepare the destination ({error})")
    })?;
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let spritesheet_name = format!("spritesheet.{}", package.spritesheet_extension);
    let manifest = serde_json::to_vec_pretty(&safe_local_manifest(package, &spritesheet_name))
        .map_err(|error| format!("PET_EXPORT_MANIFEST::Could not serialize pet.json ({error})"))?;
    let staging = unique_work_directory(parent, "codex-usage-companion-export", &package.slug);
    let write_result = (|| -> Result<(), String> {
        let file = File::create(&staging).map_err(|error| {
            format!("PET_EXPORT_DESTINATION::Could not create the ZIP ({error})")
        })?;
        let mut archive = ZipWriter::new(file);
        archive
            .start_file("pet.json", options)
            .map_err(|error| format!("PET_EXPORT_WRITE::Could not start pet.json ({error})"))?;
        archive
            .write_all(&manifest)
            .map_err(|error| format!("PET_EXPORT_WRITE::Could not write pet.json ({error})"))?;
        archive
            .start_file(&spritesheet_name, options)
            .map_err(|error| {
                format!("PET_EXPORT_WRITE::Could not start the spritesheet ({error})")
            })?;
        archive.write_all(&package.spritesheet).map_err(|error| {
            format!("PET_EXPORT_WRITE::Could not write the spritesheet ({error})")
        })?;
        archive
            .finish()
            .map_err(|error| format!("PET_EXPORT_WRITE::Could not finish the ZIP ({error})"))?;
        Ok(())
    })();
    if let Err(error) = write_result {
        let _ = fs::remove_file(&staging);
        return Err(error);
    }
    if let Err(error) = replace_export_file(&staging, &destination) {
        let _ = fs::remove_file(&staging);
        return Err(error);
    }
    let bytes = fs::metadata(&destination)
        .map_err(|error| format!("PET_EXPORT_WRITE::Could not inspect the ZIP ({error})"))?
        .len();
    Ok(PetWorkshopExportResult {
        slug: package.slug.clone(),
        destination_path: destination.to_string_lossy().into_owned(),
        bytes,
    })
}

fn export_creator_template(
    version: u8,
    destination: &Path,
) -> Result<PetCreatorTemplateExportResult, String> {
    let rows = match version {
        1 => 9,
        2 => 11,
        _ => {
            return Err(
                "PET_TEMPLATE_VERSION::Only Codex pet template v1 or v2 is supported".into(),
            )
        }
    };
    let mut destination = destination.to_path_buf();
    if destination
        .extension()
        .and_then(|value| value.to_str())
        .is_none()
    {
        destination.set_extension("zip");
    }
    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or_else(|| "PET_EXPORT_DESTINATION::The template destination is invalid".to_string())?;
    fs::create_dir_all(parent).map_err(|error| {
        format!("PET_EXPORT_DESTINATION::Could not prepare the template destination ({error})")
    })?;

    let width = 8 * 192;
    let height = rows * 208;
    let image = DynamicImage::ImageRgba8(RgbaImage::new(width, height));
    let mut spritesheet = Cursor::new(Vec::new());
    image
        .write_to(&mut spritesheet, ImageFormat::Png)
        .map_err(|error| {
            format!("PET_TEMPLATE_IMAGE::Could not create the template spritesheet ({error})")
        })?;
    let manifest = serde_json::to_vec_pretty(&json!({
        "id": "my-codex-pet",
        "displayName": "My Codex Pet",
        "description": "",
        "spriteVersionNumber": version,
        "spritesheetPath": "spritesheet.png",
        "author": "",
        "license": "",
        "sourceUrl": "",
        "packageVersion": "0.1.0",
        "kind": "character",
        "tags": []
    }))
    .map_err(|error| format!("PET_TEMPLATE_MANIFEST::Could not create pet.json ({error})"))?;
    let guide = format!(
        "# Codex pet creator template v{version}\n\n\
         - Canvas: {width} x {height} pixels\n\
         - Grid: 8 columns x {rows} rows\n\
         - Frame: 192 x 208 pixels\n\
         - Keep each animation inside its frame to avoid clipping.\n\
         - Replace the transparent spritesheet.png with your art.\n\
         - Update every placeholder in pet.json, especially id, displayName, author, license, and sourceUrl.\n\
         - Use a unique id containing only letters, numbers, hyphens, or underscores.\n\
         - Validate and preview every animation row in Codex Pet & Usage Companion before sharing.\n\n\
         This template contains no account data and is not installed automatically.\n"
    );

    let staging = unique_work_directory(
        parent,
        "codex-usage-companion-template",
        &version.to_string(),
    );
    let write_result = (|| -> Result<(), String> {
        let file = File::create(&staging).map_err(|error| {
            format!("PET_EXPORT_DESTINATION::Could not create the template ZIP ({error})")
        })?;
        let mut archive = ZipWriter::new(file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        archive
            .start_file("pet.json", options)
            .map_err(|error| format!("PET_TEMPLATE_WRITE::Could not start pet.json ({error})"))?;
        archive
            .write_all(&manifest)
            .map_err(|error| format!("PET_TEMPLATE_WRITE::Could not write pet.json ({error})"))?;
        archive
            .start_file("spritesheet.png", options)
            .map_err(|error| {
                format!("PET_TEMPLATE_WRITE::Could not start spritesheet.png ({error})")
            })?;
        archive.write_all(spritesheet.get_ref()).map_err(|error| {
            format!("PET_TEMPLATE_WRITE::Could not write spritesheet.png ({error})")
        })?;
        archive
            .start_file("CREATOR-GUIDE.md", options)
            .map_err(|error| {
                format!("PET_TEMPLATE_WRITE::Could not start the creator guide ({error})")
            })?;
        archive.write_all(guide.as_bytes()).map_err(|error| {
            format!("PET_TEMPLATE_WRITE::Could not write the creator guide ({error})")
        })?;
        archive.finish().map_err(|error| {
            format!("PET_TEMPLATE_WRITE::Could not finish the template ZIP ({error})")
        })?;
        replace_export_file(&staging, &destination)
    })();
    if let Err(error) = write_result {
        let _ = fs::remove_file(&staging);
        return Err(error);
    }
    let bytes = fs::metadata(&destination)
        .map_err(|error| {
            format!("PET_TEMPLATE_WRITE::Could not inspect the template ZIP ({error})")
        })?
        .len();
    Ok(PetCreatorTemplateExportResult {
        sprite_version_number: version,
        destination_path: destination.to_string_lossy().into_owned(),
        bytes,
    })
}

fn write_petdex_companion_metadata(
    staging: &Path,
    pet: &RemotePet,
    spritesheet: &[u8],
) -> Result<(), String> {
    let metadata = CompanionPackageMetadata {
        schema_version: 1,
        origin: "petdex".into(),
        display_name: pet.display_name.clone(),
        sprite_version_number: pet.sprite_version_number,
        spritesheet_name: validate_spritesheet(spritesheet, pet.sprite_version_number)
            .map(|extension| format!("spritesheet.{extension}"))?,
        source_path: String::new(),
        source_url: format!("https://petdex.dev/pets/{}", pet.slug),
        source_spritesheet_url: pet.spritesheet_url.clone(),
        submitted_by: pet.submitted_by.clone().unwrap_or_default(),
        kind: pet.kind.clone().unwrap_or_default(),
        license: String::new(),
        package_version: String::new(),
        tags: Vec::new(),
        spritesheet_sha256: sha256_hex(spritesheet),
        installed_at: now_millis(),
    };
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|error| {
        format!("PETDEX_PACKAGE::Could not serialize companion metadata ({error})")
    })?;
    fs::write(staging.join(COMPANION_METADATA_FILE), bytes)
        .map_err(|error| format!("PET_WRITE::Could not write companion metadata ({error})"))
}

fn install_pet(slug: &str) -> Result<PetdexInstallResult, String> {
    if !valid_slug(slug) {
        return Err("PETDEX_NOT_FOUND::The selected Petdex pet ID is invalid".into());
    }
    let mut manifest = load_manifest(false)?;
    let pet = if let Some(pet) = manifest.pets.into_iter().find(|pet| pet.slug == slug) {
        pet
    } else {
        manifest = load_manifest(true)?;
        manifest
            .pets
            .into_iter()
            .find(|pet| pet.slug == slug)
            .ok_or_else(|| {
                "PETDEX_NOT_FOUND::The selected pet is no longer in Petdex".to_string()
            })?
    };

    let client = http_client()?;
    let pet_json = download_limited(
        &client,
        validate_asset_url(&pet.pet_json_url)?,
        MAX_PET_JSON_BYTES,
        "PETDEX_PET_JSON_SIZE",
    )?;
    let remote_definition: Value = serde_json::from_slice(&pet_json)
        .map_err(|_| "PETDEX_PACKAGE::The Petdex pet.json is invalid".to_string())?;
    if remote_definition.get("id").and_then(Value::as_str) != Some(pet.slug.as_str()) {
        return Err("PETDEX_PACKAGE::The Petdex pet ID does not match its manifest".into());
    }
    let description = remote_definition
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();

    let spritesheet = download_limited(
        &client,
        validate_asset_url(&pet.spritesheet_url)?,
        MAX_SPRITESHEET_BYTES,
        "PETDEX_SPRITESHEET_SIZE",
    )?;
    let extension = validate_spritesheet(&spritesheet, pet.sprite_version_number)?;

    let pets_directory = codex_pets_directory()?;
    fs::create_dir_all(&pets_directory).map_err(|error| {
        format!("PET_DIRECTORY::Could not create the Codex pets directory ({error})")
    })?;
    let destination = pets_directory.join(&pet.slug);
    if destination.exists() && !existing_package_is_compatible(&destination, &pet) {
        return Err(
            "PET_INSTALL_CONFLICT::A different local pet already uses this Petdex ID".into(),
        );
    }

    let staging =
        unique_work_directory(&pets_directory, "codex-usage-companion-install", &pet.slug);
    fs::create_dir(&staging)
        .map_err(|error| format!("PET_DIRECTORY::Could not prepare the pet package ({error})"))?;
    let spritesheet_name = format!("spritesheet.{extension}");
    let local_manifest = json!({
        "id": pet.slug,
        "displayName": pet.display_name,
        "description": description,
        "spriteVersionNumber": pet.sprite_version_number,
        "spritesheetPath": spritesheet_name,
    });
    let manifest_bytes = serde_json::to_vec_pretty(&local_manifest).map_err(|error| {
        format!("PETDEX_PACKAGE::Could not serialize the local pet manifest ({error})")
    })?;
    let write_result = fs::write(staging.join(&spritesheet_name), &spritesheet)
        .map_err(|error| format!("PET_WRITE::Could not write the spritesheet ({error})"))
        .and_then(|_| write_petdex_companion_metadata(&staging, &pet, &spritesheet))
        .and_then(|_| {
            fs::write(staging.join("pet.json"), manifest_bytes)
                .map_err(|error| format!("PET_WRITE::Could not write pet.json ({error})"))
        });
    if let Err(error) = write_result {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!(
            "PET_WRITE::Could not write the pet package ({error})"
        ));
    }

    let already_installed = match replace_package_directory(&staging, &destination) {
        Ok(installed) => installed,
        Err(error) => {
            let _ = fs::remove_dir_all(&staging);
            return Err(error);
        }
    };
    Ok(PetdexInstallResult {
        slug: pet.slug,
        display_name: pet.display_name,
        directory_path: destination.to_string_lossy().into_owned(),
        already_installed,
        sprite_version_number: pet.sprite_version_number,
        method: "petdex-community-package",
    })
}

#[tauri::command]
pub(crate) async fn install_petdex_pet(slug: String) -> Result<PetdexInstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || install_pet(&slug))
        .await
        .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn import_local_pet_package(
    source_path: String,
) -> Result<LocalPetImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if source_path.trim().is_empty() || source_path.len() > 32_768 {
            return Err("PET_IMPORT_SOURCE::The selected package path is invalid".to_string());
        }
        install_local_package(Path::new(&source_path))
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn update_installed_pet_metadata(
    slug: String,
    metadata: PetWorkshopMetadata,
) -> Result<InstalledPet, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let package = workshop_package_from_installed(&slug, &metadata)?;
        let destination = codex_pets_directory()?.join(&slug);
        write_workshop_package(&package, &destination, "")
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn export_pet_package(
    slug: String,
    metadata: PetWorkshopMetadata,
    destination_path: String,
) -> Result<PetWorkshopExportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if destination_path.trim().is_empty() || destination_path.len() > 32_768 {
            return Err("PET_EXPORT_DESTINATION::The export destination is invalid".to_string());
        }
        let package = workshop_package_from_installed(&slug, &metadata)?;
        export_workshop_package(&package, Path::new(&destination_path))
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn inspect_pet_spritesheet(slug: String) -> Result<PetSpriteInspection, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_installed_spritesheet(&slug))
        .await
        .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn export_pet_creator_template(
    sprite_version_number: u8,
    destination_path: String,
) -> Result<PetCreatorTemplateExportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if destination_path.trim().is_empty() || destination_path.len() > 32_768 {
            return Err("PET_EXPORT_DESTINATION::The template destination is invalid".to_string());
        }
        export_creator_template(sprite_version_number, Path::new(&destination_path))
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn list_installed_pets() -> Result<Vec<InstalledPet>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pets_directory = codex_pets_directory()?;
        let Ok(entries) = fs::read_dir(&pets_directory) else {
            return Ok(Vec::new());
        };
        let mut pets = entries
            .flatten()
            .filter_map(|entry| {
                let metadata = fs::symlink_metadata(entry.path()).ok()?;
                if !metadata.file_type().is_dir() || metadata.file_type().is_symlink() {
                    return None;
                }
                installed_pet_from_directory(&entry.path())
                    .ok()
                    .or_else(|| invalid_managed_pet(&entry.path()))
            })
            .collect::<Vec<_>>();
        pets.sort_by(|left, right| {
            left.display_name
                .to_lowercase()
                .cmp(&right.display_name.to_lowercase())
                .then_with(|| left.slug.cmp(&right.slug))
        });
        Ok(pets)
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn repair_installed_pet(slug: String) -> Result<InstalledPet, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !valid_slug(&slug) {
            return Err("PETDEX_NOT_FOUND::The selected pet ID is invalid".to_string());
        }
        let pets_directory = codex_pets_directory()?;
        let destination = pets_directory.join(&slug);
        let metadata = read_companion_metadata(&destination).ok_or_else(|| {
            "PET_REPAIR_UNAVAILABLE::This pet was not installed by the companion".to_string()
        })?;
        match metadata.origin.as_str() {
            "petdex" => {
                install_pet(&slug)?;
            }
            "local" if !metadata.source_path.is_empty() => {
                let source = Path::new(&metadata.source_path);
                if !source.exists() {
                    return Err(
                        "PET_REPAIR_SOURCE_MISSING::The original local package is no longer available"
                            .into(),
                    );
                }
                install_local_package(source)?;
            }
            _ => {
                return Err(
                    "PET_REPAIR_UNAVAILABLE::This pet has no trusted repair source".into(),
                )
            }
        }
        installed_pet_from_directory(&destination)
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[tauri::command]
pub(crate) async fn uninstall_petdex_pet(slug: String) -> Result<PetdexUninstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !valid_slug(&slug) {
            return Err("PETDEX_NOT_FOUND::The selected Petdex pet ID is invalid".to_string());
        }
        let pets_directory = codex_pets_directory()?;
        let destination = pets_directory.join(&slug);
        if !destination.exists() {
            return Ok(PetdexUninstallResult {
                slug,
                removed: false,
                directory_path: destination.to_string_lossy().into_owned(),
            });
        }
        let metadata = fs::symlink_metadata(&destination).map_err(|error| {
            format!("PET_DIRECTORY::Could not inspect the local pet package ({error})")
        })?;
        if !metadata.file_type().is_dir() || metadata.file_type().is_symlink() {
            return Err("PET_INSTALL_CONFLICT::The selected pet path is not a directory".into());
        }
        fs::remove_dir_all(&destination).map_err(|error| {
            format!("PET_WRITE::Could not remove the local pet package ({error})")
        })?;
        Ok(PetdexUninstallResult {
            slug,
            removed: true,
            directory_path: destination.to_string_lossy().into_owned(),
        })
    })
    .await
    .map_err(|error| format!("PETDEX_TASK::{error}"))?
}

#[cfg(test)]
mod tests {
    use super::{
        download_limited, export_creator_template, export_workshop_package, fetch_remote_manifest,
        http_client, inspect_spritesheet, invalid_managed_pet, local_package_from_zip,
        parse_local_definition, relative_spritesheet_path, valid_slug, validate_asset_url,
        validate_spritesheet, CompanionPackageMetadata, LocalPackage, COMPANION_METADATA_FILE,
        MAX_SPRITESHEET_BYTES,
    };
    use image::{DynamicImage, ImageFormat, RgbaImage};
    use std::{
        fs::{self, File},
        io::{Cursor, Write},
        time::{SystemTime, UNIX_EPOCH},
    };
    use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

    fn valid_v2_png() -> Vec<u8> {
        let image = DynamicImage::ImageRgba8(RgbaImage::new(96, 143));
        let mut bytes = Cursor::new(Vec::new());
        image
            .write_to(&mut bytes, ImageFormat::Png)
            .expect("test image should encode");
        bytes.into_inner()
    }

    #[test]
    fn accepts_safe_petdex_slugs() {
        assert!(valid_slug("boba-cat_2"));
        assert!(!valid_slug("../boba"));
        assert!(!valid_slug("boba/cat"));
    }

    #[test]
    fn reports_empty_and_edge_touching_animation_frames() {
        let empty_report =
            inspect_spritesheet(&valid_v2_png(), 2).expect("valid sprite grid should inspect");
        assert_eq!(empty_report.rows, 11);
        assert_eq!(empty_report.frames.len(), 88);
        assert_eq!(empty_report.empty_frame_count, 88);

        let mut image = RgbaImage::new(96, 143);
        image.put_pixel(0, 0, image::Rgba([255, 128, 0, 255]));
        let mut bytes = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(image)
            .write_to(&mut bytes, ImageFormat::Png)
            .expect("test image should encode");
        let report =
            inspect_spritesheet(bytes.get_ref(), 2).expect("visible sprite should inspect");
        assert_eq!(report.empty_frame_count, 87);
        assert_eq!(report.edge_frame_count, 1);
        assert!(report.frames[0].touches_edge);
        assert_eq!(report.frames[0].visible_pixels, 1);
    }

    #[test]
    fn exports_a_safe_v2_creator_template() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be valid")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("codex-pet-template-{stamp}.zip"));
        let result = export_creator_template(2, &path).expect("template ZIP should export");
        assert_eq!(result.sprite_version_number, 2);
        assert!(result.bytes > 0);

        let file = File::open(&path).expect("template ZIP should open");
        let mut archive = zip::ZipArchive::new(file).expect("template ZIP should parse");
        assert!(archive.by_name("pet.json").is_ok());
        assert!(archive.by_name("spritesheet.png").is_ok());
        assert!(archive.by_name("CREATOR-GUIDE.md").is_ok());
        fs::remove_file(path).expect("template ZIP should be removed");
    }

    #[test]
    fn restricts_assets_to_the_petdex_asset_host() {
        assert!(validate_asset_url("https://assets.petdex.dev/pets/boba/sprite.webp").is_ok());
        assert!(validate_asset_url("http://assets.petdex.dev/pets/boba/sprite.webp").is_err());
        assert!(validate_asset_url("https://example.com/sprite.webp").is_err());
    }

    #[test]
    fn validates_local_manifest_fields_and_paths() {
        let manifest = br#"{
            "id":"local-fox",
            "displayName":"Local Fox",
            "description":"A local companion.",
            "spriteVersionNumber":2,
            "spritesheetPath":"spritesheet.png",
            "author":"Nemo",
            "license":"CC BY 4.0",
            "sourceUrl":"https://example.com/local-fox",
            "tags":["fox","orange"]
        }"#;
        let parsed = parse_local_definition(manifest).expect("valid local manifest should parse");
        assert_eq!(parsed.slug, "local-fox");
        assert_eq!(parsed.submitted_by, "Nemo");
        assert_eq!(parsed.tags, ["fox", "orange"]);
        assert!(relative_spritesheet_path("../outside.png").is_err());
        assert!(parse_local_definition(
            br#"{"id":"bad","displayName":"Bad","spritesheetPath":"sprite.png","sourceUrl":"http://example.com"}"#,
        )
        .is_err());
    }

    #[test]
    fn reads_a_bounded_nested_zip_package() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be valid")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("codex-pet-import-{stamp}.zip"));
        let file = File::create(&path).expect("test ZIP should be created");
        let mut archive = ZipWriter::new(file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        archive
            .start_file("local-fox/pet.json", options)
            .expect("manifest entry should start");
        archive
            .write_all(
                br#"{"id":"local-fox","displayName":"Local Fox","description":"Test","spriteVersionNumber":2,"spritesheetPath":"spritesheet.png"}"#,
            )
            .expect("manifest should write");
        archive
            .start_file("local-fox/spritesheet.png", options)
            .expect("spritesheet entry should start");
        archive
            .write_all(&valid_v2_png())
            .expect("spritesheet should write");
        archive.finish().expect("test ZIP should finish");

        let package = local_package_from_zip(&path).expect("valid ZIP package should load");
        assert_eq!(package.slug, "local-fox");
        assert_eq!(package.sprite_version_number, 2);
        assert_eq!(package.spritesheet_extension, "png");
        fs::remove_file(path).expect("test ZIP should be removed");
    }

    #[test]
    fn exports_a_validated_workshop_package() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be valid")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("codex-pet-workshop-{stamp}.zip"));
        let package = LocalPackage {
            slug: "local-fox".into(),
            display_name: "Local Fox".into(),
            description: "Workshop export".into(),
            kind: "character".into(),
            submitted_by: "Community".into(),
            license: "CC BY 4.0".into(),
            source_url: "https://example.com/local-fox".into(),
            package_version: "1.0.0".into(),
            tags: vec!["fox".into()],
            sprite_version_number: 2,
            spritesheet_extension: "png",
            spritesheet: valid_v2_png(),
        };
        let result = export_workshop_package(&package, &path).expect("workshop ZIP should export");
        assert_eq!(result.slug, "local-fox");
        assert!(result.bytes > 0);
        let imported = local_package_from_zip(&path).expect("exported ZIP should re-import");
        assert_eq!(imported.display_name, "Local Fox");
        assert_eq!(imported.sprite_version_number, 2);
        fs::remove_file(path).expect("exported ZIP should be removed");
    }

    #[test]
    fn keeps_a_broken_managed_pet_visible_for_repair() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be valid")
            .as_nanos();
        let directory = std::env::temp_dir()
            .join(format!("codex-managed-pet-{stamp}"))
            .join("broken-fox");
        fs::create_dir_all(&directory).expect("test pet directory should be created");
        let metadata = CompanionPackageMetadata {
            schema_version: 1,
            origin: "petdex".into(),
            display_name: "Broken Fox".into(),
            sprite_version_number: 2,
            spritesheet_name: "spritesheet.webp".into(),
            source_path: String::new(),
            source_url: "https://petdex.dev/pets/broken-fox".into(),
            source_spritesheet_url: "https://assets.petdex.dev/broken-fox.webp".into(),
            submitted_by: "Nemo".into(),
            kind: "animal".into(),
            license: String::new(),
            package_version: String::new(),
            tags: Vec::new(),
            spritesheet_sha256: String::new(),
            installed_at: 0,
        };
        fs::write(
            directory.join(COMPANION_METADATA_FILE),
            serde_json::to_vec(&metadata).expect("metadata should serialize"),
        )
        .expect("metadata should write");
        let pet = invalid_managed_pet(&directory).expect("managed pet should stay visible");
        assert_eq!(pet.slug, "broken-fox");
        assert!(!pet.healthy);
        assert!(pet.repairable);
        fs::remove_dir_all(directory.parent().expect("directory should have a parent"))
            .expect("test pet directory should be removed");
    }

    #[test]
    #[ignore = "requires live access to petdex.dev"]
    fn validates_a_live_petdex_manifest_and_package() {
        let manifest = fetch_remote_manifest().expect("live Petdex manifest should load");
        assert!(manifest.pets.len() > 1_000);
        let pet = manifest
            .pets
            .first()
            .expect("manifest should contain a pet");
        let client = http_client().expect("HTTP client should initialize");
        let spritesheet = download_limited(
            &client,
            validate_asset_url(&pet.spritesheet_url).expect("asset URL should be trusted"),
            MAX_SPRITESHEET_BYTES,
            "PETDEX_SPRITESHEET_SIZE",
        )
        .expect("live spritesheet should download");
        validate_spritesheet(&spritesheet, pet.sprite_version_number)
            .expect("live spritesheet should match the declared Petdex version");
        println!(
            "validated {} Petdex entries and package {}",
            manifest.pets.len(),
            pet.slug
        );
    }
}
