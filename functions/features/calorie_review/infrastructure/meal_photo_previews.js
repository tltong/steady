const sharp = require("sharp");

const maxPreviewBytes = 40_000;

async function photoPreview(photo) {
  const image = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 20_000_000 }).rotate();
  for (const [size, quality] of [[280, 64], [160, 48]]) {
    const preview = await image.clone()
      .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (preview.length <= maxPreviewBytes) return preview.toString("base64");
  }
  throw new Error("Meal photo preview is too large.");
}

async function prepareMealPhotoPreviews(groups) {
  const previews = {};
  for (const { meal, photos, ids } of groups) {
    const images = [];
    for (const [index, photo] of photos.entries()) {
      try {
        images.push({ id: ids[index], thumbnail: await photoPreview(photo) });
      } catch (error) {
        console.warn("Couldn’t prepare a meal photo preview", { meal, error: error.name });
      }
    }
    if (images.length) previews[meal] = images;
  }
  return previews;
}

module.exports = { prepareMealPhotoPreviews };
