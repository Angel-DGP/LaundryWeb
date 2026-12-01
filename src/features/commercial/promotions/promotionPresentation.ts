// Textos y medidas de las promociones tal como las presenta LaundryApp. La fuente de verdad es la
// app (LaundryApp/src/features/promotions): model/promotionPresentation.ts para los textos y
// ui/PromotionCarousel.tsx, ui/PromotionCard.tsx y ui/PromotionDetailsSheet.tsx para las medidas.
// Si cambian allí, actualizar aquí: la vista previa debe mostrar lo mismo que verá el cliente.

import type { DiscountType } from '../../../types';
import type { ImageCrops } from './imageCrop';

/** Datos del formulario que la app muestra al cliente. */
export interface PromotionPreviewData {
  name: string;
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount: number;
  endDate: string;
  maxUsesPerCustomer: number;
  firstOrderOnly: boolean;
  isPersonal?: boolean;
  imageUrl: string | null;
  /** Encuadre de la imagen en cada formato. */
  imageCrops: ImageCrops;
}

const MONTHS = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.'];

/** Igual que `money` de la app: "$20.00". */
export const appMoney = (n: number) => `$${(Number.isFinite(n) ? n : 0).toFixed(2)}`;

/** "2026-12-31" -> "31 dic. 2026". */
export function formatPromoDate(day?: string | null): string | null {
  const match = day ? /^(\d{4})-(\d{2})-(\d{2})/.exec(day) : null;
  if (!match) return null;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : null;
}

export function promoBenefit(p: PromotionPreviewData): string {
  const value = Number.isFinite(p.discountValue) ? p.discountValue : 0;
  if (value <= 0) return 'Descuento especial';
  return p.discountType === 'PERCENTAGE'
    ? `${value}% de descuento`
    : `${appMoney(value)} de descuento`;
}

export function promoMainCondition(p: PromotionPreviewData): string | null {
  return p.minOrderAmount > 0 ? `En pedidos desde ${appMoney(p.minOrderAmount)}` : null;
}

export function promoValidity(p: PromotionPreviewData): string | null {
  const date = formatPromoDate(p.endDate);
  return date ? `Válido hasta el ${date}` : null;
}

export function promoRestrictions(p: PromotionPreviewData): string[] {
  const out: string[] = [];
  if (p.isPersonal) out.push('Cupón personal');
  if (p.firstOrderOnly) out.push('Solo en tu primera solicitud');
  if (p.maxUsesPerCustomer === 1) out.push('Un uso por cliente');
  else if (p.maxUsesPerCustomer > 1) out.push(`Hasta ${p.maxUsesPerCustomer} usos por cliente`);
  return out;
}

export function promoConditions(p: PromotionPreviewData): string[] {
  const minimum = p.minOrderAmount > 0 ? `Pedido mínimo de ${appMoney(p.minOrderAmount)}` : null;
  return [minimum, promoValidity(p), ...promoRestrictions(p)].filter(
    (line): line is string => Boolean(line),
  );
}

/** La web guarda la descripción o, si está vacía, el nombre; la app muestra lo guardado. */
export function promoDescription(p: PromotionPreviewData): string {
  return p.description.trim() || p.name.trim() || 'Promoción especial Laundry';
}

// ---- Formatos

export type PromotionFormat = 'banner' | 'card' | 'detail';

/**
 * Medidas de cada formato en un teléfono de 412 px de ancho (referencia de las pruebas de la
 * app). La imagen siempre se ajusta tipo `cover`, centrada.
 */
export const PROMOTION_FORMATS: Record<
  PromotionFormat,
  { label: string; width: number; imageAspect: number; note: string }
> = {
  // Banner del Home: 42 % del ancho (380 px) y al menos 148 px de alto; crece con el texto.
  banner: {
    label: 'Banner',
    width: 380,
    imageAspect: 159 / 148,
    note: 'Inicio de la app. La imagen ocupa el lado derecho, casi cuadrada.',
  },
  // Tarjeta de Beneficios: 140 px de alto a todo el ancho de la tarjeta.
  card: {
    label: 'Promoción',
    width: 380,
    imageAspect: 378 / 140,
    note: 'Beneficios. Imagen panorámica de 140 px de alto.',
  },
  // Detalle: 160 px de alto dentro del panel, con 20 px de margen a cada lado.
  detail: {
    label: 'Detalle',
    width: 412,
    imageAspect: 372 / 160,
    note: 'Detalle de la promoción. Imagen de 160 px de alto.',
  },
};

export const FORMAT_ORDER: PromotionFormat[] = ['banner', 'card', 'detail'];

/** Colores y radios de LaundryApp (design-system/classic.ts). */
export const APP = {
  primary: '#143F73',
  text: '#1F2937',
  muted: '#6B7280',
  border: '#D6DFEA',
  divider: '#EEF1F4',
  soft: '#E8EEF5',
  background: '#F7F9FC',
} as const;
