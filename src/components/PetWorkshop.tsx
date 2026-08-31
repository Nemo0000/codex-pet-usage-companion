import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FolderOpen,
  Hammer,
  LoaderCircle,
  PackagePlus,
  Pause,
  Play,
  RefreshCw,
  Save,
  ScanSearch,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { translate } from "../i18n";
import {
  chooseAndImportLocalPet,
  exportPetCreatorTemplate,
  exportPetPackage,
  inspectPetSpritesheet,
  installedPetPreviewUrl,
  parseBackendError,
  updateInstalledPetMetadata,
} from "../lib/platform";
import {
  nextPetSpriteFrame,
  petSpriteRows,
  petWorkshopMetadataEqual,
  validatePetWorkshopDraft,
} from "../lib/pet-workshop";
import type { InstalledPet, Language, PetSpriteInspection, PetWorkshopMetadata } from "../types";

interface PetWorkshopProps {
  language: Language;
  pets: InstalledPet[];
  onBack: () => void;
  onPetImported: (pet: InstalledPet) => void;
  onPetUpdated: (pet: InstalledPet) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

type BusyAction = "import" | "save" | "export" | "template" | null;

function draftFromPet(pet: InstalledPet): PetWorkshopMetadata {
  return {
    displayName: pet.displayName,
    description: pet.description,
    kind: pet.kind,
    submittedBy: pet.submittedBy,
    license: pet.license,
    sourceUrl: pet.sourceUrl,
    packageVersion: pet.packageVersion,
    tags: [...pet.tags],
  };
}

function parseTags(raw: string): string[] {
  return [...new Set(raw.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 64);
}

function WorkshopPreview({
  language,
  pet,
  inspection,
  inspectionLoading,
  inspectionError,
  onRetry,
}: {
  language: Language;
  pet: InstalledPet;
  inspection: PetSpriteInspection | null;
  inspectionLoading: boolean;
  inspectionError: boolean;
  onRetry: () => void;
}) {
  const rows = inspection?.rows ?? petSpriteRows(pet.spriteVersionNumber);
  const source = pet.spritesheetPath ? installedPetPreviewUrl({ spritesheetPath: pet.spritesheetPath }) : "";
  const [row, setRow] = useState(0);
  const [frame, setFrame] = useState(0);
  const [speed, setSpeed] = useState(240);
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  const [playing, setPlaying] = useState(() => !reducedMotion);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!media) return;
    const handleChange = () => {
      setReducedMotion(media.matches);
      if (media.matches) setPlaying(false);
    };
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    setRow(0);
    setFrame(0);
    setPlaying(!reducedMotion);
  }, [pet.slug, reducedMotion]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setFrame((current) => nextPetSpriteFrame(current)), speed);
    return () => window.clearInterval(timer);
  }, [playing, speed]);

  const selectedFrame = inspection?.frames.find((candidate) => candidate.row === row && candidate.frame === frame) ?? null;
  const rowFrames = inspection?.frames.filter((candidate) => candidate.row === row) ?? [];
  const frameTone = !selectedFrame
    ? "unknown"
    : selectedFrame.visiblePixels === 0
      ? "empty"
      : selectedFrame.touchesEdge
        ? "warning"
        : "ready";
  const previewStyle = {
    "--petdex-rows": String(rows),
    "--petdex-frame-offset": `${frame * -12.5}%`,
    "--petdex-row-offset": `${row * (-100 / rows)}%`,
  } as CSSProperties;

  return (
    <div className="pet-workshop__preview-card">
      <div className="pet-workshop__preview-heading">
        <span><ScanSearch size={13} aria-hidden="true" />{translate(language, "petWorkshopPreview")}</span>
        <em>v{pet.spriteVersionNumber}</em>
      </div>
      <div className="pet-workshop__preview-stage" style={previewStyle}>
        {source
          ? <img src={source} alt={translate(language, "petWorkshopPreviewAlt", { name: pet.displayName, row: row + 1, frame: frame + 1 })} draggable="false" />
          : <span aria-hidden="true">{pet.displayName.slice(0, 1).toUpperCase()}</span>}
      </div>

      <div className="pet-workshop__animation-controls">
        <label>
          <span>{translate(language, "petWorkshopAnimationRow")}</span>
          <select value={row} onChange={(event) => { setRow(Number(event.target.value)); setFrame(0); }}>
            {Array.from({ length: rows }, (_, index) => (
              <option value={index} key={index}>{translate(language, "petWorkshopAnimationRowOption", { row: index + 1, rows })}</option>
            ))}
          </select>
        </label>
        <div className="pet-workshop__playback">
          <button type="button" onClick={() => setFrame((current) => current === 0 ? 7 : current - 1)} aria-label={translate(language, "petWorkshopPreviousFrame")}>
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button className="pet-workshop__play-toggle" type="button" onClick={() => setPlaying((current) => !current)} aria-pressed={playing} aria-label={translate(language, playing ? "petWorkshopPause" : "petWorkshopPlay")}>
            {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => setFrame((current) => nextPetSpriteFrame(current))} aria-label={translate(language, "petWorkshopNextFrame")}>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
          <label className="pet-workshop__speed">
            <span className="sr-only">{translate(language, "petWorkshopPlaybackSpeed")}</span>
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              <option value="420">0.5×</option>
              <option value="240">1×</option>
              <option value="130">2×</option>
            </select>
          </label>
        </div>
      </div>

      <div className="pet-workshop__frame-strip" role="group" aria-label={translate(language, "petWorkshopFramePicker")}>
        {Array.from({ length: 8 }, (_, index) => {
          const result = rowFrames.find((candidate) => candidate.frame === index);
          const tone = !result ? "unknown" : result.visiblePixels === 0 ? "empty" : result.touchesEdge ? "warning" : "ready";
          return (
            <button
              className={`pet-workshop__frame-dot pet-workshop__frame-dot--${tone}${frame === index ? " pet-workshop__frame-dot--active" : ""}`}
              type="button"
              onClick={() => { setFrame(index); setPlaying(false); }}
              aria-pressed={frame === index}
              aria-label={translate(language, "petWorkshopFrameOption", { frame: index + 1 })}
              key={index}
            >{index + 1}</button>
          );
        })}
      </div>

      <div className={`pet-workshop__frame-status pet-workshop__frame-status--${frameTone}`} aria-live="polite">
        <span>{translate(language, "petWorkshopFramePosition", { row: row + 1, frame: frame + 1 })}</span>
        {selectedFrame && (
          <strong>{translate(language, selectedFrame.visiblePixels === 0
            ? "petWorkshopFrameEmpty"
            : selectedFrame.touchesEdge
              ? "petWorkshopFrameEdge"
              : "petWorkshopFrameReady", { percent: selectedFrame.coveragePercent })}</strong>
        )}
      </div>

      <section className="pet-workshop__qa" aria-labelledby="pet-workshop-qa-title">
        <div className="pet-workshop__qa-heading">
          <span id="pet-workshop-qa-title">{translate(language, "petWorkshopQaTitle")}</span>
          {inspection && !inspectionLoading && <CheckCircle2 size={13} aria-hidden="true" />}
        </div>
        {inspectionLoading ? (
          <p aria-live="polite"><LoaderCircle className="spin" size={13} aria-hidden="true" />{translate(language, "petWorkshopQaLoading")}</p>
        ) : inspectionError ? (
          <div className="pet-workshop__qa-error" role="alert">
            <span>{translate(language, "petWorkshopQaError")}</span>
            <button type="button" onClick={onRetry}><RefreshCw size={12} aria-hidden="true" />{translate(language, "petWorkshopQaRetry")}</button>
          </div>
        ) : inspection ? (
          <div className="pet-workshop__qa-results">
            <strong>{translate(language, "petWorkshopQaPassed")}</strong>
            <small>{translate(language, "petWorkshopQaSummary", {
              format: inspection.format.toUpperCase(),
              width: inspection.width,
              height: inspection.height,
              columns: inspection.columns,
              rows: inspection.rows,
            })}</small>
            {inspection.emptyFrameCount === 0 && inspection.edgeFrameCount === 0 ? (
              <span className="pet-workshop__qa-clean"><ShieldCheck size={12} aria-hidden="true" />{translate(language, "petWorkshopQaClean")}</span>
            ) : (
              <ul>
                {inspection.emptyFrameCount > 0 && <li>{translate(language, "petWorkshopQaEmptyWarning", { count: inspection.emptyFrameCount })}</li>}
                {inspection.edgeFrameCount > 0 && <li>{translate(language, "petWorkshopQaEdgeWarning", { count: inspection.edgeFrameCount })}</li>}
              </ul>
            )}
          </div>
        ) : null}
      </section>
      <small>{translate(language, "petWorkshopSpriteGrid", { version: pet.spriteVersionNumber, rows })}</small>
    </div>
  );
}

