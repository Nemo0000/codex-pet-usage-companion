import { describe, expect, it } from "vitest";
import { translate, type TranslationKey } from "./i18n";

describe("Japanese core translations", () => {
  it("uses Japanese for core settings and safely falls back to English elsewhere", () => {
    expect(translate("ja", "settings")).toBe("設定");
    expect(translate("ja", "dataPortability")).toBe("データの移行");
    expect(translate("ja", "petWorkshopImport")).toBe(translate("en", "petWorkshopImport"));
  });

  it("formats Japanese translation variables", () => {
    expect(translate("ja", "settingsRestorePreview", {
      date: "2026/09/02",
      history: 12,
      favorites: 3,
    })).toContain("履歴 12 件");
  });

  it("localizes the community gallery and workshop action paths", () => {
    const keys: TranslationKey[] = [
      "communityPetsTitle",
      "communityPetsIntro",
      "petdexLoading",
      "petdexNetworkError",
      "petImportZip",
      "petdexInstallUse",
      "petRepair",
      "petdexUninstallConfirm",
      "petFavoriteAdd",
      "petEmptyFavoritesBody",
      "petWorkshopTitle",
      "petWorkshopIntro",
      "petWorkshopPreview",
      "petWorkshopQaTitle",
      "petWorkshopQaEmptyWarning",
      "petWorkshopTemplateTitle",
      "petWorkshopTemplateExported",
      "petWorkshopSaveInstall",
      "petWorkshopExported",
      "petWorkshopDiscardConfirm",
    ];

    for (const key of keys) {
      expect(translate("ja", key)).not.toBe(translate("en", key));
    }
  });
});
