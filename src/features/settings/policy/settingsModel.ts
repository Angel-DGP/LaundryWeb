import {
  formFromPolicy,
  NUMBER_FIELDS,
  FLAG_FIELDS,
  type FlagField,
  type NumberField,
  type Policy,
  type PolicyForm,
} from '../../../services/api/policyApi';

export type CategoryId =
  | 'general'
  | 'pricing'
  | 'cancellations'
  | 'logistics'
  | 'wallet'
  | 'verification';
export type SettingsCategory = CategoryId | 'history';
export type Parameter = NumberField | FlagField | 'timezone';
export type FieldSpec = {
  key: Parameter;
  label: string;
  kind: 'money' | 'percent' | 'minutes' | 'number' | 'toggle' | 'timezone';
  description?: string;
  unit?: string;
  hidden?: boolean;
};
export type SettingsGroup = {
  title: string;
  description?: string;
  fields: FieldSpec[];
  rows?: boolean;
};
export const CATEGORIES: {
  id: CategoryId;
  label: string;
  description: string;
  groups: SettingsGroup[];
}[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Administra las preferencias generales del sistema.',
    groups: [
      {
        title: 'Configuración regional',
        description:
          'Preferencias utilizadas en la gestión de fechas y horarios.',
        fields: [
          {
            key: 'timezone',
            label: 'Zona horaria',
            kind: 'timezone',
            description:
              'Conserva un identificador de zona horaria válido, como America/Guayaquil.',
          },
        ],
      },
    ],
  },
  {
    id: 'pricing',
    label: 'Precios y tarifas',
    description:
      'Define los impuestos y valores económicos aplicados a las solicitudes.',
    groups: [
      {
        title: 'Impuestos',
        fields: [
          { key: 'taxRate', label: 'IVA (%)', kind: 'percent', unit: '%' },
          {
            key: 'taxIncluded',
            label: 'Los precios ya incluyen IVA',
            kind: 'toggle',
            description:
              'Indica si los precios configurados incluyen el impuesto. El cambio se aplica al publicar.',
          },
        ],
      },
      {
        title: 'Tarifas del servicio',
        description: 'Importes expresados en dólares estadounidenses (USD).',
        fields: [
          { key: 'pickupFee', label: 'Cargo de recogida', kind: 'money' },
          {
            key: 'deliveryFee',
            label: 'Cargo de entrega a domicilio',
            kind: 'money',
          },
          {
            key: 'minimumOrderAmount',
            label: 'Monto mínimo de la solicitud',
            kind: 'money',
            description: 'Puede quedar sin configurar.',
          },
          {
            key: 'pricePerPound',
            label: 'Precio por libra de la política',
            kind: 'number',
            unit: 'USD / lb',
            hidden: true,
          },
        ],
      },
    ],
  },
  {
    id: 'cancellations',
    label: 'Cambios y cancelaciones',
    description:
      'Administra los plazos, penalizaciones y restricciones de las solicitudes.',
    groups: [
      {
        title: 'Plazos de modificación',
        fields: [
          {
            key: 'cutoffMinutes',
            label: 'Anticipación para cambios y cancelaciones',
            kind: 'minutes',
            unit: 'minutos',
          },
          {
            key: 'requireRescheduleExpiredSlots',
            label: 'Exigir reprogramación de franjas vencidas',
            kind: 'toggle',
            description: 'Impide asignar o iniciar un servicio con horarios vencidos. Permite confirmar el pago y sustituir la franja vencida, conservando el pago recibido.',
          },
        ],
      },
      {
        title: 'Penalizaciones',
        rows: true,
        fields: [
          {
            key: 'lateCancellationFee',
            label: 'Cargo por cancelación tardía',
            kind: 'money',
            description: 'Cargo por cancelación fuera del plazo configurado.',
          },
          {
            key: 'noShowFee',
            label: 'Cargo por ausencia del cliente',
            kind: 'money',
            description: 'Cargo asociado a la ausencia del cliente.',
          },
          {
            key: 'failedPickupFee',
            label: 'Cargo por recogida fallida',
            kind: 'money',
            description: 'Cargo asociado a una recogida fallida.',
          },
        ],
      },
      {
        title: 'Restricciones operativas',
        fields: [
          {
            key: 'blockNewOrdersOnCharges',
            label: 'Bloquear nuevas solicitudes si hay cargos pendientes',
            kind: 'toggle',
            description:
              'Impide crear solicitudes mientras el cliente tenga cargos pendientes.',
          },
          {
            key: 'requireStorePickupSlot',
            label: 'Exigir franja de retiro en sede al crear la solicitud',
            kind: 'toggle',
            description:
              'Solicita el horario de retiro en sede al crear la solicitud.',
          },
        ],
      },
    ],
  },
  {
    id: 'logistics',
    label: 'Logística y custodia',
    description:
      'Administra la capacidad operativa y la seguridad de las entregas.',
    groups: [
      {
        title: 'Capacidad operativa',
        fields: [
          {
            key: 'enforceDriverLimit',
            label: 'Aplicar el límite de carga del chofer',
            kind: 'toggle',
            description:
              'Exige el máximo de solicitudes configurado para el chofer.',
          },
          {
            key: 'driverLimit',
            label: 'Límite de carga por chofer',
            kind: 'number',
            unit: 'solicitudes',
          },
        ],
      },
      {
        title: 'Gestión de recorridos',
        fields: [
          {
            key: 'driverMayReorder',
            label: 'Permitir al chofer reordenar sus paradas pendientes',
            kind: 'toggle',
            description:
              'Habilita la reorganización de las paradas pendientes según las restricciones vigentes.',
          },
        ],
      },
      {
        title: 'Seguridad y código de entrega',
        description:
          'Parámetros utilizados durante la validación de la entrega.',
        fields: [
          {
            key: 'handoffMaxAttempts',
            label: 'Intentos máximos del código de entrega',
            kind: 'number',
            unit: 'intentos',
          },
          {
            key: 'handoffTtlMinutes',
            label: 'Vigencia del código de entrega',
            kind: 'minutes',
            unit: 'minutos',
          },
        ],
      },
    ],
  },
  {
    id: 'wallet',
    label: 'Billetera y fidelización',
    description:
      'Define los límites de recarga y los parámetros del programa de fidelización.',
    groups: [
      {
        title: 'Límites de recarga',
        fields: [
          {
            key: 'walletTopUpMin',
            label: 'Recarga mínima de billetera',
            kind: 'money',
          },
          {
            key: 'walletTopUpMax',
            label: 'Recarga máxima de billetera',
            kind: 'money',
          },
        ],
      },
      {
        title: 'Programa de fidelización',
        fields: [
          {
            key: 'pointsPerCurrencyUnit',
            label: 'Puntos a acumular',
            kind: 'number',
            unit: 'puntos',
            description:
              'Tasa utilizada al completar solicitudes según la política que les corresponde.',
          },
          {
            key: 'pointsCurrencyAmount',
            label: 'Por cada importe de',
            kind: 'money',
            description: 'Importe en dólares al que corresponde la cantidad de puntos configurada.',
          },
        ],
      },
    ],
  },
  {
    id: 'verification',
    label: 'Clientes y verificación',
    description:
      'Administra los parámetros de validación de identidad de los clientes.',
    groups: [
      {
        title: 'Verificación de identidad',
        fields: [
          {
            key: 'kycMaxResubmissions',
            label: 'Reenvíos de verificación de identidad tras un rechazo',
            kind: 'number',
            unit: 'reenvíos',
            description:
              'Reenvíos permitidos después de un rechazo, además del primer envío.',
          },
        ],
      },
    ],
  },
];
export const ALL_FIELDS = CATEGORIES.flatMap((c) =>
  c.groups.flatMap((g) =>
    g.fields.map((field) => ({ ...field, category: c.id })),
  ),
);
export const fieldCategory = (key: Parameter) =>
  ALL_FIELDS.find((f) => f.key === key)!.category;
