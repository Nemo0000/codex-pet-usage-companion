import { describe, expect, it } from "vitest";
import { calculateUpdateProgress } from "./app-updates";

describe("calculateUpdateProgress", () => {
  it("reports a rounded percentage for a known download size", () => {
    expect(calculateUpdateProgress(512, 1_024)).toEqual({
      downloadedBytes: 512,
      totalBytes: 1_024,
      percent: 50,
    });
  });

  it("keeps progress indeterminate when the server omits a size", () => {
    expect(calculateUpdateProgress(128, null)).toEqual({
      downloadedBytes: 128,
      totalBytes: null,
      percent: null,
    });
  });

  it("clamps invalid or overflowing values", () => {
    expect(calculateUpdateProgress(-12, 100).percent).toBe(0);
    expect(calculateUpdateProgress(140, 100).percent).toBe(100);
  });
});
