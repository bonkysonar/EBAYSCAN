import { copyFileSync, constants, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync } from "node:fs";
import { isAbsolute, join } from "node:path";

// Chrome's file picker rejects AppData. Expose only the finished snapshot in a
// normal local folder, separate from both the private ledger and synced Documents.
export function updateBrowserFile(sourceDir, profile) {
  if (!profile || !isAbsolute(profile)) throw new Error("Missing user profile");
  const folder = join(profile, "RecordScanner");
  mkdirSync(folder, { recursive: true });
  if (!lstatSync(folder).isDirectory()) throw new Error("Expected a local RecordScanner directory");
  const file = join(folder, "hunt.json");
  const current = lstatSync(file, { throwIfNoEntry: false });
  if (current) {
    if (!current.isFile()) throw new Error("Invalid browser file");
    const previous = JSON.parse(readFileSync(file, "utf8"));
    if (!previous?.at || !Array.isArray(previous.records) || !Array.isArray(previous.leads)) {
      throw new Error("Unrecognized existing file");
    }
  }
  // Never leave a half-written file for a browser refreshing in another process.
  const temp = file + "." + process.pid + ".tmp";
  copyFileSync(join(sourceDir, "hunt.json"), temp, constants.COPYFILE_EXCL);
  try {
    renameSync(temp, file);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}
