import { describe, expect, it } from "vitest";
import { validatePetWorkshopDraft } from "./pet-workshop";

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
