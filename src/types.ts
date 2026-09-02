export type Language = "zh-CN" | "en" | "ja";
export type ThemePreference = "system" | "light" | "dark";
export type MetricPreference = "remaining" | "used";

export interface AccountInfo {
  type: string;
  email?: string | null;
  planType?: string | null;
}

export interface RateLimitWindow {
  usedPercent: number;
  windowDurationMins?: number | null;
  resetsAt?: number | null;
}

export interface RateLimitBucket {
  limitId?: string | null;
  limitName?: string | null;
  primary?: RateLimitWindow | null;
  secondary?: RateLimitWindow | null;
  planType?: string | null;
  rateLimitReachedType?: string | null;
}

export interface ResetCreditSummary {
  availableCount: number;
}

export interface RateLimitsResponse {
  rateLimits?: RateLimitBucket | null;
  rateLimitsByLimitId?: Record<string, RateLimitBucket> | null;
  rateLimitResetCredits?: ResetCreditSummary | null;
}

export interface DashboardSnapshot {
  account: AccountInfo | null;
  requiresOpenaiAuth: boolean;
  rateLimits: RateLimitsResponse | null;
  rateLimitsError: string | null;
  fetchedAt: number;
}

export interface LoginStartResult {
  authUrl: string;
  loginId: string;
}

export interface DisplayLimit {
  id: string;
  label: string;
  usedPercent: number;
  remainingPercent: number;
  resetsAt: number | null;
  windowDurationMins: number | null;
  reached: boolean;
}

export interface UserSettings {
  language: Language;
  theme: ThemePreference;
  metric: MetricPreference;
  compact: boolean;
  refreshIntervalMinutes: 0 | 1 | 5 | 15;
  lowUsageAlerts: boolean;
  usageHistoryEnabled: boolean;
  usageHistoryDays: 1 | 7;
  resetNotifications: boolean;
  automaticUpdateChecks: boolean;
  officialDesktopPath: string;
}

export interface AppUpdateInfo {
  currentVersion: string;
  version: string;
  date: string | null;
  body: string;
}

export interface AppUpdateProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

export type AppUpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "installing"
  | "error";

export interface AppUpdateState {
  status: AppUpdateStatus;
  currentVersion: string;
  info: AppUpdateInfo | null;
  progress: AppUpdateProgress | null;
  error: string | null;
  lastCheckedAt: number | null;
}

export interface UsageHistoryPoint {
  sampledAt: number;
  limitId: string;
  windowDurationMins: number | null;
  remainingPercent: number;
  resetsAt: number | null;
}

export interface OfficialPetSyncResult {
  petId: "custom";
  displayName: string;
  method: "windows-ui-automation";
  startedProcess: boolean;
  openedMenu: boolean;
  openedSettings: boolean;
}

export interface PetdexPet {
  slug: string;
  displayName: string;
  kind: string;
  submittedBy: string;
  spritesheetUrl: string;
  spriteVersionNumber: 1 | 2;
  installed: boolean;
  installedOrigin?: PetPackageOrigin | null;
  updateAvailable?: boolean;
}

export type PetPackageOrigin = "petdex" | "local" | "external";

export interface InstalledPet {
  slug: string;
  displayName: string;
  description: string;
  kind: string;
  submittedBy: string;
  license: string;
  sourceUrl: string;
  packageVersion: string;
  tags: string[];
  spritesheetPath: string;
  spriteVersionNumber: 1 | 2;
  origin: PetPackageOrigin;
  repairable: boolean;
  healthy: boolean;
}

export type PetLibraryView = "all" | "installed" | "favorites" | "workshop";

export interface PetLibraryPet {
  slug: string;
  displayName: string;
  description: string;
  kind: string;
  submittedBy: string;
  license: string;
  sourceUrl: string;
  packageVersion: string;
  tags: string[];
  spritesheetUrl: string;
  localSpritesheetPath: string;
  spriteVersionNumber: 1 | 2;
  installed: boolean;
  origin: PetPackageOrigin;
  repairable: boolean;
  healthy: boolean;
  remote: boolean;
  updateAvailable: boolean;
}

export interface PetdexManifestResult {
  generatedAt: string;
  total: number;
  pets: PetdexPet[];
}

export interface PetdexInstallResult {
  slug: string;
  displayName: string;
  directoryPath: string;
  alreadyInstalled: boolean;
  spriteVersionNumber: 1 | 2;
  method: "petdex-community-package";
}

export interface PetdexUninstallResult {
  slug: string;
  removed: boolean;
  directoryPath: string;
}

export interface LocalPetImportResult {
  pet: InstalledPet;
  replaced: boolean;
}

export interface PetWorkshopMetadata {
  displayName: string;
  description: string;
  kind: string;
  submittedBy: string;
  license: string;
  sourceUrl: string;
  packageVersion: string;
  tags: string[];
}

export interface PetWorkshopExportResult {
  slug: string;
  destinationPath: string;
  bytes: number;
}

export interface PetSpriteFrameInspection {
  row: number;
  frame: number;
  visiblePixels: number;
  coveragePercent: number;
  touchesEdge: boolean;
}

export interface PetSpriteInspection {
  spriteVersionNumber: 1 | 2;
  format: "png" | "webp";
  width: number;
  height: number;
  columns: 8;
  rows: number;
  frameWidth: number;
  frameHeight: number;
  emptyFrameCount: number;
  edgeFrameCount: number;
  frames: PetSpriteFrameInspection[];
}

export interface PetCreatorTemplateExportResult {
  spriteVersionNumber: 1 | 2;
  destinationPath: string;
  bytes: number;
}
