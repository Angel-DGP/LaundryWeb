import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, Tag, X } from 'lucide-react';
import { clampCrop, visibleFraction, type CropState } from './imageCrop';
import {
  APP,
  PROMOTION_FORMATS,
  promoBenefit,
  promoConditions,
  promoDescription,
  promoMainCondition,
  promoRestrictions,
  promoValidity,
  type PromotionFormat,
  type PromotionPreviewData,
} from './promotionPresentation';

// Reproducción web de los tres componentes de LaundryApp, con sus medidas en puntos (1 pt = 1 px).
// Es solo una representación: las "acciones" son elementos sin comportamiento (no hay botones que
// puedan enviar el formulario ni ejecutar operaciones).

const FONT =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const text = (
  fontSize: number,
  lineHeight: number,
  fontWeight: CSSProperties['fontWeight'],
  color: string,
  extra?: CSSProperties,
): CSSProperties => ({ fontSize, lineHeight: `${lineHeight}px`, fontWeight, color, margin: 0, ...extra });

const clamp = (lines: number): CSSProperties => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
});

/** Placeholder discreto para datos aún vacíos. */
const Pending = ({ children }: { children: ReactNode }) => (
  <span style={{ color: '#A0AEC0' }}>{children}</span>
);

/**
 * Imagen con el encuadre de su formato. Sin encuadre se ajusta tipo cover, centrada (lo mismo que
 * zoom 1 en el centro). Sin imagen, el mismo respaldo de la app.
 */
function AppImage({
  url,
  crop,
  style,
  iconSize = 28,
}: {
  url: string | null;
  crop?: CropState;
  style: CSSProperties;
  iconSize?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => setNatural(null), [url]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Solo importa la proporción del marco: no cambia con el zoom de la vista ampliada.
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setAspect(width / height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  let placement: CSSProperties = { inset: 0, width: '100%', height: '100%', objectFit: 'cover' };
  if (crop && natural && aspect) {
    const c = clampCrop(crop, natural, aspect);
    const { w, h } = visibleFraction(natural, aspect, c.zoom);
    placement = {
      width: `${100 / w}%`,
      height: `${100 / h}%`,
      left: `${50 - (c.cx * 100) / w}%`,
      top: `${50 - (c.cy * 100) / h}%`,
      maxWidth: 'none',
    };
  }

  return (
    <div
      ref={box}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: APP.soft,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      {url ? (
        <img
          src={url}
          alt=""
          onLoad={(e) => setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          style={{ position: 'absolute', ...placement }}
        />
      ) : (
        <Tag size={iconSize} color={APP.primary} strokeWidth={1.75} />
      )}
    </div>
  );
}

/** Botón principal de la app (ui.action): solo apariencia. */
function AppButton({ label, icon, style }: { label: string; icon?: boolean; style?: CSSProperties }) {
  return (
    <div
      style={{
        background: APP.primary,
        borderRadius: 12,
        padding: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        ...style,
      }}
    >
      {icon && <ArrowRight size={19} color="#FFFFFF" />}
      <span style={text(15, 22, 700, '#FFFFFF', { textAlign: 'center', ...(style?.fontSize ? { fontSize: style.fontSize } : null) })}>
        {label}
      </span>
    </div>
  );
}

const Name = ({ p, style }: { p: PromotionPreviewData; style: CSSProperties }) => (
  <p style={style}>{p.name.trim() || <Pending>Nombre de la campaña</Pending>}</p>
);

const Code = ({ p }: { p: PromotionPreviewData }) => <>{p.code.trim() || <Pending>CÓDIGO</Pending>}</>;

/** Banner del Home (PromotionBanner). */
export function BannerPreview({ p }: { p: PromotionPreviewData }) {
  const condition = promoMainCondition(p);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'stretch',
        minHeight: 148,
        borderRadius: 16,
        border: `1px solid ${APP.border}`,
        background: '#FFFFFF',
        overflow: 'hidden',
      }}
    >
      <div style={{ flex: 58, minWidth: 0, padding: 16, display: 'flex', flexDirection: 'column', gap: 4, justifyContent: 'center' }}>
        <Name p={p} style={text(14, 19, 600, APP.text, clamp(2))} />
        <p style={text(22, 28, 800, APP.primary, { letterSpacing: -0.2, ...clamp(2) })}>{promoBenefit(p)}</p>
        {condition && <p style={text(13, 18, 400, APP.muted, clamp(2))}>{condition}</p>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 6 }}>
          <span style={text(14, 20, 700, APP.primary)}>Ver promoción</span>
          <ArrowRight size={14} color={APP.primary} />
        </div>
      </div>
      <AppImage url={p.imageUrl} crop={p.imageCrops.banner} style={{ flex: 42, minHeight: 148 }} />
    </div>
  );
}

