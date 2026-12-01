import { useCallback, useEffect, useRef, useState } from 'react';
import { imageFileError, type ImageCrops } from './imageCrop';

export interface ImageSource {
  /** Imagen original (archivo adjuntado o la actual del servidor). Nunca se recorta. */
  url: string;
  name: string;
  size?: number;
}

/**
 * Estado de la imagen del formulario. Nada se sube hasta guardar: `uploadFile` es la imagen
 * original adjuntada, `crops` el encuadre de cada formato y `removeExisting` indica que se quitó
 * la del servidor.
 */
export function usePromotionImage(initialUrl: string | null, initialCrops: ImageCrops | null) {
  const [source, setSource] = useState<ImageSource | null>(() =>
    initialUrl ? { url: initialUrl, name: 'Imagen actual' } : null,
  );
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [crops, setCrops] = useState<ImageCrops>(() => (initialUrl && initialCrops ? initialCrops : {}));
  const [removeExisting, setRemoveExisting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const objectUrl = useRef<string | null>(null);

  const releaseObjectUrl = () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  };
  useEffect(() => releaseObjectUrl, []);

  const select = useCallback((file: File) => {
    const invalid = imageFileError(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    releaseObjectUrl();
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    setSource({ url, name: file.name, size: file.size });
    setUploadFile(file);
    // Imagen nueva: los encuadres anteriores no le corresponden.
    setCrops({});
    setRemoveExisting(false);
    setError(null);
  }, []);

  const remove = useCallback(() => {
    releaseObjectUrl();
    setSource(null);
    setUploadFile(null);
    setCrops({});
    setRemoveExisting(Boolean(initialUrl));
    setError(null);
  }, [initialUrl]);

  return {
    source,
    uploadFile,
    crops,
    setCrops,
    removeExisting,
    error,
    setError,
    select,
    remove,
  };
}

export type PromotionImageState = ReturnType<typeof usePromotionImage>;
