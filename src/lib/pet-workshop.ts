import type { PetWorkshopMetadata } from "../types";

export type PetWorkshopValidationCode =
  | "required"
  | "description-too-long"
  | "invalid-source"
  | "too-many-tags"
  | "tag-too-long";

export interface PetWorkshopValidation {
  errors: PetWorkshopValidationCode[];
  warnings: Array<"license-missing">;
}

export function validatePetWorkshopDraft(draft: PetWorkshopMetadata): PetWorkshopValidation {
  const errors: PetWorkshopValidationCode[] = [];
  const warnings: Array<"license-missing"> = [];
  const name = draft.displayName.trim();
  if (!name || name.length > 80) errors.push("required");
  if (draft.description.trim().length > 500) errors.push("description-too-long");
  if (draft.sourceUrl.trim()) {
    try {
      if (new URL(draft.sourceUrl.trim()).protocol !== "https:") errors.push("invalid-source");
    } catch {
      errors.push("invalid-source");
    }
  }
  const tags = draft.tags.map((tag) => tag.trim()).filter(Boolean);
  if (tags.length > 12) errors.push("too-many-tags");
  if (tags.some((tag) => tag.length > 32)) errors.push("tag-too-long");
  if (!draft.license.trim()) warnings.push("license-missing");
  return { errors: [...new Set(errors)], warnings };
}
