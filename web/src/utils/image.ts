/**
 * Compresión de fotos de obra en el navegador, antes de subirlas:
 * lado mayor ≤ 1280 px y JPEG de menos de ~450 KB (la señal en obra suele ser 3G/4G débil).
 */

export const PHOTO_MAX_SIDE = 1280;
export const PHOTO_MAX_BYTES = 450 * 1024;

/** Dimensiones que caben en un cuadrado de `max` px sin deformar la imagen (nunca agranda). */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Calidades JPEG que se prueban en orden hasta bajar del límite de peso. */
export const JPEG_QUALITIES = [0.82, 0.72, 0.62, 0.5, 0.4];

/** "foto 1.HEIC" → "foto 1.jpg" */
export function jpegName(name: string): string {
  return `${name.replace(/\.[^./\\]+$/, '') || 'foto'}.jpg`;
}

export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    // imageOrientation respeta la rotación EXIF de las fotos tomadas con celular
    return createImageBitmap(file, { imageOrientation: 'from-image' });
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Devuelve la foto lista para subir. Si ya es un JPEG liviano y pequeño, la deja igual;
 * si no, la redimensiona y la vuelve a codificar como JPEG.
 * Lanza un error si el archivo no es una imagen que el navegador pueda leer.
 */
export async function compressImage(file: File): Promise<File> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    throw new Error('El archivo no es una imagen válida (usa JPG o PNG).');
  }
  const { width, height } = fitWithin(source.width, source.height);
  const alreadyOk =
    file.type === 'image/jpeg' && file.size <= PHOTO_MAX_BYTES && width === source.width && height === source.height;
  if (alreadyOk) return file;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite procesar la foto.');
  ctx.fillStyle = '#fff'; // PNG con transparencia → fondo blanco en JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source) source.close();

  let blob: Blob | null = null;
  for (const q of JPEG_QUALITIES) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
    if (blob && blob.size <= PHOTO_MAX_BYTES) break;
  }
  if (!blob) throw new Error('No se pudo comprimir la foto.');
  return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: Date.now() });
}