function CreatorTemplateCard({
  language,
  version,
  busy,
  onVersionChange,
  onExport,
}: {
  language: Language;
  version: 1 | 2;
  busy: boolean;
  onVersionChange: (version: 1 | 2) => void;
  onExport: () => void;
}) {
  const rows = petSpriteRows(version);
  return (
    <section className="pet-workshop__template-card" aria-labelledby="pet-workshop-template-title">
      <div className="pet-workshop__template-heading">
        <PackagePlus size={15} aria-hidden="true" />
        <div>
          <strong id="pet-workshop-template-title">{translate(language, "petWorkshopTemplateTitle")}</strong>
          <small>{translate(language, "petWorkshopTemplateBody")}</small>
        </div>
      </div>
      <div className="pet-workshop__template-controls">
        <label>
          <span>{translate(language, "petWorkshopTemplateVersion")}</span>
          <select value={version} onChange={(event) => onVersionChange(Number(event.target.value) as 1 | 2)} disabled={busy}>
            <option value="1">v1 · 8×9</option>
            <option value="2">v2 · 8×11</option>
          </select>
        </label>
        <button className="secondary-button" type="button" onClick={onExport} disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={13} aria-hidden="true" /> : <Download size={13} aria-hidden="true" />}
          {translate(language, busy ? "petWorkshopTemplateExporting" : "petWorkshopTemplateExport")}
        </button>
      </div>
      <small className="pet-workshop__template-spec">1536×{rows * 208} · 192×208 / {translate(language, "petWorkshopFrame")}</small>
    </section>
  );
}

