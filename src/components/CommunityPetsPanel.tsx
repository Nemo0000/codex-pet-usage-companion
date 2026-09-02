import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FolderOpen,
  Heart,
  Hammer,
  Info,
  LoaderCircle,
  PackageCheck,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  WifiOff,
  Wrench,
  X,
} from "lucide-react";
import { translate, type TranslationKey } from "../i18n";
import {
  filterPetLibrary,
  getPetdexKinds,
  mergePetLibrary,
  pagePetdexPets,
  readFavoritePetSlugs,
} from "../lib/petdex";
import {
  chooseAndImportLocalPet,
  fetchPetdexManifest,
  installPetdexPet,
  installedPetPreviewUrl,
  listInstalledPets,
  openPetSourceUrl,
  parseBackendError,
  repairInstalledPet,
  syncOfficialCustomPet,
  uninstallPetdexPet,
} from "../lib/platform";
import type {
  InstalledPet,
  Language,
  PetLibraryPet,
  PetLibraryView,
  PetdexManifestResult,
} from "../types";
import { PetWorkshop } from "./PetWorkshop";

type ActionMode = "install" | "install-and-use" | "uninstall" | "repair" | "use" | "import";
type NoticeTone = "success" | "warning" | "error";

interface GalleryNotice {
  tone: NoticeTone;
  text: string;
}

const FAVORITES_KEY = "codex-usage-companion.pet-favorites.v1";
const CONTRIBUTING_URL = "https://github.com/Nemo0000/codex-pet-usage-companion/blob/main/CONTRIBUTING.md";

