import type {
  InstalledPet,
  PetdexPet,
  PetLibraryPet,
  PetLibraryView,
} from "../types";

export const PETDEX_PAGE_SIZE = 8;

export interface PetdexKindOption {
  value: string;
  count: number;
}

export function getPetdexKinds(pets: Array<Pick<PetdexPet, "kind">>): PetdexKindOption[] {
  const counts = new Map<string, number>();
  for (const pet of pets) {
    const kind = pet.kind.trim().toLowerCase();
    if (!kind) continue;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((left, right) => right.count - left.count || left.value.localeCompare(right.value));
}

export function filterPetdexPets(pets: PetdexPet[], query: string, kind: string): PetdexPet[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const normalizedKind = kind.trim().toLocaleLowerCase();
  return pets.filter((pet) => {
    if (normalizedKind && pet.kind.toLocaleLowerCase() !== normalizedKind) return false;
    if (!normalizedQuery) return true;
    return [pet.displayName, pet.slug, pet.submittedBy, pet.kind]
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalizedQuery);
  });
}

export function readFavoritePetSlugs(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter(
      (value): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,96}$/.test(value),
    ))].slice(0, 2_000);
  } catch {
    return [];
  }
}

export function mergePetLibrary(
  remotePets: PetdexPet[],
  installedPets: InstalledPet[],
): PetLibraryPet[] {
  const installedBySlug = new Map(installedPets.map((pet) => [pet.slug, pet]));
  const remoteSlugs = new Set(remotePets.map((pet) => pet.slug));
  const remote = remotePets.map((pet): PetLibraryPet => {
    const local = installedBySlug.get(pet.slug);
    return {
      slug: pet.slug,
      displayName: pet.displayName,
      description: local?.description ?? "",
      kind: pet.kind || local?.kind || "pet",
      submittedBy: pet.submittedBy || local?.submittedBy || "Petdex",
      license: local?.license ?? "",
      sourceUrl: local?.sourceUrl || `https://petdex.dev/pets/${encodeURIComponent(pet.slug)}`,
      packageVersion: local?.packageVersion ?? "",
      tags: local?.tags ?? [],
      spritesheetUrl: pet.spritesheetUrl,
      localSpritesheetPath: local?.spritesheetPath ?? "",
      spriteVersionNumber: pet.spriteVersionNumber,
      installed: pet.installed || Boolean(local),
      origin: local?.origin ?? pet.installedOrigin ?? "petdex",
      repairable: local?.repairable ?? true,
      healthy: local?.healthy ?? true,
      remote: true,
      updateAvailable: Boolean(pet.updateAvailable),
    };
  });
  const localOnly = installedPets
    .filter((pet) => !remoteSlugs.has(pet.slug))
    .map((pet): PetLibraryPet => ({
      slug: pet.slug,
      displayName: pet.displayName,
      description: pet.description,
      kind: pet.kind || "local",
      submittedBy: pet.submittedBy,
      license: pet.license,
      sourceUrl: pet.sourceUrl,
      packageVersion: pet.packageVersion,
      tags: pet.tags,
      spritesheetUrl: "",
      localSpritesheetPath: pet.spritesheetPath,
      spriteVersionNumber: pet.spriteVersionNumber,
      installed: true,
      origin: pet.origin,
      repairable: pet.repairable,
      healthy: pet.healthy,
      remote: false,
      updateAvailable: false,
    }));
  return [...remote, ...localOnly];
}

export function filterPetLibrary(
  pets: PetLibraryPet[],
  query: string,
  kind: string,
  view: PetLibraryView,
  favorites: ReadonlySet<string>,
): PetLibraryPet[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const normalizedKind = kind.trim().toLocaleLowerCase();
  return pets.filter((pet) => {
    if (view === "installed" && !pet.installed) return false;
    if (view === "favorites" && !favorites.has(pet.slug)) return false;
    if (normalizedKind && pet.kind.toLocaleLowerCase() !== normalizedKind) return false;
    if (!normalizedQuery) return true;
    return [
      pet.displayName,
      pet.slug,
      pet.submittedBy,
      pet.kind,
      pet.description,
      pet.license,
      ...pet.tags,
    ]
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalizedQuery);
  });
}

export function pagePetdexPets<T>(
  pets: T[],
  page: number,
  pageSize = PETDEX_PAGE_SIZE,
): { page: number; pageCount: number; items: T[] } {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(pets.length / safePageSize));
  const safePage = Math.min(Math.max(1, Math.floor(page)), pageCount);
  const start = (safePage - 1) * safePageSize;
  return {
    page: safePage,
    pageCount,
    items: pets.slice(start, start + safePageSize),
  };
}
