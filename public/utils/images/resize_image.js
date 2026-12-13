// Preserve files that already fit. Resize only when needed, before uploading.
export async function resizeImageToBytes(file, maxBytes) {
  if (file.size <= maxBytes) return file;
  const source = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longest) throw new Error("Image has no dimensions.");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image resizing is unavailable.");
    for (const edge of [1600, 1200, 900, 640, 480]) {
      const scale = Math.min(1, edge / longest);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.58]) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob?.type === "image/jpeg" && blob.size >= 16 && blob.size <= maxBytes) return blob;
      }
    }
    throw new Error("Image could not be resized to fit.");
  } finally {
    URL.revokeObjectURL(source);
    canvas.width = canvas.height = 1;
  }
}
