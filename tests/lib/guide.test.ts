// The guide for friends names buttons and files. This fails when one of them gets another name.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guide } from "../../scripts/package.mjs";

const page = guide(false).replace(/&#\d+;/g, "").replace(/\s+/g, " ");
describe("installer/Guide.html", () => {
  it("names Clearslip's own buttons as they are", () => {
    const ui = (readFileSync("static/popup.html", "utf8") + readFileSync("static/sidepanel.html", "utf8")).replace(/\s+/g, " ");
    for (const label of ["Hide something on this page", "Report a problem", "Full receipt", "Pause on YouTube", "Export settings", "Import settings"]) {
      expect(ui, label).toContain(label);
      expect(page, label).toContain(label);
    }
  });
  it("names the files that are there, and asks the questions the installer asks", () => {
    for (const f of ["Install Clearslip", "Update Clearslip", "Uninstall Clearslip"]) {
      expect(existsSync(`installer/${f}.cmd`)).toBe(true);
      expect(page).toContain(f);
    }
    const script = readFileSync("installer/setup/clearslip.ps1", "utf8");
    for (const s of ["Install it?", "Look for a new version once a day, by itself?", "YouTube may act on the account you watch with, up to suspending it."]) {
      expect(script).toContain(s);
      expect(page).toContain(s);
    }
  });
  it("loads nothing, and has the download button only on the download page", () => {
    expect(page).not.toMatch(/<script|src=|url\(|https?:/);
    expect(page).not.toContain('href="Clearslip.zip"');
    expect(guide(true)).toContain('href="Clearslip.zip"');
  });
});
