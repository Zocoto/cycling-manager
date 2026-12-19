// Generate static responsive assets locally when sponsor artwork changes.
// No transforms run during a Vercel deployment or on a player's device.
import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const source = path.resolve("public/images/sponsors");
const destination = path.resolve("public/images/sponsor-mini");
const checkOnly = process.argv.includes("--check");
const variant = /^jersey-(classic|modern|bold)(?:-v[0-9]+)?\.webp$/;
const folders = (await readdir(source, { withFileTypes: true })).filter((entry) => entry.isDirectory());
let before = 0;
let after = 0;
let count = 0;
let max = 0;

async function processFolder(folder) {
  const files = (await readdir(path.join(source, folder))).filter((name) => variant.test(name));
  if (!files.length) return;
  if (!checkOnly) await mkdir(path.join(destination, folder), { recursive: true });

  for (const file of files) {
    const input = path.join(source, folder, file);
    const output = path.join(destination, folder, file);
    if (!checkOnly) {
      await sharp(input).resize({ width: 72, height: 90, fit: "contain", background: "#00000000" })
        .webp({ quality: 82, alphaQuality: 90, effort: 5 })
        .toFile(output);
    }
    const meta = await sharp(output).metadata();
    const size = (await stat(output)).size;
    if (meta.format !== "webp" || meta.width !== 72 || meta.height !== 90 || size > 8 * 1024) {
      throw new Error(`Invalid jersey thumbnail: ${folder}/${file} (${size} bytes)`);
    }
    const originalSize = (await stat(input)).size;
    before += originalSize;
    after += size;
    max = Math.max(max, size);
    count += 1;
  }
}

// Keep I/O bounded even for the full historical catalogue.
for (let index = 0; index < folders.length; index += 4) {
  await Promise.all(folders.slice(index, index + 4).map(({ name }) => processFolder(name)));
}
if (!count) throw new Error("No sponsor jerseys found");
console.log({ count, before, after, max, averageBytes: Math.round(after / count) });
