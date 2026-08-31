import type { PetWorkshopMetadata } from "../types";

export const PET_SPRITE_COLUMNS = 8;

export function petSpriteRows(spriteVersionNumber: 1 | 2): 9 | 11 {
  return spriteVersionNumber === 2 ? 11 : 9;
}

export function clampPetSpriteFrame(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(PET_SPRITE_COLUMNS - 1, Math.max(0, Math.trunc(value)));
}

export function clampPetSpriteRow(value: number, spriteVersionNumber: 1 | 2): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(petSpriteRows(spriteVersionNumber) - 1, Math.max(0, Math.trunc(value)));
}

export function nextPetSpriteFrame(value: number): number {
  return (clampPetSpriteFrame(value) + 1) % PET_SPRITE_COLUMNS;
}

export function petWorkshopMetadataEqual(left: PetWorkshopMetadata, right: PetWorkshopMetadata): boolean {
  return left.displayName === right.displayName
    && left.description === right.description
    && left.kind === right.kind
    && left.submittedBy === right.submittedBy
    && left.license === right.license
    && left.sourceUrl === right.sourceUrl
    && left.packageVersion === right.packageVersion
    && left.tags.length === right.tags.length
    && left.tags.every((tag, index) => tag === right.tags[index]);
}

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