export function PetWorkshop({ language, pets, onBack, onPetImported, onPetUpdated, onDirtyChange }: PetWorkshopProps) {
  const healthyPets = useMemo(() => pets.filter((pet) => pet.healthy), [pets]);
  const [selectedSlug, setSelectedSlug] = useState<string>(healthyPets[0]?.slug ?? "");
  const selectedPet = pets.find((pet) => pet.slug === selectedSlug) ?? null;
  const [draft, setDraft] = useState<PetWorkshopMetadata>(() => selectedPet ? draftFromPet(selectedPet) : {
    displayName: "",
    description: "",
    kind: "",
    submittedBy: "",
    license: "",
    sourceUrl: "",
    packageVersion: "",
    tags: [],
  });
  const [busy, setBusy] = useState<BusyAction>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);
  const [validated, setValidated] = useState(false);
  const [templateVersion, setTemplateVersion] = useState<1 | 2>(2);
  const [inspection, setInspection] = useState<PetSpriteInspection | null>(null);
  const [inspectionLoading, setInspectionLoading] = useState(false);
  const [inspectionError, setInspectionError] = useState(false);
  const inspectionRequestRef = useRef(0);
  const isDirty = Boolean(selectedPet && !petWorkshopMetadataEqual(draft, draftFromPet(selectedPet)));

  useEffect(() => {
    if (!selectedPet) {
      if (healthyPets[0]) setSelectedSlug(healthyPets[0].slug);
      return;
    }
    setDraft(draftFromPet(selectedPet));
    setValidated(false);
    setNotice(null);
  }, [selectedSlug]);

  useEffect(() => {
    if (selectedSlug && pets.some((pet) => pet.slug === selectedSlug)) return;
    if (healthyPets[0]) setSelectedSlug(healthyPets[0].slug);
    else setSelectedSlug("");
  }, [healthyPets, pets, selectedSlug]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => () => { inspectionRequestRef.current += 1; }, []);

  const loadInspection = useCallback(async () => {
    const requestId = ++inspectionRequestRef.current;
    if (!selectedPet) {
      setInspection(null);
      setInspectionError(false);
      return;
    }
    setInspectionLoading(true);
    setInspectionError(false);
    try {
      const result = await inspectPetSpritesheet(selectedPet.slug);
      if (inspectionRequestRef.current === requestId) setInspection(result);
    } catch {
      if (inspectionRequestRef.current === requestId) {
        setInspection(null);
        setInspectionError(true);
      }
    } finally {
      if (inspectionRequestRef.current === requestId) setInspectionLoading(false);
    }
  }, [selectedPet?.slug]);

  useEffect(() => {
    void loadInspection();
  }, [loadInspection]);

  const validation = useMemo(() => {
    const result = validatePetWorkshopDraft(draft);
    const errors = result.errors.map((code) => {
      if (code === "invalid-source") return translate(language, "petWorkshopInvalidUrl");
      if (code === "too-many-tags") return translate(language, "petWorkshopTooManyTags");
      if (code === "tag-too-long") return translate(language, "petWorkshopTagTooLong");
      if (code === "description-too-long") return translate(language, "petWorkshopDescription") + ": 500";
      return translate(language, "petWorkshopRequired");
    });
    const warnings = result.warnings.map(() => translate(language, "petWorkshopLicenseHint"));
    return { errors, warnings };
  }, [draft, language]);

  const setField = <K extends keyof PetWorkshopMetadata>(key: K, value: PetWorkshopMetadata[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setValidated(false);
    setNotice(null);
  };

  const confirmDiscard = () => !isDirty || window.confirm(translate(language, "petWorkshopDiscardConfirm"));

  const handleSelectedPetChange = (nextSlug: string) => {
    if (nextSlug === selectedSlug || !confirmDiscard()) return;
    setSelectedSlug(nextSlug);
  };

  const handleBack = () => {
    if (confirmDiscard()) onBack();
  };

  const handleImport = async (kind: "zip" | "folder") => {
    if (!confirmDiscard()) return;
    setBusy("import");
    setNotice(null);
    try {
      const result = await chooseAndImportLocalPet(kind, translate(language, kind === "zip" ? "petImportZip" : "petImportFolder"));
      if (!result) return;
      onPetImported(result.pet);
      setSelectedSlug(result.pet.slug);
      setDraft(draftFromPet(result.pet));
      setValidated(false);
      setNotice({ tone: "success", text: translate(language, result.replaced ? "petImportReplaced" : "petImportSuccess", { name: result.pet.displayName }) });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: code.startsWith("PET_IMPORT_") ? translate(language, "petImportError") : translate(language, "petdexInstallError") });
    } finally {
      setBusy(null);
    }
  };

  const handleTemplateExport = async () => {
    setBusy("template");
    setNotice(null);
    try {
      const result = await exportPetCreatorTemplate(templateVersion, translate(language, "petWorkshopTemplateExport"));
      if (result) {
        setNotice({ tone: "success", text: translate(language, "petWorkshopTemplateExported", { version: result.spriteVersionNumber }) });
      }
    } catch {
      setNotice({ tone: "error", text: translate(language, "petWorkshopTemplateError") });
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    if (!selectedPet || validation.errors.length > 0) {
      setValidated(true);
      return;
    }
    setBusy("save");
    setNotice(null);
    try {
      const updated = await updateInstalledPetMetadata(selectedPet.slug, draft);
      onPetUpdated(updated);
      setDraft(draftFromPet(updated));
      setValidated(true);
      setNotice({ tone: "success", text: translate(language, "petWorkshopSaved", { name: updated.displayName }) });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: code.startsWith("PET_IMPORT_") ? translate(language, "petImportError") : translate(language, "petdexInstallError") });
    } finally {
      setBusy(null);
    }
  };

  const handleExport = async () => {
    if (!selectedPet || validation.errors.length > 0) {
      setValidated(true);
      return;
    }
    setBusy("export");
    setNotice(null);
    try {
      const result = await exportPetPackage(selectedPet.slug, draft, translate(language, "petWorkshopExport"));
      if (result) setNotice({ tone: "success", text: translate(language, "petWorkshopExported", { name: draft.displayName.trim() }) });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: code.startsWith("PET_EXPORT_") ? translate(language, "petImportError") : translate(language, "petdexInstallError") });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="pet-workshop" aria-label={translate(language, "petWorkshopTitle")}>
      <header className="pet-workshop__header">
        <div>
          <span className="petdex-gallery__eyebrow"><Hammer size={12} aria-hidden="true" /> {translate(language, "petWorkshopTitle")}</span>
          <h3>{translate(language, "petWorkshopTitle")}</h3>
          <p>{translate(language, "petWorkshopIntro")}</p>
        </div>
        <button className="icon-button" type="button" onClick={handleBack} aria-label={translate(language, "petWorkshopBack")}>
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
      </header>

      {healthyPets.length === 0 ? (
        <div className="pet-workshop__empty">
          <Hammer size={32} aria-hidden="true" />
          <h4>{translate(language, "petWorkshopNoPetsTitle")}</h4>
          <p>{translate(language, "petWorkshopNoPetsBody")}</p>
          <div className="pet-import-card__actions">
            <button className="secondary-button" type="button" onClick={() => void handleImport("zip")} disabled={busy !== null}>
              {busy === "import" ? <LoaderCircle className="spin" size={13} aria-hidden="true" /> : <FileArchive size={13} aria-hidden="true" />}
              {translate(language, "petImportZip")}
            </button>
            <button className="secondary-button" type="button" onClick={() => void handleImport("folder")} disabled={busy !== null}>
              {busy === "import" ? <LoaderCircle className="spin" size={13} aria-hidden="true" /> : <FolderOpen size={13} aria-hidden="true" />}
              {translate(language, "petImportFolder")}
            </button>
          </div>
          <CreatorTemplateCard
            language={language}
            version={templateVersion}
            busy={busy === "template"}
            onVersionChange={setTemplateVersion}
            onExport={() => void handleTemplateExport()}
          />
          {notice && <div className={`petdex-inline-message petdex-inline-message--${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}><TriangleAlert size={14} aria-hidden="true" /><span>{notice.text}</span></div>}
        </div>
      ) : selectedPet ? (
        <div className="pet-workshop__layout">
          <aside className="pet-workshop__aside">
            <label className="pet-workshop__select">
              <span>{translate(language, "petWorkshopSelect")}</span>
              <select value={selectedSlug} onChange={(event) => handleSelectedPetChange(event.target.value)} disabled={busy !== null}>
                {healthyPets.map((pet) => <option value={pet.slug} key={pet.slug}>{pet.displayName}</option>)}
              </select>
            </label>
            <WorkshopPreview
              language={language}
              pet={selectedPet}
              inspection={inspection}
              inspectionLoading={inspectionLoading}
              inspectionError={inspectionError}
              onRetry={() => void loadInspection()}
            />
            <CreatorTemplateCard
              language={language}
              version={templateVersion}
              busy={busy === "template"}
              onVersionChange={setTemplateVersion}
              onExport={() => void handleTemplateExport()}
            />
            <p className="pet-workshop__privacy"><ShieldCheck size={13} aria-hidden="true" /> {translate(language, "petWorkshopPrivacy")}</p>
          </aside>
          <form className="pet-workshop__form" aria-busy={busy === "save" || busy === "export"} onSubmit={(event) => { event.preventDefault(); void handleSave(); }}>
            <div className="pet-workshop__section-heading">
              <div>
                <span>{translate(language, "petWorkshopMetadata")}</span>
                <small>{selectedPet.slug}</small>
              </div>
              {isDirty
                ? <span className="pet-workshop__unsaved"><TriangleAlert size={13} aria-hidden="true" /> {translate(language, "petWorkshopUnsaved")}</span>
                : validated && validation.errors.length === 0 && <span className="pet-workshop__valid"><CheckCircle2 size={13} aria-hidden="true" /> {translate(language, "petWorkshopValidated")}</span>}
            </div>
            <label className="pet-workshop__field">
              <span>{translate(language, "petWorkshopName")}</span>
              <input value={draft.displayName} maxLength={80} aria-invalid={validation.errors.includes("required")} onChange={(event) => setField("displayName", event.target.value)} />
            </label>
            <label className="pet-workshop__field">
              <span>{translate(language, "petWorkshopDescription")}</span>
              <textarea value={draft.description} maxLength={500} rows={3} aria-invalid={validation.errors.includes("description-too-long")} onChange={(event) => setField("description", event.target.value)} />
            </label>
            <div className="pet-workshop__field-grid">
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopCategory")}</span><input value={draft.kind} maxLength={48} onChange={(event) => setField("kind", event.target.value)} /></label>
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopCreator")}</span><input value={draft.submittedBy} maxLength={80} onChange={(event) => setField("submittedBy", event.target.value)} /></label>
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopLicense")}</span><input value={draft.license} maxLength={160} onChange={(event) => setField("license", event.target.value)} /></label>
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopVersion")}</span><input value={draft.packageVersion} maxLength={32} onChange={(event) => setField("packageVersion", event.target.value)} /></label>
            </div>
            <label className="pet-workshop__field"><span>{translate(language, "petWorkshopSource")}</span><input value={draft.sourceUrl} inputMode="url" placeholder="https://" aria-invalid={validation.errors.includes("invalid-source")} onChange={(event) => setField("sourceUrl", event.target.value)} /></label>
            <label className="pet-workshop__field">
              <span>{translate(language, "petWorkshopTags")}</span>
              <input value={draft.tags.join(", ")} aria-invalid={validation.errors.includes("too-many-tags") || validation.errors.includes("tag-too-long")} onChange={(event) => setField("tags", parseTags(event.target.value))} />
              <small>{translate(language, "petWorkshopTagsHint")}</small>
            </label>

            {(validated || validation.errors.length > 0 || validation.warnings.length > 0) && (
              <div className={`pet-workshop__validation${validation.errors.length > 0 ? " pet-workshop__validation--error" : ""}`} role={validation.errors.length > 0 ? "alert" : "status"}>
                {validation.errors.length > 0 ? <TriangleAlert size={14} aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
                <div>
                  {validation.errors.map((error) => <p key={error}>{error}</p>)}
                  {validation.warnings.map((warning) => <p key={warning}>{warning}</p>)}
                  {validation.errors.length === 0 && validation.warnings.length === 0 && <p>{translate(language, "petWorkshopValidationHint")}</p>}
                </div>
              </div>
            )}
            {notice && <div className={`petdex-inline-message petdex-inline-message--${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>{notice.tone === "success" ? <CheckCircle2 size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}<span>{notice.text}</span></div>}
            <div className="pet-workshop__actions">
              <button className="secondary-button" type="button" onClick={() => { setValidated(true); }} disabled={busy !== null}><ShieldCheck size={14} aria-hidden="true" />{translate(language, "petWorkshopValidate")}</button>
              <button className="secondary-button" type="submit" disabled={busy !== null || validation.errors.length > 0}>{busy === "save" ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}{translate(language, busy === "save" ? "petWorkshopSaving" : "petWorkshopSaveInstall")}</button>
              <button className="primary-button" type="button" onClick={() => void handleExport()} disabled={busy !== null || validation.errors.length > 0}>{busy === "export" ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}{translate(language, busy === "export" ? "petWorkshopExporting" : "petWorkshopExport")}</button>
            </div>
          </form>
        </div>
      ) : (
        <div className="pet-workshop__empty"><Hammer size={30} aria-hidden="true" /><h4>{translate(language, "petWorkshopNoPetsTitle")}</h4><p>{translate(language, "petWorkshopNoPetsBody")}</p></div>
      )}
    </section>
  );
}
