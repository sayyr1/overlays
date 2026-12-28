const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const MB = 1024 * 1024;
// Vercel rejects requests above roughly 4.4 MB before they reach the API.
const uploadLimit = 3.5 * MB;
const maxSide = 1200;

const decode = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), image = new Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen. Ábrela, guárdala como PNG o JPG e intenta de nuevo.')); };
  image.src = url;
});
const encode = (image, side) => new Promise(resolve => {
  const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  // WebP keeps transparency; a browser that cannot write it returns PNG.
  canvas.toBlob(resolve, 'image/webp', .92);
});

// Returns a file that fits the upload, keeping small ones untouched.
export async function prepareLogo(file) {
  if (!imageTypes.has(file.type)) throw new Error('Usa un logo PNG, JPG, WebP o SVG.');
  if (file.type === 'image/svg+xml') {
    if (file.size > uploadLimit) throw new Error('Este SVG es demasiado pesado. Expórtalo como PNG y súbelo de nuevo.');
    return file;
  }
  if (file.size <= MB) return file;
  const image = await decode(file);
  for (const side of [maxSide, 800, 500]) {
    const blob = await encode(image, side);
    if (blob && blob.size <= uploadLimit) return new File([blob], file.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png'), { type: blob.type });
  }
  throw new Error('No se pudo reducir la imagen. Guárdala más pequeña e intenta de nuevo.');
}