function PetSpritePreview({ pet, large = false }: { pet: PetLibraryPet; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const rows = pet.spriteVersionNumber === 2 ? 11 : 9;
  const style = { "--petdex-rows": String(rows) } as CSSProperties;
  const fallback = pet.displayName.trim().slice(0, 1).toLocaleUpperCase() || "P";
  const source = pet.spritesheetUrl
    || (pet.localSpritesheetPath
      ? installedPetPreviewUrl({ spritesheetPath: pet.localSpritesheetPath })
      : "");

  return (
    <span
      className={`petdex-sprite${large ? " petdex-sprite--large" : ""}`}
      role="img"
      aria-label={pet.displayName}
      style={style}
    >
      {!failed && source ? (
        <img
          src={source}
          alt=""
          loading="lazy"
          decoding="async"
          draggable="false"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="petdex-sprite__fallback" aria-hidden="true">{fallback}</span>
      )}
    </span>
  );
}

function syncErrorMessage(language: Language, code: string): string {
  const key: TranslationKey =
    code === "CHATGPT_NOT_RUNNING"
      ? "officialPetSyncChatGPTNotRunning"
      : code === "CHATGPT_NOT_INSTALLED"
        ? "officialPetSyncChatGPTNotInstalled"
        : code === "CHATGPT_LAUNCH_FAILED"
          ? "officialPetSyncLaunchFailed"
          : code === "SETTINGS_NAVIGATION_FAILED"
            ? "officialPetSyncSettingsNavigationFailed"
            : code === "PETS_SETTINGS_NOT_OPEN"
              ? "officialPetSyncSettingsClosed"
              : code === "CUSTOM_PET_NOT_FOUND"
                ? "officialCustomPetNotFound"
                : code === "PETS_REFRESH_FAILED"
                  ? "officialCustomPetRefreshFailed"
                  : code === "SELECT_BUTTON_NOT_FOUND"
                    || code === "SELECT_INVOKE_FAILED"
                    || code === "SELECTION_NOT_CONFIRMED"
                    ? "officialPetSyncSelectUnavailable"
                    : code === "UNSUPPORTED_PLATFORM"
                      ? "officialPetSyncUnsupported"
                      : "officialPetSyncError";
  return translate(language, key);
}

function packageErrorMessage(language: Language, code: string): string {
  if (code === "PET_REPAIR_SOURCE_MISSING") return translate(language, "petRepairSourceMissing");
  if (code === "PET_REPAIR_UNAVAILABLE") return translate(language, "petRepairUnavailable");
  if (code === "PETDEX_NETWORK" || code === "PETDEX_RESPONSE") {
    return translate(language, "petdexNetworkError");
  }
  if (code === "PET_INSTALL_CONFLICT") return translate(language, "petdexConflictError");
  if (code.startsWith("PET_IMPORT_")) return translate(language, "petImportError");
  if (code.startsWith("PETDEX_")) return translate(language, "petdexPackageError");
  return translate(language, "petdexInstallError");
}

function originLabel(language: Language, pet: PetLibraryPet): string {
  return translate(
    language,
    pet.origin === "local"
      ? "petOriginLocal"
      : pet.origin === "external"
        ? "petOriginExternal"
        : "petOriginPetdex",
  );
}

function replaceInstalledPet(current: InstalledPet[], next: InstalledPet): InstalledPet[] {
  return [...current.filter((pet) => pet.slug !== next.slug), next]
    .sort((left, right) => left.displayName.localeCompare(right.displayName));
}

function PetDetailsDialog({
  language,
  pet,
  favorite,
  onToggleFavorite,
  onOpenSource,
  onClose,
}: {
  language: Language;
  pet: PetLibraryPet;
  favorite: boolean;
  onToggleFavorite: () => void;
  onOpenSource: () => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const metadata = [
    [translate(language, "petCreator"), pet.submittedBy || translate(language, "petNotDeclared")],
    [translate(language, "petLicense"), pet.license || translate(language, "petNotDeclared")],
    [translate(language, "petVersion"), pet.packageVersion || `Sprite v${pet.spriteVersionNumber}`],
    [translate(language, "petCategory"), pet.kind || translate(language, "petNotDeclared")],
  ];

  return createPortal(
    <div className="pet-detail-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="pet-detail" role="dialog" aria-modal="true" aria-labelledby="pet-detail-title">
        <header className="pet-detail__header">
          <span>{translate(language, "petDetails")}</span>
          <button
            ref={closeRef}
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label={translate(language, "petCloseDetails")}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>
        <div className="pet-detail__hero">
          <PetSpritePreview pet={pet} large />
          <div>
            <span className="pet-detail__origin">{originLabel(language, pet)}</span>
            <h3 id="pet-detail-title">{pet.displayName}</h3>
            <span className="pet-detail__slug">{pet.slug}</span>
          </div>
          <button
            className={`pet-favorite-button${favorite ? " pet-favorite-button--active" : ""}`}
            type="button"
            onClick={onToggleFavorite}
            aria-pressed={favorite}
            aria-label={translate(language, favorite ? "petFavoriteRemove" : "petFavoriteAdd", { name: pet.displayName })}
          >
            <Heart size={16} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        </div>
        <div className="pet-detail__body">
          <div className="pet-detail__description">
            <strong>{translate(language, "petDescription")}</strong>
            <p>{pet.description || translate(language, "petNotDeclared")}</p>
          </div>
          <dl className="pet-detail__metadata">
            {metadata.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {pet.tags.length > 0 && (
            <div className="pet-detail__tags" aria-label={translate(language, "petTags") }>
              {pet.tags.map((tag) => <span key={tag}>{tag}</span>)}
            </div>
          )}
          <button
            className="secondary-button pet-detail__source"
            type="button"
            onClick={onOpenSource}
            disabled={!pet.sourceUrl}
          >
            <ExternalLink size={14} aria-hidden="true" />
            {translate(language, pet.sourceUrl ? "petSourcePage" : "petSourceUnavailable")}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

export function CommunityPetsPanel({
  language,
  officialDesktopPath,
  onWorkshopDirtyChange,
}: {
  language: Language;
  officialDesktopPath: string;
  onWorkshopDirtyChange?: (dirty: boolean) => void;
}) {
  const [manifest, setManifest] = useState<PetdexManifestResult | null>(null);
  const [installedPets, setInstalledPets] = useState<InstalledPet[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [view, setView] = useState<PetLibraryView>("all");
  const [page, setPage] = useState(1);
  const [activeAction, setActiveAction] = useState<{ slug: string; mode: ActionMode } | null>(null);
  const [notice, setNotice] = useState<GalleryNotice | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>(() => {
    try {
      return readFavoritePetSlugs(localStorage.getItem(FAVORITES_KEY));
    } catch {
      return [];
    }
  });
  const deferredQuery = useDeferredValue(query);

  const loadLibrary = useCallback(async (force: boolean) => {
    setLoading(true);
    setFatalError(false);
    setLoadError(null);
    const [remoteResult, localResult] = await Promise.allSettled([
      fetchPetdexManifest(force),
      listInstalledPets(),
    ]);
    if (remoteResult.status === "fulfilled") {
      setManifest(remoteResult.value);
    } else {
      const { code } = parseBackendError(remoteResult.reason);
      setLoadError(translate(
        language,
        code === "PETDEX_NETWORK" || code === "PETDEX_RESPONSE"
          ? "petdexNetworkError"
          : "petdexDataError",
      ));
    }
    if (localResult.status === "fulfilled") setInstalledPets(localResult.value);
    if (remoteResult.status === "rejected" && localResult.status === "rejected") setFatalError(true);
    setLoading(false);
  }, [language]);

  useEffect(() => {
    void loadLibrary(false);
  }, [loadLibrary]);

  const library = useMemo(
    () => mergePetLibrary(manifest?.pets ?? [], installedPets ?? []),
    [installedPets, manifest],
  );
  const favorites = useMemo(() => new Set(favoriteSlugs), [favoriteSlugs]);
  const filteredPets = useMemo(
    () => filterPetLibrary(library, deferredQuery, kind, view, favorites),
    [deferredQuery, favorites, kind, library, view],
  );
  const kinds = useMemo(() => getPetdexKinds(library), [library]);
  const pageData = useMemo(() => pagePetdexPets(filteredPets, page), [filteredPets, page]);
  const selectedPet = useMemo(
    () => library.find((pet) => pet.slug === selectedSlug) ?? null,
    [library, selectedSlug],
  );
  const installedCount = library.filter((pet) => pet.installed).length;
  const busy = activeAction !== null;

  const clearFilters = () => {
    setQuery("");
    setKind("");
    setPage(1);
    setNotice(null);
  };

  const updateInstalled = (pet: InstalledPet) => {
    setInstalledPets((current) => replaceInstalledPet(current ?? [], pet));
    setManifest((current) => current && {
      ...current,
      pets: current.pets.map((candidate) => candidate.slug === pet.slug
        ? { ...candidate, installed: true, installedOrigin: pet.origin, updateAvailable: false }
        : candidate),
    });
  };

  const reloadInstalled = async () => {
    try {
      setInstalledPets(await listInstalledPets());
    } catch {
      // The completed action remains valid even if the follow-up inventory refresh fails.
    }
  };

  const toggleFavorite = (slug: string) => {
    setFavoriteSlugs((current) => {
      const next = current.includes(slug)
        ? current.filter((candidate) => candidate !== slug)
        : [...current, slug];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // Keep favorites available for the current session if storage is unavailable.
      }
      return next;
    });
  };

  const handleImport = async (importKind: "zip" | "folder") => {
    setActiveAction({ slug: `__import-${importKind}`, mode: "import" });
    setNotice(null);
    try {
      const result = await chooseAndImportLocalPet(
        importKind,
        translate(language, importKind === "zip" ? "petImportZip" : "petImportFolder"),
      );
      if (!result) return;
      updateInstalled(result.pet);
      setView("installed");
      setPage(1);
      setNotice({
        tone: "success",
        text: translate(language, result.replaced ? "petImportReplaced" : "petImportSuccess", {
          name: result.pet.displayName,
        }),
      });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: packageErrorMessage(language, code) });
    } finally {
      setActiveAction(null);
    }
  };

  const handleInstall = async (pet: PetLibraryPet, mode: "install" | "install-and-use") => {
    setActiveAction({ slug: pet.slug, mode });
    setNotice(null);
    try {
      const installed = await installPetdexPet(pet.slug);
      setManifest((current) => current && {
        ...current,
        pets: current.pets.map((candidate) => candidate.slug === pet.slug
          ? { ...candidate, installed: true, installedOrigin: "petdex", updateAvailable: false }
          : candidate),
      });
      await reloadInstalled();
      if (mode === "install") {
        setNotice({
          tone: "success",
          text: translate(language, pet.updateAvailable ? "petRepairSuccess" : "petdexInstalledSuccess", {
            name: installed.displayName,
          }),
        });
        return;
      }
      try {
        await syncOfficialCustomPet(installed.displayName, officialDesktopPath);
        setNotice({
          tone: "success",
          text: translate(language, "petdexSelectedSuccess", { name: installed.displayName }),
        });
      } catch (caught) {
        const { code } = parseBackendError(caught);
        setNotice({
          tone: "warning",
          text: translate(language, "petdexPartialSuccess", {
            name: installed.displayName,
            reason: syncErrorMessage(language, code),
          }),
        });
      }
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: packageErrorMessage(language, code) });
    } finally {
      setActiveAction(null);
    }
  };

  const handleUse = async (pet: PetLibraryPet) => {
    setActiveAction({ slug: pet.slug, mode: "use" });
    setNotice(null);
    try {
      await syncOfficialCustomPet(pet.displayName, officialDesktopPath);
      setNotice({ tone: "success", text: translate(language, "petUseSuccess", { name: pet.displayName }) });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "warning", text: syncErrorMessage(language, code) });
    } finally {
      setActiveAction(null);
    }
  };

  const handleRepair = async (pet: PetLibraryPet) => {
    setActiveAction({ slug: pet.slug, mode: "repair" });
    setNotice(null);
    try {
      const repaired = await repairInstalledPet(pet.slug);
      updateInstalled(repaired);
      setNotice({ tone: "success", text: translate(language, "petRepairSuccess", { name: pet.displayName }) });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: packageErrorMessage(language, code) });
    } finally {
      setActiveAction(null);
    }
  };

  const handleUninstall = async (pet: PetLibraryPet) => {
    if (!window.confirm(translate(language, "petdexUninstallConfirm", { name: pet.displayName }))) return;
    setActiveAction({ slug: pet.slug, mode: "uninstall" });
    setNotice(null);
    try {
      await uninstallPetdexPet(pet.slug);
      setInstalledPets((current) => (current ?? []).filter((candidate) => candidate.slug !== pet.slug));
      setManifest((current) => current && {
        ...current,
        pets: current.pets.map((candidate) => candidate.slug === pet.slug
          ? { ...candidate, installed: false, installedOrigin: null, updateAvailable: false }
          : candidate),
      });
      setNotice({
        tone: "success",
        text: translate(language, "petdexUninstalledSuccess", { name: pet.displayName }),
      });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: packageErrorMessage(language, code) });
    } finally {
      setActiveAction(null);
    }
  };

  const handleOpenSource = async (pet: PetLibraryPet) => {
    if (!pet.sourceUrl) return;
    try {
      await openPetSourceUrl(pet.sourceUrl);
    } catch {
      setNotice({ tone: "error", text: translate(language, "petdexSourceError") });
    }
  };

  if (loading && !manifest && installedPets === null) {
    return (
      <section className="petdex-gallery petdex-gallery--loading" aria-live="polite" aria-busy="true">
        <div className="petdex-gallery__intro">
          <span className="petdex-gallery__eyebrow">{translate(language, "petLibraryTitle")}</span>
          <h3>{translate(language, "communityPetsTitle")}</h3>
          <p>{translate(language, "petdexLoadingBody")}</p>
        </div>
        <div className="petdex-skeleton-grid" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => <span className="petdex-skeleton-card" key={index} />)}
        </div>
        <span className="sr-only">{translate(language, "petdexLoading")}</span>
      </section>
    );
  }

  if (view === "workshop") {
    return (
      <PetWorkshop
        language={language}
        pets={installedPets ?? []}
        onBack={() => { setView("installed"); setPage(1); }}
        onPetImported={(pet) => { updateInstalled(pet); setView("workshop"); }}
        onPetUpdated={updateInstalled}
        onDirtyChange={onWorkshopDirtyChange}
      />
    );
  }

  if (fatalError && library.length === 0) {
    return (
      <section className="petdex-gallery petdex-gallery--state" role="alert">
        <WifiOff size={34} aria-hidden="true" />
        <h3>{translate(language, "petdexErrorTitle")}</h3>
        <p>{loadError || translate(language, "petdexDataError")}</p>
        <button className="primary-button" type="button" onClick={() => void loadLibrary(true)}>
          <RefreshCw size={15} aria-hidden="true" />
          {translate(language, "petdexRetry")}
        </button>
      </section>
    );
  }

  const emptyTitle: TranslationKey = view === "installed"
    ? "petEmptyInstalledTitle"
    : view === "favorites"
      ? "petEmptyFavoritesTitle"
      : "petdexEmptyTitle";
  const emptyBody: TranslationKey = view === "installed"
    ? "petEmptyInstalledBody"
    : view === "favorites"
      ? "petEmptyFavoritesBody"
      : "petdexEmptyBody";

  return (
    <section className="petdex-gallery" aria-label={translate(language, "communityPetsTitle") }>
      <div className="petdex-gallery__intro">
        <div>
          <span className="petdex-gallery__eyebrow">{translate(language, "petLibraryTitle")}</span>
          <h3>{translate(language, "communityPetsTitle")}</h3>
          <p>{translate(language, "communityPetsIntro")}</p>
        </div>
        <button className="icon-button petdex-refresh" type="button" onClick={() => void loadLibrary(true)} disabled={loading || busy} aria-label={translate(language, "petdexRefresh") }>
          {loading ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
        </button>
      </div>

      <div className="petdex-gallery__stats">
        <PackageCheck size={14} aria-hidden="true" />
        {translate(language, "petLibraryStats", { total: library.length, installed: installedCount })}
      </div>

      <div className="pet-library-tabs" role="tablist" aria-label={translate(language, "communityPetsTitle") }>
        {(["all", "installed", "favorites", "workshop"] as const).map((option) => (
          <button
            className={view === option ? "pet-library-tab pet-library-tab--active" : "pet-library-tab"}
            type="button"
            role="tab"
            aria-selected={view === option}
            key={option}
            onClick={() => { setView(option); setPage(1); setNotice(null); }}
          >
            {option === "favorites" && <Heart size={12} fill={view === option ? "currentColor" : "none"} aria-hidden="true" />}
            {option === "workshop" && <Hammer size={12} aria-hidden="true" />}
            {translate(language, option === "all" ? "petLibraryAll" : option === "installed" ? "petLibraryInstalled" : option === "favorites" ? "petLibraryFavorites" : "petWorkshopTab")}
            {option === "favorites" && favoriteSlugs.length > 0 && <span>{favoriteSlugs.length}</span>}
          </button>
        ))}
      </div>

      {view === "installed" && (
        <div className="pet-import-card">
          <div>
            <strong>{translate(language, "petImportTitle")}</strong>
            <small>{translate(language, "petImportBody")}</small>
          </div>
          <div className="pet-import-card__actions">
            <button className="secondary-button" type="button" onClick={() => void handleImport("zip")} disabled={busy}>
              {activeAction?.slug === "__import-zip" ? <LoaderCircle className="spin" size={13} aria-hidden="true" /> : <Upload size={13} aria-hidden="true" />}
              {translate(language, activeAction?.slug === "__import-zip" ? "petImporting" : "petImportZip")}
            </button>
            <button className="secondary-button" type="button" onClick={() => void handleImport("folder")} disabled={busy}>
              {activeAction?.slug === "__import-folder" ? <LoaderCircle className="spin" size={13} aria-hidden="true" /> : <FolderOpen size={13} aria-hidden="true" />}
              {translate(language, activeAction?.slug === "__import-folder" ? "petImporting" : "petImportFolder")}
            </button>
          </div>
        </div>
      )}

      <div className="petdex-controls">
        <div className="petdex-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            aria-label={translate(language, "petdexSearchLabel")}
            placeholder={translate(language, "petdexSearchPlaceholder")}
            onChange={(event) => { setQuery(event.target.value); setPage(1); setNotice(null); }}
          />
          {query && (
            <button type="button" onClick={() => { setQuery(""); setPage(1); }} aria-label={translate(language, "petdexClearSearch") }>
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>
        <label className="petdex-kind-filter">
          <span className="sr-only">{translate(language, "petdexKindLabel")}</span>
          <select value={kind} onChange={(event) => { setKind(event.target.value); setPage(1); setNotice(null); }}>
            <option value="">{translate(language, "petdexAllKinds")}</option>
            {kinds.map((option) => <option key={option.value} value={option.value}>{option.value} · {option.count}</option>)}
          </select>
        </label>
      </div>

      {loadError && (
        <div className="petdex-inline-message petdex-inline-message--warning" role="status">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}
      {notice && (
        <div className={`petdex-inline-message petdex-inline-message--${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
          {notice.tone === "success" ? <CheckCircle2 size={15} aria-hidden="true" /> : <AlertTriangle size={15} aria-hidden="true" />}
          <span>{notice.text}</span>
        </div>
      )}

      {pageData.items.length > 0 ? (
        <div className="petdex-card-grid" aria-busy={busy}>
          {pageData.items.map((pet) => {
            const acting = activeAction?.slug === pet.slug;
            const favorite = favorites.has(pet.slug);
            const installOnly = acting && activeAction.mode === "install";
            const installAndUse = acting && activeAction.mode === "install-and-use";
            const using = acting && activeAction.mode === "use";
            const repairing = acting && activeAction.mode === "repair";
            const uninstalling = acting && activeAction.mode === "uninstall";
            return (
              <article className={`petdex-card${pet.installed ? " petdex-card--installed" : ""}`} key={pet.slug}>
                <div className="petdex-card__visual">
                  <button className="petdex-preview-button" type="button" onClick={() => setSelectedSlug(pet.slug)} aria-label={translate(language, "petDetailsLabel", { name: pet.displayName })}>
                    <PetSpritePreview pet={pet} />
                  </button>
                  {pet.installed && <span className="petdex-installed-badge">{translate(language, "petdexInstalled")}</span>}
                </div>
                <div className="petdex-card__copy">
                  <div className="petdex-card__title-row">
                    <h4 title={pet.displayName}>{pet.displayName}</h4>
                    <button
                      className={`pet-favorite-button${favorite ? " pet-favorite-button--active" : ""}`}
                      type="button"
                      onClick={() => toggleFavorite(pet.slug)}
                      aria-pressed={favorite}
                      aria-label={translate(language, favorite ? "petFavoriteRemove" : "petFavoriteAdd", { name: pet.displayName })}
                    >
                      <Heart size={13} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
                    </button>
                  </div>
                  <p>{translate(language, "petdexSubmittedBy", { name: pet.submittedBy || "Petdex" })}</p>
                  <span>v{pet.spriteVersionNumber} · {pet.kind || "pet"}</span>
                  {!pet.healthy
                    ? <em>{translate(language, "petNeedsRepair")}</em>
                    : pet.updateAvailable && <em>{translate(language, "petUpdateAvailable")}</em>}
                </div>
                <div className="petdex-card__actions">
                  <button className="petdex-source-button" type="button" onClick={() => setSelectedSlug(pet.slug)} disabled={busy} aria-label={translate(language, "petDetailsLabel", { name: pet.displayName })} title={translate(language, "petDetails")}>
                    <Info size={14} aria-hidden="true" />
                  </button>
                  {pet.sourceUrl && (
                    <button className="petdex-source-button" type="button" onClick={() => void handleOpenSource(pet)} disabled={busy} aria-label={translate(language, "petdexSourceLabel", { name: pet.displayName })} title={translate(language, "petdexSource")}>
                      <ExternalLink size={14} aria-hidden="true" />
                    </button>
                  )}
                  {!pet.installed ? (
                    <>
                      <button className="secondary-button" type="button" onClick={() => void handleInstall(pet, "install")} disabled={busy}>
                        {installOnly ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
                        {translate(language, installOnly ? "petdexInstalling" : "petdexInstall")}
                      </button>
                      <button className="primary-button" type="button" onClick={() => void handleInstall(pet, "install-and-use")} disabled={busy}>
                        {installAndUse ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
                        {translate(language, installAndUse ? "petdexSelecting" : "petdexInstallUse")}
                      </button>
                    </>
                  ) : (
                    <>
                      {(pet.remote || pet.repairable) && (
                        <button className="secondary-button" type="button" onClick={() => void (pet.remote ? handleInstall(pet, "install") : handleRepair(pet))} disabled={busy}>
                          {installOnly || repairing ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Wrench size={14} aria-hidden="true" />}
                          {translate(language, pet.updateAvailable ? "petUpdate" : repairing || installOnly ? "petRepairing" : "petRepair")}
                        </button>
                      )}
                      {pet.healthy && (
                        <button className="primary-button" type="button" onClick={() => void handleUse(pet)} disabled={busy}>
                          {using ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
                          {translate(language, using ? "petUsing" : "petUse")}
                        </button>
                      )}
                    </>
                  )}
                  {pet.installed && (
                    <button className="petdex-uninstall-button" type="button" onClick={() => void handleUninstall(pet)} disabled={busy}>
                      {uninstalling ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
                      {translate(language, uninstalling ? "petdexUninstalling" : "petdexUninstall")}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="petdex-empty-state">
          {view === "favorites" ? <Heart size={30} aria-hidden="true" /> : <Search size={30} aria-hidden="true" />}
          <h4>{translate(language, emptyTitle)}</h4>
          <p>{translate(language, emptyBody)}</p>
          {(query || kind) && <button className="secondary-button" type="button" onClick={clearFilters}>{translate(language, "petdexClearFilters")}</button>}
        </div>
      )}

      {pageData.items.length > 0 && pageData.pageCount > 1 && (
        <nav className="petdex-pagination" aria-label={translate(language, "petdexPagination") }>
          <button className="icon-button" type="button" onClick={() => setPage(pageData.page - 1)} disabled={pageData.page <= 1 || busy} aria-label={translate(language, "petdexPrevious")}><ChevronLeft size={16} aria-hidden="true" /></button>
          <span>{translate(language, "petdexPage", { page: pageData.page, count: pageData.pageCount })}</span>
          <button className="icon-button" type="button" onClick={() => setPage(pageData.page + 1)} disabled={pageData.page >= pageData.pageCount || busy} aria-label={translate(language, "petdexNext")}><ChevronRight size={16} aria-hidden="true" /></button>
        </nav>
      )}

      <div className="petdex-community-footer">
        <p>{translate(language, "petdexLicenseNote")}</p>
        <button type="button" onClick={() => void openPetSourceUrl(CONTRIBUTING_URL)}>
          <ExternalLink size={12} aria-hidden="true" />
          {translate(language, "petContribution")}
        </button>
      </div>

      {selectedPet && (
        <PetDetailsDialog
          language={language}
          pet={selectedPet}
          favorite={favorites.has(selectedPet.slug)}
          onToggleFavorite={() => toggleFavorite(selectedPet.slug)}
          onOpenSource={() => void handleOpenSource(selectedPet)}
          onClose={() => setSelectedSlug(null)}
        />
      )}
    </section>
  );
}
