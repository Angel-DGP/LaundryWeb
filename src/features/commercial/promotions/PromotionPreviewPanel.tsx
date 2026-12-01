import { useState, type KeyboardEvent } from 'react';
import { Maximize2 } from 'lucide-react';
import { Modal } from '../../../shared/ui/Modal';
import { focusRing } from '../../../shared/ui/controls';
import { PromotionPreview } from './PromotionPreview';
import {
  FORMAT_ORDER,
  PROMOTION_FORMATS,
  type PromotionFormat,
  type PromotionPreviewData,
} from './promotionPresentation';

/** Selector segmentado Banner | Promoción | Detalle (también lo usa el editor de imagen). */
export function FormatSelector({
  value,
  onChange,
  label,
}: {
  value: PromotionFormat;
  onChange(format: PromotionFormat): void;
  label: string;
}) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = FORMAT_ORDER[(FORMAT_ORDER.indexOf(value) + step + FORMAT_ORDER.length) % FORMAT_ORDER.length];
    onChange(next);
    (event.currentTarget.querySelector(`[data-format="${next}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
    >
      {FORMAT_ORDER.map((format) => {
        const selected = format === value;
        return (
          <button
            key={format}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            data-format={format}
            onClick={() => onChange(format)}
            className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors ${focusRing} ${
              selected ? 'bg-white text-primary shadow-xs' : 'text-slate-600 hover:text-ink'
            }`}
          >
            {PROMOTION_FORMATS[format].label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Vista previa en vivo: una variante a la vez, con los datos actuales del formulario. La vista
 * ampliada usa el mismo componente y el mismo formato elegido.
 */
export function PromotionPreviewPanel({
  data,
  format,
  onFormatChange: setFormat,
}: {
  data: PromotionPreviewData;
  format: PromotionFormat;
  onFormatChange(format: PromotionFormat): void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section aria-labelledby="promo-preview-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id="promo-preview-title" className="text-sm font-semibold text-ink">
            Vista previa
          </h3>
          <p className="text-xs text-subtle">Así se verá en LaundryApp.</p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="Ampliar vista previa"
          title="Ampliar vista previa"
          className={`flex size-9 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-ink ${focusRing}`}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      <FormatSelector value={format} onChange={setFormat} label="Formato de la vista previa" />
      <div className="flex justify-center rounded-xl bg-[#E9EDF3] px-4 py-5">
        <PromotionPreview format={format} data={data} maxBodyHeight={360} />
      </div>
      <p className="text-xs text-subtle">
        {PROMOTION_FORMATS[format].note} Se actualiza mientras editas.
      </p>

      {expanded && (
        <Modal
          title="Vista previa"
          description="Representación del componente en LaundryApp. Las acciones no se ejecutan."
          onClose={() => setExpanded(false)}
          wide
        >
          <div className="space-y-4 p-5 sm:p-6">
            <div className="mx-auto max-w-md">
              <FormatSelector value={format} onChange={setFormat} label="Formato de la vista ampliada" />
            </div>
            <div className="overflow-x-auto rounded-xl bg-[#E9EDF3] px-4 py-8">
              {/* Mismo componente a mayor escala: conserva las proporciones del teléfono. */}
              <div style={{ zoom: 1.3, width: PROMOTION_FORMATS[format].width }} className="mx-auto">
                <PromotionPreview format={format} data={data} maxBodyHeight={460} />
              </div>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