/** Tarjeta de Beneficios (PromotionCard). */
export function CardPreview({ p }: { p: PromotionPreviewData }) {
  const condition = promoMainCondition(p);
  const restrictions = promoRestrictions(p);
  return (
    <div style={{ borderRadius: 16, border: `1px solid ${APP.border}`, background: '#FFFFFF', overflow: 'hidden' }}>
      <AppImage url={p.imageUrl} crop={p.imageCrops.card} style={{ height: 140 }} iconSize={32} />
      <div style={{ padding: '14px 16px 0', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Name p={p} style={text(14, 20, 600, APP.text)} />
        <p style={text(24, 31, 800, APP.primary, { letterSpacing: -0.2 })}>{promoBenefit(p)}</p>
        {condition && <p style={text(14, 20, 400, APP.text)}>{condition}</p>}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6, minHeight: 32 }}>
          <span style={text(13, 18, 400, APP.muted, { flex: 1 })}>{promoValidity(p) ?? ''}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <span style={text(13, 18, 700, APP.primary)}>Ver detalle</span>
            <ChevronRight size={14} color={APP.primary} />
          </span>
        </div>
      </div>
      <div style={{ margin: '8px 16px 0', padding: '12px 0 14px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${APP.divider}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span style={text(12, 16, 400, APP.muted)}>Cupón</span>
            <span style={text(15, 21, 700, APP.text, { letterSpacing: 0.8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' })}>
              <Code p={p} />
            </span>
          </div>
          <AppButton label="Usar promoción" style={{ minHeight: 44, paddingLeft: 16, paddingRight: 16, fontSize: 14 }} />
        </div>
        {restrictions.length > 0 && <p style={text(12, 18, 400, APP.muted)}>{restrictions.join(' · ')}</p>}
      </div>
    </div>
  );
}

/** Contenido del panel de detalle (PromotionDetailsSheet dentro del BottomSheet de la app). */
export function DetailPreview({ p, maxBodyHeight }: { p: PromotionPreviewData; maxBodyHeight?: number }) {
  const conditions = promoConditions(p);
  return (
    <div
      style={{
        background: '#FFFFFF',
        borderRadius: '24px 24px 0 0',
        border: `1px solid ${APP.border}`,
        borderBottom: 'none',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 40, height: 4, borderRadius: 999, background: APP.border }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', padding: '0 20px 8px' }}>
        <p style={text(17, 24, 700, APP.text, { flex: 1 })}>Detalle de promoción</p>
        <div style={{ width: 48, minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <X size={24} color={APP.text} />
        </div>
      </div>
      <div
        data-preview-scroll
        // Con alto limitado se desplaza; el foco permite hacerlo con el teclado.
        tabIndex={maxBodyHeight ? 0 : undefined}
        aria-label={maxBodyHeight ? 'Contenido del detalle' : undefined}
        style={{
          padding: '0 20px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          overflowY: 'auto',
          maxHeight: maxBodyHeight,
        }}
      >
        <AppImage url={p.imageUrl} crop={p.imageCrops.detail} style={{ height: 160, borderRadius: 14, flexShrink: 0 }} iconSize={36} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Name p={p} style={text(15, 21, 600, APP.text)} />
          <p style={text(24, 31, 800, APP.primary)}>{promoBenefit(p)}</p>
        </div>
        <p style={text(14, 21, 400, APP.text, { whiteSpace: 'pre-line', overflowWrap: 'anywhere' })}>
          {promoDescription(p)}
        </p>
        {conditions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 12, borderTop: `1px solid ${APP.divider}` }}>
            <p style={text(14, 20, 700, APP.text)}>Condiciones</p>
            {conditions.map((line) => (
              <div key={line} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <span style={{ width: 5, height: 5, borderRadius: 3, marginTop: 8, background: APP.muted, flexShrink: 0 }} />
                <span style={text(13, 20, 400, APP.muted, { flex: 1 })}>{line}</span>
              </div>
            ))}
          </div>
        )}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 14px',
            borderRadius: 12,
            border: `1px dashed ${APP.border}`,
            background: APP.background,
          }}
        >
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={text(12, 16, 400, APP.muted)}>Código</span>
            <span style={text(16, 22, 700, APP.text, { letterSpacing: 1, overflowWrap: 'anywhere' })}>
              <Code p={p} />
            </span>
          </div>
          <span style={{ ...text(14, 20, 700, APP.primary), padding: '0 12px' }}>Copiar</span>
        </div>
      </div>
      <div style={{ padding: 20, borderTop: `1px solid ${APP.divider}` }}>
        <AppButton label="Usar promoción" icon style={{ minHeight: 48 }} />
      </div>
    </div>
  );
}

/** Variante elegida, con el ancho de un teléfono y sin estirarse en pantallas anchas. */
export function PromotionPreview({
  format,
  data,
  maxBodyHeight,
}: {
  format: PromotionFormat;
  data: PromotionPreviewData;
  maxBodyHeight?: number;
}) {
  return (
    <div
      role="group"
      aria-label={`Vista previa del formato ${PROMOTION_FORMATS[format].label} (solo representación)`}
      data-format={format}
      style={{
        width: '100%',
        maxWidth: PROMOTION_FORMATS[format].width,
        fontFamily: FONT,
        textAlign: 'left',
        WebkitFontSmoothing: 'antialiased',
      }}
    >
      {format === 'banner' && <BannerPreview p={data} />}
      {format === 'card' && <CardPreview p={data} />}
      {format === 'detail' && <DetailPreview p={data} maxBodyHeight={maxBodyHeight} />}
    </div>
  );
}
