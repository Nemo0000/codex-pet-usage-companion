import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageInfo = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const version = packageInfo.version;
const installerName = `Codex Pet & Usage Companion_${version}_x64-setup.exe`;
const installerPath = path.join(root, "src-tauri", "target", "release", "bundle", "nsis", installerName);
const signaturePath = `${installerPath}.sig`;
const uploadName = `Codex.Pet.Usage.Companion_${version}_x64-setup.exe`;
const releaseDirectory = path.join(root, "src-tauri", "target", "release", "bundle", "release", `v${version}`);
const releaseInstallerPath = path.join(releaseDirectory, uploadName);
const releaseSignaturePath = `${releaseInstallerPath}.sig`;
const manifestPath = path.join(releaseDirectory, "latest.json");
const releaseUrl = `https://github.com/Nemo0000/codex-pet-usage-companion/releases/download/v${version}/${uploadName}`;

const signature = (await readFile(signaturePath, "utf8")).trim();
if (!signature) throw new Error(`Updater signature is empty: ${signaturePath}`);

const notes = process.env.UPDATE_NOTES?.trim()
  || "Adds signed update checks and user-confirmed automatic download and installation.";
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature,
      url: releaseUrl,
    },
  },
};

await mkdir(releaseDirectory, { recursive: true });
await Promise.all([
  copyFile(installerPath, releaseInstallerPath),
  copyFile(signaturePath, releaseSignaturePath),
  writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8"),
]);

console.log(`Prepared signed v${version} updater assets:`);
console.log(`- ${releaseInstallerPath}`);
console.log(`- ${releaseSignaturePath}`);
console.log(`- ${manifestPath}`);
