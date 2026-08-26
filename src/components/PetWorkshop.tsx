import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileArchive,
  FolderOpen,
  Hammer,
  LoaderCircle,
  Save,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { translate } from "../i18n";
import {
  chooseAndImportLocalPet,
  exportPetPackage,
  installedPetPreviewUrl,
  parseBackendError,
  updateInstalledPetMetadata,
} from "../lib/platform";
import { validatePetWorkshopDraft } from "../lib/pet-workshop";
import type { InstalledPet, Language, PetWorkshopMetadata } from "../types";

interface PetWorkshopProps {
  language: Language;
  pets: InstalledPet[];
  onBack: () => void;
  onPetImported: (pet: InstalledPet) => void;
  onPetUpdated: (pet: InstalledPet) => void;
}

type BusyAction = "import" | "save" | "export" | null;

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

function WorkshopPreview({ language, pet }: { language: Language; pet: InstalledPet }) {
  const rows = pet.spriteVersionNumber === 2 ? 11 : 9;
  const source = pet.spritesheetPath ? installedPetPreviewUrl({ spritesheetPath: pet.spritesheetPath }) : "";
  return (
    <div className="pet-workshop__preview-card">
      <div className="pet-workshop__preview-heading">
        <span>{translate(language, "petWorkshopPreview")}</span>
        <ShieldCheck size={14} aria-hidden="true" />
      </div>
      <div className="pet-workshop__preview-stage" style={{ "--petdex-rows": String(rows) } as CSSProperties}>
        {source ? <img src={source} alt={pet.displayName} draggable="false" /> : <span aria-hidden="true">{pet.displayName.slice(0, 1).toUpperCase()}</span>}
      </div>
      <small>{translate(language, "petWorkshopSpriteGrid", { version: pet.spriteVersionNumber, rows })}</small>
    </div>
  );
}

export function PetWorkshop({ language, pets, onBack, onPetImported, onPetUpdated }: PetWorkshopProps) {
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

  const handleImport = async (kind: "zip" | "folder") => {
    setBusy("import");
    setNotice(null);
    try {
      const result = await chooseAndImportLocalPet(kind, translate(language, kind === "zip" ? "petImportZip" : "petImportFolder"));
      if (!result) return;
      onPetImported(result.pet);
      setSelectedSlug(result.pet.slug);
      setNotice({ tone: "success", text: translate(language, result.replaced ? "petImportReplaced" : "petImportSuccess", { name: result.pet.displayName }) });
    } catch (caught) {
      const { code } = parseBackendError(caught);
      setNotice({ tone: "error", text: code.startsWith("PET_IMPORT_") ? translate(language, "petImportError") : translate(language, "petdexInstallError") });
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
        <button className="icon-button" type="button" onClick={onBack} aria-label={translate(language, "petWorkshopBack")}>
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
          {notice && <div className={`petdex-inline-message petdex-inline-message--${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}><TriangleAlert size={14} aria-hidden="true" /><span>{notice.text}</span></div>}
        </div>
      ) : selectedPet ? (
        <div className="pet-workshop__layout">
          <aside className="pet-workshop__aside">
            <label className="pet-workshop__select">
              <span>{translate(language, "petWorkshopSelect")}</span>
              <select value={selectedSlug} onChange={(event) => setSelectedSlug(event.target.value)} disabled={busy !== null}>
                {healthyPets.map((pet) => <option value={pet.slug} key={pet.slug}>{pet.displayName}</option>)}
              </select>
            </label>
            <WorkshopPreview language={language} pet={selectedPet} />
            <p className="pet-workshop__privacy"><ShieldCheck size={13} aria-hidden="true" /> {translate(language, "petWorkshopPrivacy")}</p>
          </aside>
          <form className="pet-workshop__form" onSubmit={(event) => { event.preventDefault(); void handleSave(); }}>
            <div className="pet-workshop__section-heading">
              <div>
                <span>{translate(language, "petWorkshopMetadata")}</span>
                <small>{selectedPet.slug}</small>
              </div>
              {validated && validation.errors.length === 0 && <span className="pet-workshop__valid"><CheckCircle2 size={13} aria-hidden="true" /> {translate(language, "petWorkshopValidated")}</span>}
            </div>
            <label className="pet-workshop__field">
              <span>{translate(language, "petWorkshopName")}</span>
              <input value={draft.displayName} maxLength={80} onChange={(event) => setField("displayName", event.target.value)} />
            </label>
            <label className="pet-workshop__field">
              <span>{translate(language, "petWorkshopDescription")}</span>
              <textarea value={draft.description} maxLength={500} rows={3} onChange={(event) => setField("description", event.target.value)} />
            </label>
            <div className="pet-workshop__field-grid">
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopCategory")}</span><input value={draft.kind} maxLength={48} onChange={(event) => setField("kind", event.target.value)} /></label>
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopCreator")}</span><input value={draft.submittedBy} maxLength={80} onChange={(event) => setField("submittedBy", event.target.value)} /></label>
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopLicense")}</span><input value={draft.license} maxLength={160} onChange={(event) => setField("license", event.target.value)} /></label>
              <label className="pet-workshop__field"><span>{translate(language, "petWorkshopVersion")}</span><input value={draft.packageVersion} maxLength={32} onChange={(event) => setField("packageVersion", event.target.value)} /></label>
            </div>
            <label className="pet-workshop__field"><span>{translate(language, "petWorkshopSource")}</span><input value={draft.sourceUrl} inputMode="url" placeholder="https://" onChange={(event) => setField("sourceUrl", event.target.value)} /></label>
            <label className="pet-workshop__field">
              <span>{translate(language, "petWorkshopTags")}</span>
              <input value={draft.tags.join(", ")} onChange={(event) => setField("tags", parseTags(event.target.value))} />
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
