import { describe, expect, it } from "vitest";
import {
  clampPetSpriteFrame,
  clampPetSpriteRow,
  nextPetSpriteFrame,
  petSpriteRows,
  petWorkshopMetadataEqual,
  validatePetWorkshopDraft,
} from "./pet-workshop";

const base = {
  displayName: "Paper Fox",
  description: "A small test pet.",
  kind: "character",
  submittedBy: "Community",
  license: "CC BY 4.0",
  sourceUrl: "https://example.com/paper-fox",
  packageVersion: "1.0.0",
  tags: ["fox", "paper"],
};

describe("validatePetWorkshopDraft", () => {
  it("accepts a complete HTTPS package draft", () => {
    expect(validatePetWorkshopDraft(base)).toEqual({ errors: [], warnings: [] });
  });

  it("rejects unsafe source URLs and oversized metadata", () => {
    const result = validatePetWorkshopDraft({
      ...base,
      displayName: "",
      description: "x".repeat(501),
      sourceUrl: "http://example.com",
      tags: Array.from({ length: 13 }, (_, index) => "tag-" + index),
    });
    expect(result.errors).toEqual(expect.arrayContaining(["required", "description-too-long", "invalid-source", "too-many-tags"]));
  });

  it("warns when redistribution license is missing", () => {
    expect(validatePetWorkshopDraft({ ...base, license: "" }).warnings).toEqual(["license-missing"]);
  });
});

describe("pet workshop animation helpers", () => {
  it("uses the Codex v1 and v2 row counts", () => {
    expect(petSpriteRows(1)).toBe(9);
    expect(petSpriteRows(2)).toBe(11);
  });

  it("clamps row and frame selection and loops playback", () => {
    expect(clampPetSpriteRow(12, 2)).toBe(10);
    expect(clampPetSpriteRow(-2, 1)).toBe(0);
    expect(clampPetSpriteFrame(99)).toBe(7);
    expect(nextPetSpriteFrame(7)).toBe(0);
  });

  it("detects metadata changes without depending on object identity", () => {
    expect(petWorkshopMetadataEqual(base, { ...base, tags: [...base.tags] })).toBe(true);
    expect(petWorkshopMetadataEqual(base, { ...base, license: "MIT" })).toBe(false);
  });
});
