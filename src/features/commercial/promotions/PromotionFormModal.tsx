import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { Modal } from '../../../shared/ui/Modal';
import { btnPrimary, btnSecondary } from '../../../shared/ui/controls';
import {
  createPromotion as createPromotionApi,
  deletePromotionImage,
  updatePromotion as updatePromotionApi,
  uploadPromotionImage,
  type PromotionResponse,
} from '../../../services/api/catalogApi';
import type { Promotion } from '../../../types';
import {
  DiscountFields,
  GeneralFields,
  LimitFields,
  ValidityFields,
  type PromotionFormValues,
} from './PromotionFormFields';
import { PromotionImagePanel } from './PromotionImagePanel';
import { PromotionPreviewPanel } from './PromotionPreviewPanel';
import type { PromotionFormat, PromotionPreviewData } from './promotionPresentation';
import { usePromotionImage } from './usePromotionImage';

function initialValues(promo: Promotion | null): PromotionFormValues {
  if (promo)
    return {
      name: promo.name,
      code: promo.code,
      description: promo.description,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      minOrderAmount: promo.minOrderAmount,
      usageLimit: promo.usageLimit,
      maxUsesPerCustomer: promo.maxUsesPerCustomer ?? 0,
      firstOrderOnly: Boolean(promo.firstOrderOnly),
      startDate: promo.startDate,
      endDate: promo.endDate,
      status: promo.status,
    };
  return {
    name: '',
    code: '',
    description: '',
    discountType: 'PERCENTAGE',
    discountValue: 15,
    minOrderAmount: 20,
    usageLimit: 0,
    maxUsesPerCustomer: 0,
    firstOrderOnly: false,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '2026-12-31',
    status: 'ACTIVE',
  };
}

/**
 * Crear o editar una promoción: configuración comercial a la izquierda y presentación visual a
 * la derecha. Guarda con las mismas llamadas y datos que antes.
 */
export function PromotionFormModal({
  promotion,
  onClose,
  onSaved,
}: {
  /** null = nueva promoción. */
  promotion: Promotion | null;
  onClose(): void;
  onSaved(saved: PromotionResponse, mode: 'created' | 'updated'): void;
}) {
  const editing = promotion !== null;
  const [values, setValues] = useState(() => initialValues(promotion));
  const image = usePromotionImage(promotion?.imageUrl ?? null, promotion?.imageCrops ?? null);
  // Formato que se previsualiza; "Ajustar imagen" abre el editor en ese mismo formato.
  const [format, setFormat] = useState<PromotionFormat>('banner');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const change = <K extends keyof PromotionFormValues>(key: K, value: PromotionFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const preview: PromotionPreviewData = useMemo(
    () => ({
      name: values.name,
      code: values.code,
      description: values.description,
      discountType: values.discountType,
      discountValue: values.discountValue,
      minOrderAmount: values.minOrderAmount,
      endDate: values.endDate,
      maxUsesPerCustomer: values.maxUsesPerCustomer,
      firstOrderOnly: values.firstOrderOnly,
      isPersonal: promotion?.isPersonal,
      imageUrl: image.source?.url ?? null,
      imageCrops: image.crops,
    }),
    [values, image.source?.url, image.crops, promotion?.isPersonal],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    const {
      name,
      code,
      description,
      discountType,
      discountValue,
      minOrderAmount,
      usageLimit,
      maxUsesPerCustomer,
      firstOrderOnly,
      startDate,
      endDate,
      status,
    } = values;

    if (startDate && endDate && new Date(endDate) < new Date(startDate)) {
      setFormError('La fecha de vencimiento no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (discountType === 'PERCENTAGE' && discountValue > 100) {
      setFormError('El porcentaje de descuento no puede ser superior al 100%.');
      return;
    }
    if (discountValue <= 0) {
      setFormError('El valor del descuento debe ser mayor que 0.');
      return;
    }

    const normalizedCode = code.toUpperCase().trim();
    const normalizedDescription = description.trim() || name.trim();
    const imageFile = image.uploadFile;
    // Encuadre por formato; sin imagen o sin ajustes, null (la app centra la imagen).
    const imageCrops = image.source && Object.keys(image.crops).length ? image.crops : null;

    setSaving(true);
    try {
      if (promotion) {
        let res = await updatePromotionApi(promotion.id, {
          name: name.trim() || null,
          description: normalizedDescription,
          discountValue,
          minOrderAmount,
          validFrom: startDate || undefined,
          validUntil: endDate || undefined,
          maxUses: usageLimit > 0 ? usageLimit : undefined,
          maxUsesPerCustomer: maxUsesPerCustomer > 0 ? maxUsesPerCustomer : null,
          firstOrderOnly,
          imageCrops,
          active: status !== 'PAUSED' && status !== 'EXPIRED',
        });
        if (imageFile) {
          res = await uploadPromotionImage(res.id, imageFile);
        } else if (image.removeExisting && promotion.hasImage) {
          res = await deletePromotionImage(res.id);
        }
        onSaved(res, 'updated');
      } else {
        let res = await createPromotionApi({
          code: normalizedCode,
          name: name.trim() || null,
          description: normalizedDescription,
          discountType,
          discountValue,
          minOrderAmount,
          validFrom: startDate || undefined,
          validUntil: endDate || undefined,
          maxUses: usageLimit > 0 ? usageLimit : undefined,
          maxUsesPerCustomer: maxUsesPerCustomer > 0 ? maxUsesPerCustomer : null,
          firstOrderOnly,
          imageCrops: imageCrops ?? undefined,
        });
        if (imageFile) {
          res = await uploadPromotionImage(res.id, imageFile);
        }
        onSaved(res, 'created');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la promoción en el servidor.');
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? 'Editar promoción' : 'Nueva promoción comercial'}
      description={
        editing
          ? 'Actualiza los datos y la presentación de tu campaña.'
          : 'Configura el beneficio y personaliza su presentación.'
      }
      onClose={onClose}
      extraWide
    >
      <form onSubmit={handleSubmit} className="flex min-h-full flex-col">
        <div className="grid flex-1 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)]">
          <div className="space-y-6 p-5 sm:p-6">
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
                <span>{formError}</span>
              </div>
            )}
            <GeneralFields values={values} onChange={change} editing={editing} />
            <DiscountFields values={values} onChange={change} editing={editing} />
            <LimitFields values={values} onChange={change} />
            <ValidityFields values={values} onChange={change} editing={editing} />
          </div>
          <aside
            aria-label="Presentación visual"
            className="border-t border-slate-200/80 bg-[#F4F6F9] p-5 sm:p-6 lg:border-t-0 lg:border-l"
          >
            {/* En escritorio queda a la vista mientras se edita el formulario; si no cabe, se desplaza sola. */}
            <div className="space-y-6 lg:sticky lg:top-6 lg:-mr-3 lg:max-h-[calc(90dvh-14rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-3">
              <PromotionImagePanel image={image} previewFormat={format} onAdjusted={setFormat} />
              <div className="border-t border-slate-200/80" />
              <PromotionPreviewPanel data={preview} format={format} onFormatChange={setFormat} />
            </div>
          </aside>
        </div>
        <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-5 py-4 sm:px-6">
          <p className="text-xs text-subtle">* Campos obligatorios</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={btnSecondary}>
              Cancelar
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar promoción'}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