export type PolicyChange = {
  field: (typeof ALL_FIELDS)[number];
  before: string | boolean | null;
  after: string | boolean | null;
};
const normalized = (value: string | boolean | null, key: Parameter) => {
  if (typeof value !== 'string') return value;
  const raw = value.trim();
  if (key === 'timezone') return raw;
  if (!raw) return null;
  return Number.isFinite(Number(raw)) ? Number(raw) : raw;
};
export function policyChanges(
  original: PolicyForm,
  draft: PolicyForm,
): PolicyChange[] {
  return ALL_FIELDS.filter(
    (f) =>
      normalized(original[f.key], f.key) !== normalized(draft[f.key], f.key),
  ).map((field) => ({
    field,
    before: original[field.key],
    after: draft[field.key],
  }));
}
export function draftFromPolicy(policy: Policy | null): PolicyForm {
  const form = formFromPolicy(policy);
  for (const f of ALL_FIELDS)
    if (f.kind === 'money' && form[f.key] !== '') {
      form[f.key as NumberField] = Number(form[f.key]).toFixed(2);
    }
  return form;
}
export function durationLabel(raw: string) {
  if (raw.trim() === '' || !Number.isInteger(Number(raw)) || Number(raw) < 0)
    return '';
  const n = Number(raw),
    h = Math.floor(n / 60),
    m = n % 60;
  return [
    h ? `${h} ${h === 1 ? 'hora' : 'horas'}` : '',
    m || !h ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : '',
  ]
    .filter(Boolean)
    .join(' y ');
}
// Referencia visual: floor(total x puntos / importe). Ambos parámetros admiten
// hasta 2 decimales; se usan enteros para representar esa relación.
export const LOYALTY_EXAMPLE_AMOUNT = 20;
export function loyaltyExample(raw: string, rawAmount: string) {
  const text = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  const base = rawAmount.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(base)) return null;
  const baseCents = Math.round(Number(base) * 100);
  if (cents <= 0 || baseCents <= 0) return null;
  return {
    amount: LOYALTY_EXAMPLE_AMOUNT,
    points: Math.floor((LOYALTY_EXAMPLE_AMOUNT * cents) / baseCents),
  };
}
export function displayValue(
  spec: FieldSpec,
  value: string | boolean | number | null | undefined,
) {
  if (value === null || value === undefined || value === '')
    return 'Sin configurar';
  if (typeof value === 'boolean') return value ? 'Activado' : 'Desactivado';
  if (spec.kind === 'timezone') return String(value);
  if (!Number.isFinite(Number(value))) return String(value);
  const n = Number(value);
  if (spec.kind === 'money')
    return new Intl.NumberFormat('es-EC', {
      style: 'currency',
      currency: 'USD',
    }).format(n);
  return `${n}${spec.unit ? ` ${spec.unit}` : ''}`;
}
export function policyDate(iso: string, timezone: string) {
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}
export const POLICY_PARAMETERS: Parameter[] = [
  'timezone',
  ...NUMBER_FIELDS,
  ...FLAG_FIELDS,
];
