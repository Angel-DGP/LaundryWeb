import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Crop, Expand, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { Modal } from '../../../shared/ui/Modal';
import { btnSecondarySm, focusRing } from '../../../shared/ui/controls';
import { ACCEPTED_IMAGE_TYPES } from './imageCrop';
import { FORMAT_ORDER, PROMOTION_FORMATS, type PromotionFormat } from './promotionPresentation';
import { PromotionImageEditor } from './PromotionImageEditor';
import type { PromotionImageState } from './usePromotionImage';

const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Imagen promocional: carga, encuadre, ampliación y retiro. Nada se sube hasta guardar. */
export function PromotionImagePanel({
  image,
  previewFormat,
  onAdjusted,
}: {
  image: PromotionImageState;
  /** Formato que muestra la vista previa: el editor abre en ese. */
  previewFormat: PromotionFormat;
  onAdjusted?(format: PromotionFormat): void;
}) {
  const [editorFormat, setEditorFormat] = useState<PromotionFormat>(previewFormat);
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setDims(null);
    setBroken(false);
  }, [image.source?.url]);

  const pick = () => input.current?.click();
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) image.select(file);
  };

  const fileInput = (
    <input
      ref={input}
      id={inputId}
      type="file"
      accept={ACCEPTED_IMAGE_TYPES.join(',')}
      className="sr-only"
      tabIndex={-1}
      aria-label="Seleccionar imagen promocional"
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) image.select(file);
        event.target.value = '';
      }}
    />
  );

  const shownFile = image.uploadFile;
  const adjusted = FORMAT_ORDER.filter((f) => image.crops[f]).map((f) => PROMOTION_FORMATS[f].label);
  const details = [
    dims ? `${dims.width} × ${dims.height} px` : null,
    shownFile ? formatBytes(shownFile.size) : null,
    adjusted.length ? `Encuadre: ${adjusted.join(', ')}` : null,
  ].filter(Boolean);

  return (
    <section aria-labelledby="promo-image-title" className="space-y-3">
      <div>
        <h3 id="promo-image-title" className="text-sm font-semibold text-ink">
          Imagen promocional
        </h3>
        <p className="text-xs text-subtle">Se usa en el inicio, en Beneficios y en el detalle de la app.</p>
      </div>
      {fileInput}

      {!image.source ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center transition-colors ${
            dragging ? 'border-primary bg-primary-soft' : 'border-slate-300 bg-white'
          }`}
        >
          <ImagePlus className="size-6 text-slate-400" aria-hidden />
          <p className="text-sm font-medium text-ink">Arrastra y suelta tu imagen</p>
          <button type="button" onClick={pick} className={btnSecondarySm}>
            Seleccionar imagen
          </button>
          <p className="text-xs text-subtle">JPG, PNG o WebP · hasta 5 MB</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
            className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
          >
            {broken ? (
              <div className="flex h-32 items-center justify-center px-4 text-center text-xs text-subtle">
                No se pudo mostrar la imagen. Puedes cambiarla o quitarla.
              </div>
            ) : (
              // Miniatura completa de la imagen original (el encuadre se ve en la vista previa).
              <img
                src={image.source.url}
                alt="Imagen promocional seleccionada"
                onLoad={(event) =>
                  setDims({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
                }
                onError={() => setBroken(true)}
                className="h-32 w-full object-contain"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-ink" title={shownFile?.name ?? image.source?.name}>
              {shownFile?.name ?? image.source?.name ?? 'Imagen actual'}
            </p>
            {details.length > 0 && <p className="text-xs text-subtle">{details.join(' · ')}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setEditorFormat(previewFormat);
                setEditing(true);
              }}
              disabled={broken}
              className={btnSecondarySm}
            >
              <Crop size={14} aria-hidden /> Ajustar imagen
            </button>
            <button type="button" onClick={() => setEnlarged(true)} disabled={broken} className={btnSecondarySm}>
              <Expand size={14} aria-hidden /> Ampliar
            </button>
            <button type="button" onClick={pick} className={btnSecondarySm}>
              <RefreshCw size={14} aria-hidden /> Cambiar imagen
            </button>
            <button
              type="button"
              onClick={image.remove}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 ${focusRing}`}
            >
              <Trash2 size={14} aria-hidden /> Eliminar
            </button>
          </div>
        </div>
      )}

      {image.error && (
        <p role="alert" className="text-xs font-medium text-rose-700">
          {image.error}
        </p>
      )}

      {editing && image.source && (
        <PromotionImageEditor
          source={image.source}
          initial={image.crops}
          initialFormat={editorFormat}
          onCancel={() => setEditing(false)}
          onApply={(crops) => {
            image.setCrops(crops);
            setEditing(false);
            onAdjusted?.(editorFormat);
          }}
        />
      )}

      {enlarged && image.source && (
        <Modal title="Imagen original" description="Vista ampliada para revisarla. No modifica la imagen ni su encuadre." onClose={() => setEnlarged(false)} wide>
          <div className="flex justify-center bg-slate-100 p-4 sm:p-6">
            <img
              src={image.source.url}
              alt="Imagen promocional original ampliada"
              className="max-h-[70dvh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        </Modal>
      )}
    </section>
  );
}
