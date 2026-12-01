// Encuadre de la imagen promocional. El servidor guarda la imagen original y, aparte, el zoom y
// el centro visible de cada formato de la app (imageCrops). La imagen nunca se recorta.

export interface CropState {
  /** 1 = la imagen cubre justo el marco; hasta MAX_ZOOM. */
  zoom: number;
  /** Centro del marco, como fracción del ancho y alto de la imagen (0..1). */
  cx: number;
  cy: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const INITIAL_CROP: CropState = { zoom: 1, cx: 0.5, cy: 0.5 };

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/**
 * Fracción de la imagen que cabe en el marco. Con zoom 1 la imagen lo cubre (como `cover`): el
 * lado más justo ocupa todo y el otro se recorta.
 */
export function visibleFraction(
  image: { width: number; height: number },
  aspect: number,
  zoom: number,
): { w: number; h: number } {
  const imageAspect = image.width / image.height;
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  return aspect >= imageAspect
    ? { w: 1 / z, h: imageAspect / aspect / z }
    : { w: aspect / imageAspect / z, h: 1 / z };
}

/** Mantiene el marco dentro de la imagen: nunca quedan bordes vacíos. */
export function clampCrop(
  crop: CropState,
  image: { width: number; height: number },
  aspect: number,
): CropState {
  const zoom = clamp(crop.zoom, MIN_ZOOM, MAX_ZOOM);
  const { w, h } = visibleFraction(image, aspect, zoom);
  return {
    zoom,
    cx: clamp(crop.cx, w / 2, 1 - w / 2),
    cy: clamp(crop.cy, h / 2, 1 - h / 2),
  };
}

/** Rectángulo a recortar, en píxeles de la imagen original. */
export function cropRect(
  crop: CropState,
  image: { width: number; height: number },
  aspect: number,
): { x: number; y: number; width: number; height: number } {
  const c = clampCrop(crop, image, aspect);
  const { w, h } = visibleFraction(image, aspect, c.zoom);
  return {
    x: Math.round((c.cx - w / 2) * image.width),
    y: Math.round((c.cy - h / 2) * image.height),
    width: Math.max(1, Math.round(w * image.width)),
    height: Math.max(1, Math.round(h * image.height)),
  };
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Encuadre de cada formato; un formato sin encuadre se muestra centrado (cover). */
export type ImageCrops = Partial<Record<'banner' | 'card' | 'detail', CropState>>;

/**
 * Posición y tamaño de la imagen dentro de un marco de `box` píxeles para mostrar el encuadre.
 * La app hace el mismo cálculo (LaundryApp/src/features/promotions/model/imageCrop.ts).
 */
export function cropPlacement(
  crop: CropState,
  image: { width: number; height: number },
  box: { width: number; height: number },
): { width: number; height: number; left: number; top: number } {
  const aspect = box.width / box.height;
  const c = clampCrop(crop, image, aspect);
  const { w, h } = visibleFraction(image, aspect, c.zoom);
  const width = box.width / w;
  const height = box.height / h;
  return { width, height, left: box.width / 2 - c.cx * width, top: box.height / 2 - c.cy * height };
}

/** Valida un archivo con las mismas reglas del servidor (tipo y 5 MB). */
export function imageFileError(file: File): string | null {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type))
    return 'Formato no admitido. Usa una imagen JPG, PNG o WebP.';
  if (file.size > MAX_IMAGE_BYTES) return 'La imagen supera 5 MB. Elige un archivo más liviano.';
  return null;
}

/** Carga una imagen para conocer su tamaño original. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
    img.src = url;
  });
}
