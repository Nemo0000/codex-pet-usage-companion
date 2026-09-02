import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  DashboardSnapshot,
  InstalledPet,
  LoginStartResult,
  LocalPetImportResult,
  OfficialPetSyncResult,
  PetCreatorTemplateExportResult,
  PetdexInstallResult,
  PetdexManifestResult,
  PetdexUninstallResult,
  PetSpriteInspection,
  PetWorkshopExportResult,
  PetWorkshopMetadata,
} from "../types";

export function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

export type PortabilityExportKind = "settings-backup" | "diagnostics" | "usage-csv" | "usage-json";

const PORTABILITY_EXPORT_OPTIONS: Record<PortabilityExportKind, { extension: "csv" | "json"; filterName: string }> = {
  "settings-backup": { extension: "json", filterName: "Codex Companion settings backup" },
  diagnostics: { extension: "json", filterName: "Codex Companion diagnostic report" },
  "usage-csv": { extension: "csv", filterName: "Codex Companion usage trend" },
  "usage-json": { extension: "json", filterName: "Codex Companion usage trend" },
};

export async function exportPortabilityText(
  kind: PortabilityExportKind,
  title: string,
  defaultPath: string,
  content: string,
): Promise<boolean> {
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Data export requires the desktop app");
  }
  if (new TextEncoder().encode(content).byteLength > 2 * 1024 * 1024) {
    throw new Error("DATA_EXPORT_TOO_LARGE::The export is larger than the 2 MiB safety limit");
  }
  const option = PORTABILITY_EXPORT_OPTIONS[kind];
  const destinationPath = await save({
    title,
    defaultPath,
    filters: [{ name: option.filterName, extensions: [option.extension] }],
  });
  if (!destinationPath) return false;
  await invoke("write_portability_export", { destinationPath, content, kind });
  return true;
}

export async function chooseSettingsBackup(title: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Settings restore requires the desktop app");
  }
  const sourcePath = await open({
    title,
    directory: false,
    multiple: false,
    filters: [{ name: "Codex Companion settings backup", extensions: ["json"] }],
  });
  if (!sourcePath || Array.isArray(sourcePath)) return null;
  return invoke<string>("read_portability_import", { sourcePath });
}

const mockSnapshot: DashboardSnapshot = {
  account: {
    type: "chatgpt",
    email: "demo.user@example.com",
    planType: "pro",
  },
  requiresOpenaiAuth: true,
  rateLimits: {
    rateLimits: {
      limitId: "codex",
      primary: {
        usedPercent: 32,
        windowDurationMins: 300,
        resetsAt: Math.floor(Date.now() / 1_000) + 7_800,
      },
      secondary: {
        usedPercent: 18,
        windowDurationMins: 10_080,
        resetsAt: Math.floor(Date.now() / 1_000) + 410_000,
      },
      planType: "pro",
    },
    rateLimitResetCredits: {
      availableCount: 2,
    },
  },
  rateLimitsError: null,
  fetchedAt: Date.now(),
};

export async function fetchDashboard(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) {
    if (import.meta.env.DEV) return { ...mockSnapshot, fetchedAt: Date.now() };
    throw new Error("RUNTIME_UNAVAILABLE::Desktop runtime is unavailable");
  }
  return invoke<DashboardSnapshot>("dashboard_snapshot");
}

export async function beginChatGptLogin(): Promise<LoginStartResult> {
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Login requires the desktop app");
  }
  const result = await invoke<LoginStartResult>("start_chatgpt_login");
  await openUrl(result.authUrl);
  return result;
}

export async function syncOfficialCustomPet(displayName: string, executablePath = ""): Promise<OfficialPetSyncResult> {
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Official custom pet sync requires the Windows desktop app");
  }
  return invoke<OfficialPetSyncResult>("sync_official_custom_pet", {
    displayName,
    executablePath: executablePath.trim() || null,
  });
}

const mockPetdexManifest: PetdexManifestResult = {
  generatedAt: new Date().toISOString(),
  total: 3,
  pets: [
    {
      slug: "boba",
      displayName: "Boba",
      kind: "character",
      submittedBy: "Petdex",
      spritesheetUrl: "",
      spriteVersionNumber: 2,
      installed: false,
    },
    {
      slug: "pixel-cat",
      displayName: "Pixel Cat",
      kind: "animal",
      submittedBy: "Petdex",
      spritesheetUrl: "",
      spriteVersionNumber: 1,
      installed: true,
    },
    {
      slug: "tiny-orbit",
      displayName: "Tiny Orbit",
      kind: "mascot",
      submittedBy: "Petdex",
      spritesheetUrl: "",
      spriteVersionNumber: 2,
      installed: false,
    },
  ],
};

export async function fetchPetdexManifest(force = false): Promise<PetdexManifestResult> {
  if (!isTauriRuntime()) {
    if (import.meta.env.DEV) return mockPetdexManifest;
    throw new Error("RUNTIME_UNAVAILABLE::Petdex browsing requires the desktop app");
  }
  return invoke<PetdexManifestResult>("fetch_petdex_manifest", { force });
}

export async function installPetdexPet(slug: string): Promise<PetdexInstallResult> {
  if (!isTauriRuntime()) {
    if (import.meta.env.DEV) {
      const pet = mockPetdexManifest.pets.find((candidate) => candidate.slug === slug);
      if (!pet) throw new Error("PETDEX_NOT_FOUND::The selected pet is unavailable");
      return {
        slug: pet.slug,
        displayName: pet.displayName,
        directoryPath: `.codex/pets/${pet.slug}`,
        alreadyInstalled: pet.installed,
        spriteVersionNumber: pet.spriteVersionNumber,
        method: "petdex-community-package",
      };
    }
    throw new Error("RUNTIME_UNAVAILABLE::Petdex installation requires the desktop app");
  }
  return invoke<PetdexInstallResult>("install_petdex_pet", { slug });
}

