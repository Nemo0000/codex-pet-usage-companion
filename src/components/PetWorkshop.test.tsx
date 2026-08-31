import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstalledPet, PetSpriteInspection } from "../types";
import { PetWorkshop } from "./PetWorkshop";

const platform = vi.hoisted(() => ({
  chooseAndImportLocalPet: vi.fn(),
  exportPetCreatorTemplate: vi.fn(),
  exportPetPackage: vi.fn(),
  inspectPetSpritesheet: vi.fn(),
  updateInstalledPetMetadata: vi.fn(),
}));

vi.mock("../lib/platform", () => ({
  ...platform,
  installedPetPreviewUrl: () => "asset://local-pet/spritesheet.png",
  parseBackendError: (error: unknown) => ({ code: "UNKNOWN", message: String(error) }),
}));

const pet: InstalledPet = {
  slug: "paper-fox",
  displayName: "Paper Fox",
  description: "A local test pet.",
  kind: "character",
  submittedBy: "Community",
  license: "CC BY 4.0",
  sourceUrl: "https://example.com/paper-fox",
  packageVersion: "1.0.0",
  tags: ["fox"],
  spritesheetPath: "C:\\pets\\paper-fox\\spritesheet.png",
  spriteVersionNumber: 2,
  origin: "local",
  repairable: true,
  healthy: true,
};

const inspection: PetSpriteInspection = {
  spriteVersionNumber: 2,
  format: "png",
  width: 1536,
  height: 2288,
  columns: 8,
  rows: 11,
  frameWidth: 192,
  frameHeight: 208,
  emptyFrameCount: 1,
  edgeFrameCount: 1,
  frames: Array.from({ length: 88 }, (_, index) => ({
    row: Math.floor(index / 8),
    frame: index % 8,
    visiblePixels: index === 0 ? 0 : 120,
    coveragePercent: index === 0 ? 0 : 0.3,
    touchesEdge: index === 1,
  })),
};

function renderWorkshop(overrides: Partial<ComponentProps<typeof PetWorkshop>> = {}) {
  const props: ComponentProps<typeof PetWorkshop> = {
    language: "en",
    pets: [pet],
    onBack: vi.fn(),
    onPetImported: vi.fn(),
    onPetUpdated: vi.fn(),
    ...overrides,
  };
  render(<PetWorkshop {...props} />);
  return props;
}

describe("PetWorkshop", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    platform.inspectPetSpritesheet.mockResolvedValue(inspection);
    platform.exportPetCreatorTemplate.mockResolvedValue({
      spriteVersionNumber: 2,
      destinationPath: "C:\\exports\\codex-pet-v2-template.zip",
      bytes: 1024,
    });
  });

  it("renders native frame QA and supports row and frame inspection", async () => {
    renderWorkshop();

    expect(await screen.findByText("Grid structure passed")).toBeInTheDocument();
    expect(screen.getByText("1 fully transparent frames found; confirm they are intentionally blank.")).toBeInTheDocument();
    expect(platform.inspectPetSpritesheet).toHaveBeenCalledWith("paper-fox");

    fireEvent.change(screen.getByRole("combobox", { name: "Animation row" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "View frame 4" }));
    expect(screen.getByText("Row 4 · Frame 4")).toBeInTheDocument();
  });

  it("exports a v2 creator template and reports success", async () => {
    renderWorkshop();
    fireEvent.click(screen.getByRole("button", { name: "Export template" }));

    await waitFor(() => expect(platform.exportPetCreatorTemplate).toHaveBeenCalledWith(2, "Export template"));
    expect(await screen.findByText("Exported the Codex pet v2 creator template.")).toBeInTheDocument();
  });

  it("protects an unsaved metadata draft before leaving", async () => {
    const onBack = vi.fn();
    const onDirtyChange = vi.fn();
    renderWorkshop({ onBack, onDirtyChange });
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Edited Paper Fox" } });

    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const back = screen.getByRole("button", { name: "Back to pet library" });
    fireEvent.click(back);
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
