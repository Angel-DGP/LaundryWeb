import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Modal } from '../../../shared/ui/Modal';
import { btnPrimary, btnSecondary, focusRing } from '../../../shared/ui/controls';
import { FormatSelector } from './PromotionPreviewPanel';
import {
  INITIAL_CROP,
  MAX_ZOOM,
  MIN_ZOOM,
  clampCrop,
  loadImage,
  visibleFraction,
  type CropState,
  type ImageCrops,
} from './imageCrop';
import { FORMAT_ORDER, PROMOTION_FORMATS, type PromotionFormat } from './promotionPresentation';
import type { ImageSource } from './usePromotionImage';

const FRAME_MAX_W = 560;
const FRAME_MAX_H = 340;
const ZOOM_STEP = 0.1;

/**
 * Encuadre de la imagen en cada formato: zoom y posición propios para Banner, Promoción y
 * Detalle. La imagen original no se modifica; el servidor guarda los encuadres y la app los aplica.
 */
export function PromotionImageEditor({
  source,
  initial,
  initialFormat,
  onCancel,
  onApply,
}: {
  source: ImageSource;
  initial: ImageCrops;
  initialFormat: PromotionFormat;
  onCancel(): void;
  onApply(crops: ImageCrops): void;
}) {
  const [format, setFormat] = useState<PromotionFormat>(initialFormat);
  // Cambios de esta sesión: se descartan al cancelar.
  const [crops, setCrops] = useState<ImageCrops>(initial);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [boxWidth, setBoxWidth] = useState(FRAME_MAX_W);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; crop: CropState } | null>(null);

  const aspect = PROMOTION_FORMATS[format].imageAspect;
  const stored = crops[format] ?? INITIAL_CROP;
  const crop = natural ? clampCrop(stored, natural, aspect) : stored;
  /** Cambia solo el encuadre del formato elegido. */
  const setCrop = (next: CropState | ((current: CropState) => CropState)) =>
    setCrops((prev) => {
      const current = prev[format] ?? INITIAL_CROP;
      return { ...prev, [format]: typeof next === 'function' ? next(current) : next };
    });

  useEffect(() => {
    let active = true;
    loadImage(source.url).then(
      (img) => active && setNatural({ width: img.naturalWidth, height: img.naturalHeight }),
      () =>
        active &&
        setError('No se pudo cargar la imagen para ajustarla. Vuelve a adjuntarla e inténtalo otra vez.'),
    );
    return () => {
      active = false;
    };
  }, [source.url]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Tamaño del marco: proporción del formato dentro del espacio disponible.
  let frameW = Math.min(FRAME_MAX_W, boxWidth);
  let frameH = frameW / aspect;
  if (frameH > FRAME_MAX_H) {
    frameH = FRAME_MAX_H;
    frameW = frameH * aspect;
  }

  const update = (next: CropState) => natural && setCrop(clampCrop(next, natural, aspect));
  const setZoom = (zoom: number) => update({ ...crop, zoom });

  // La rueda del mouse acerca o aleja (sin desplazar el modal).
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setCrop((c) =>
        natural ? clampCrop({ ...c, zoom: c.zoom - Math.sign(event.deltaY) * ZOOM_STEP }, natural, aspect) : c,
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setCrop depende del formato
  }, [natural, aspect, format]);

  const visible = natural ? visibleFraction(natural, aspect, crop.zoom) : { w: 1, h: 1 };
  const shownW = frameW / visible.w;
  const shownH = frameH / visible.h;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!natural) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, crop };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    update({
      ...start.crop,
      cx: start.crop.cx - (event.clientX - start.x) / shownW,
      cy: start.crop.cy - (event.clientY - start.y) / shownH,
    });
  };
  const endDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = 0.02;
    const moves: Record<string, Partial<CropState>> = {
      ArrowLeft: { cx: crop.cx - visible.w * step * 5 },
      ArrowRight: { cx: crop.cx + visible.w * step * 5 },
      ArrowUp: { cy: crop.cy - visible.h * step * 5 },
      ArrowDown: { cy: crop.cy + visible.h * step * 5 },
      '+': { zoom: crop.zoom + ZOOM_STEP },
      '=': { zoom: crop.zoom + ZOOM_STEP },
      '-': { zoom: crop.zoom - ZOOM_STEP },
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    update({ ...crop, ...move });
  };

  // Guarda los encuadres ajustados dentro de los límites de cada formato.
  const apply = () => {
    if (!natural) return;
    const out: ImageCrops = {};
    for (const f of FORMAT_ORDER) {
      const c = crops[f];
      if (c) out[f] = clampCrop(c, natural, PROMOTION_FORMATS[f].imageAspect);
    }
    onApply(out);
  };

  const zoomPercent = Math.round(crop.zoom * 100);
  const adjusted = FORMAT_ORDER.filter((f) => crops[f]).map((f) => PROMOTION_FORMATS[f].label);

  return (
    <Modal title="Ajustar imagen" description="Personaliza el encuadre de la fotografía." onClose={onCancel} wide>
      <div className="space-y-4 px-5 pt-5 sm:px-6">
        <div className="mx-auto max-w-md">
          <FormatSelector value={format} onChange={setFormat} label="Formato a encuadrar" />
        </div>
        <p className="text-center text-xs text-subtle">
          Cada formato tiene su propio encuadre: los cambios en {PROMOTION_FORMATS[format].label} no afectan a los
          demás. La imagen original no se modifica.
        </p>

        <div ref={box} className="flex w-full justify-center">
          <div
            ref={frame}
            role="application"
            tabIndex={0}
            aria-label="Área de recorte. Usa las flechas para mover la imagen y + o - para el zoom."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
            className={`relative cursor-grab touch-none select-none overflow-hidden rounded-xl bg-slate-900 active:cursor-grabbing ${focusRing}`}
            style={{ width: frameW, height: frameH }}
          >
            {natural && (
              <img
                src={source.url}
                crossOrigin="anonymous"
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  width: shownW,
                  height: shownH,
                  left: frameW / 2 - crop.cx * shownW,
                  top: frameH / 2 - crop.cy * shownH,
                }}
              />
            )}
            {/* Cuadrícula de tercios. */}
            <div aria-hidden className="pointer-events-none absolute inset-0">
              {[1, 2].map((i) => (
                <span key={`v${i}`} className="absolute inset-y-0 w-px bg-white/35" style={{ left: `${(i * 100) / 3}%` }} />
              ))}
              {[1, 2].map((i) => (
                <span key={`h${i}`} className="absolute inset-x-0 h-px bg-white/35" style={{ top: `${(i * 100) / 3}%` }} />
              ))}
            </div>
          </div>
        </div>
        <p className="text-center text-xs text-subtle">Arrastra la imagen para ajustar su posición.</p>

        <div className="mx-auto max-w-md space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="promo-crop-zoom" className="font-semibold text-slate-700">
              Zoom
            </label>
            <span className="tabular-nums text-subtle">{zoomPercent} %</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Alejar"
              onClick={() => setZoom(crop.zoom - ZOOM_STEP)}
              disabled={crop.zoom <= MIN_ZOOM}
              className={`flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
            >
              <Minus size={16} />
            </button>
            <input
              id="promo-crop-zoom"
              type="range"
              min={MIN_ZOOM * 100}
              max={MAX_ZOOM * 100}
              step={1}
              value={zoomPercent}
              onChange={(event) => setZoom(Number(event.target.value) / 100)}
              className="h-2 w-full cursor-pointer accent-primary"
            />
            <button
              type="button"
              aria-label="Acercar"
              onClick={() => setZoom(crop.zoom + ZOOM_STEP)}
              disabled={crop.zoom >= MAX_ZOOM}
              className={`flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
            >
              <Plus size={16} />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              // Quita el encuadre de este formato: la app vuelve a centrar la imagen.
              onClick={() =>
                setCrops((prev) => {
                  const next = { ...prev };
                  delete next[format];
                  return next;
                })
              }
              className={`cursor-pointer rounded-md text-xs font-semibold text-primary hover:underline ${focusRing}`}
            >
              Restablecer {PROMOTION_FORMATS[format].label}
            </button>
            <span className="text-xs text-subtle">
              {adjusted.length ? `Ajustados: ${adjusted.join(', ')}` : 'Todos los formatos centrados'}
            </span>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 mt-5 flex justify-end gap-2 border-t border-slate-200/80 bg-white px-5 py-4 sm:px-6">
        <button type="button" onClick={onCancel} className={btnSecondary}>
          Cancelar
        </button>
        <button type="button" onClick={apply} disabled={!natural} className={btnPrimary}>
          Aplicar ajustes
        </button>
      </div>
    </Modal>
  );
}