export async function uninstallPetdexPet(slug: string): Promise<PetdexUninstallResult> {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(slug)) {
    throw new Error("PETDEX_NOT_FOUND::The selected pet ID is invalid");
  }
  if (!isTauriRuntime()) {
    if (import.meta.env.DEV) {
      return { slug, removed: true, directoryPath: `.codex/pets/${slug}` };
    }
    throw new Error("RUNTIME_UNAVAILABLE::Petdex management requires the desktop app");
  }
  return invoke<PetdexUninstallResult>("uninstall_petdex_pet", { slug });
}

export async function listInstalledPets(): Promise<InstalledPet[]> {
  if (!isTauriRuntime()) {
    if (import.meta.env.DEV) return [];
    throw new Error("RUNTIME_UNAVAILABLE::Local pet management requires the desktop app");
  }
  return invoke<InstalledPet[]>("list_installed_pets");
}

export async function chooseAndImportLocalPet(
  kind: "zip" | "folder",
  title: string,
): Promise<LocalPetImportResult | null> {
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Local pet import requires the desktop app");
  }
  const sourcePath = await open(
    kind === "folder"
      ? {
          title,
          directory: true,
          multiple: false,
        }
      : {
          title,
          directory: false,
          multiple: false,
          filters: [{ name: "Codex pet package", extensions: ["zip"] }],
        },
  );
  if (!sourcePath || Array.isArray(sourcePath)) return null;
  return invoke<LocalPetImportResult>("import_local_pet_package", { sourcePath });
}

export async function updateInstalledPetMetadata(
  slug: string,
  metadata: PetWorkshopMetadata,
): Promise<InstalledPet> {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(slug)) {
    throw new Error("PETDEX_NOT_FOUND::The selected pet ID is invalid");
  }
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Pet workshop requires the desktop app");
  }
  return invoke<InstalledPet>("update_installed_pet_metadata", { slug, metadata });
}

export async function exportPetPackage(
  slug: string,
  metadata: PetWorkshopMetadata,
  title: string,
): Promise<PetWorkshopExportResult | null> {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(slug)) {
    throw new Error("PETDEX_NOT_FOUND::The selected pet ID is invalid");
  }
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Pet export requires the desktop app");
  }
  const safeName = metadata.displayName.trim().replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || slug;
  const destinationPath = await save({
    title,
    defaultPath: `${safeName}.zip`,
    filters: [{ name: "Codex pet package", extensions: ["zip"] }],
  });
  if (!destinationPath) return null;
  return invoke<PetWorkshopExportResult>("export_pet_package", {
    slug,
    metadata,
    destinationPath,
  });
}

export async function inspectPetSpritesheet(slug: string): Promise<PetSpriteInspection> {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(slug)) {
    throw new Error("PETDEX_NOT_FOUND::The selected pet ID is invalid");
  }
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Sprite inspection requires the desktop app");
  }
  return invoke<PetSpriteInspection>("inspect_pet_spritesheet", { slug });
}

export async function exportPetCreatorTemplate(
  spriteVersionNumber: 1 | 2,
  title: string,
): Promise<PetCreatorTemplateExportResult | null> {
  if (spriteVersionNumber !== 1 && spriteVersionNumber !== 2) {
    throw new Error("PET_TEMPLATE_VERSION::Only Codex pet template v1 or v2 is supported");
  }
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Template export requires the desktop app");
  }
  const destinationPath = await save({
    title,
    defaultPath: `codex-pet-v${spriteVersionNumber}-template.zip`,
    filters: [{ name: "Codex pet creator template", extensions: ["zip"] }],
  });
  if (!destinationPath) return null;
  return invoke<PetCreatorTemplateExportResult>("export_pet_creator_template", {
    spriteVersionNumber,
    destinationPath,
  });
}

export async function repairInstalledPet(slug: string): Promise<InstalledPet> {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(slug)) {
    throw new Error("PETDEX_NOT_FOUND::The selected pet ID is invalid");
  }
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Pet repair requires the desktop app");
  }
  return invoke<InstalledPet>("repair_installed_pet", { slug });
}

export function installedPetPreviewUrl(pet: Pick<InstalledPet, "spritesheetPath">): string {
  return isTauriRuntime() ? convertFileSrc(pet.spritesheetPath) : "";
}

export async function openPetSourceUrl(url: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("PET_SOURCE_URL::The pet source URL is invalid");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("PET_SOURCE_URL::Only HTTPS pet source links can be opened");
  }
  if (isTauriRuntime()) {
    await openUrl(parsed.toString());
    return;
  }
  window.open(parsed.toString(), "_blank", "noopener,noreferrer");
}

export async function openPetdexPetPage(slug: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(slug)) {
    throw new Error("PETDEX_NOT_FOUND::The selected pet ID is invalid");
  }
  const url = `https://petdex.dev/pets/${encodeURIComponent(slug)}`;
  if (isTauriRuntime()) {
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function waitForChatGptLogin(loginId: string): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) {
    throw new Error("RUNTIME_UNAVAILABLE::Login requires the desktop app");
  }
  return invoke<DashboardSnapshot>("wait_for_chatgpt_login", { loginId });
}

export async function restartAppServer(): Promise<DashboardSnapshot> {
  if (!isTauriRuntime()) return mockSnapshot;
  return invoke<DashboardSnapshot>("restart_app_server");
}

export function parseBackendError(error: unknown): { code: string; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const separator = raw.indexOf("::");
  if (separator === -1) return { code: "UNKNOWN", message: raw };
  return { code: raw.slice(0, separator), message: raw.slice(separator + 2) };
}
