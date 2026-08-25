import { describe, expect, it } from "vitest";
import type { InstalledPet, PetdexPet } from "../types";
import {
  filterPetLibrary,
  filterPetdexPets,
  getPetdexKinds,
  mergePetLibrary,
  pagePetdexPets,
  readFavoritePetSlugs,
} from "./petdex";

const pets: PetdexPet[] = [
  {
    slug: "quiet-cat",
    displayName: "Quiet Cat",
    kind: "animal",
    submittedBy: "Nemo",
    spritesheetUrl: "https://assets.petdex.dev/cat.webp",
    spriteVersionNumber: 2,
    installed: false,
  },
  {
    slug: "orbit-bot",
    displayName: "Orbit Bot",
    kind: "mascot",
    submittedBy: "Ada",
    spritesheetUrl: "https://assets.petdex.dev/orbit.webp",
    spriteVersionNumber: 1,
    installed: true,
  },
];

const localPet: InstalledPet = {
  slug: "local-fox",
  displayName: "Local Fox",
  description: "A private orange companion.",
  kind: "animal",
  submittedBy: "Nemo",
  license: "CC BY 4.0",
  sourceUrl: "https://example.com/local-fox",
  packageVersion: "1.2.0",
  tags: ["orange", "favorite"],
  spritesheetPath: "C:/Users/demo/.codex/pets/local-fox/spritesheet.webp",
  spriteVersionNumber: 2,
  origin: "local",
  repairable: true,
  healthy: true,
};

describe("Petdex gallery helpers", () => {
  it("searches names, slugs, submitters, and kinds", () => {
    expect(filterPetdexPets(pets, "nemo", "")).toEqual([pets[0]]);
    expect(filterPetdexPets(pets, "orbit-bot", "")).toEqual([pets[1]]);
    expect(filterPetdexPets(pets, "", "animal")).toEqual([pets[0]]);
  });

  it("counts and sorts kind filters", () => {
    expect(getPetdexKinds([...pets, { ...pets[0], slug: "cat-two" }])).toEqual([
      { value: "animal", count: 2 },
      { value: "mascot", count: 1 },
    ]);
  });

  it("clamps pagination to a valid page", () => {
    expect(pagePetdexPets(pets, 9, 1)).toEqual({ page: 2, pageCount: 2, items: [pets[1]] });
    expect(pagePetdexPets([], 1)).toEqual({ page: 1, pageCount: 1, items: [] });
  });

  it("merges remote and local-only pets without duplicates", () => {
    const library = mergePetLibrary(pets, [localPet]);
    expect(library).toHaveLength(3);
    expect(library.find((pet) => pet.slug === "local-fox")).toMatchObject({
      installed: true,
      origin: "local",
      remote: false,
      repairable: true,
      healthy: true,
    });
  });

  it("filters installed and favorite pets using metadata search", () => {
    const library = mergePetLibrary(pets, [localPet]);
    expect(filterPetLibrary(library, "orange", "", "all", new Set())).toEqual([
      expect.objectContaining({ slug: "local-fox" }),
    ]);
    expect(filterPetLibrary(library, "", "", "installed", new Set()).map((pet) => pet.slug)).toEqual([
      "orbit-bot",
      "local-fox",
    ]);
    expect(filterPetLibrary(library, "", "", "favorites", new Set(["quiet-cat"]))).toEqual([
      expect.objectContaining({ slug: "quiet-cat" }),
    ]);
  });

  it("sanitizes persisted favorite IDs", () => {
    expect(readFavoritePetSlugs('["quiet-cat","../unsafe","quiet-cat",42]')).toEqual(["quiet-cat"]);
    expect(readFavoritePetSlugs("not-json")).toEqual([]);
  });
});
