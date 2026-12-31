import { tryImportAff } from "./affCodec.js";
import { tryImportRaster } from "./rasterImport.js";

export async function importSpriteFromFile(file: File) {
  const bytes = await file.arrayBuffer();
  const raster = await tryImportRaster(bytes);
  if (raster) return raster;

  const hasAffExtension = /\.aff(?:\.json)?$/i.test(file.name);
  const sprite = tryImportAff(bytes, hasAffExtension);
  if (!sprite)
    throw new Error("Choose an AFF, PNG, APNG, or GIF file to import.");
  return { sprite, format: "AFF" as const, userMessage: undefined };
}
