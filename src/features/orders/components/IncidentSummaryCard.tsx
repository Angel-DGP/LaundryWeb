import { useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  INCIDENT_SEVERITY_LABEL,
  INCIDENT_STATUS_LABEL,
  incidentTypeLabel,
  isIncidentActive,
  type ServerIncident,
} from '../../../services/api/incidentsApi';
import { incidentsHref } from '../../../services/operationsLinks';
import { IncidentPhotosSection } from '../../incidents/IncidentPhotosSection';

export function IncidentSummaryCard({
  incident: inc,
}: {
  incident: ServerIncident;
}) {
  const active = isIncidentActive(inc);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const photos = inc.photos?.length ?? 0;
  return (
    <article
      className={`rounded-xl border p-3.5 text-sm ${active ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200 bg-white'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-center gap-2 font-medium text-ink">
          {active ? (
            <AlertCircle
              size={15}
              className="shrink-0 text-amber-700"
              aria-hidden
            />
          ) : (
            <CheckCircle2
              size={15}
              className="shrink-0 text-emerald-700"
              aria-hidden
            />
          )}
          {incidentTypeLabel(inc.type)}
        </h3>
        <span
          className={`text-xs ${active ? 'text-amber-800' : 'text-subtle'}`}
        >
          {INCIDENT_STATUS_LABEL[inc.status]}
        </span>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
        {inc.description}
      </p>
      <p
        className={`mt-2 text-xs ${active && ['HIGH', 'CRITICAL'].includes(inc.severity) ? 'font-semibold text-rose-700' : 'text-subtle'}`}
      >
        Severidad: {INCIDENT_SEVERITY_LABEL[inc.severity]}
        {active && inc.previousStatus ? ' · Solicitud retenida' : ''}
      </p>
      {inc.resolution && (
        <div className="mt-3 border-t border-slate-100 pt-2">
          <p className="text-xs font-medium text-subtle">Resolución</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
            {inc.resolution}
          </p>
        </div>
      )}
      {(photos > 0 || !!inc.evidenceRefs?.length) && (
        <details
          className="mt-3"
          onToggle={(e) => setEvidenceOpen(e.currentTarget.open)}
        >
          <summary className="cursor-pointer text-xs font-medium text-primary">
            Evidencias ({photos + (inc.evidenceRefs?.length ?? 0)})
          </summary>
          {evidenceOpen && (
            <div className="mt-3">
              {photos > 0 && (
                <IncidentPhotosSection
                  incident={inc}
                  canUpload={false}
                  onPhotoUploaded={() => {}}
                />
              )}
              {inc.evidenceRefs?.map((ref, i) => (
                <p
                  key={`${i}:${ref}`}
                  className="mt-2 break-all text-xs text-subtle"
                >
                  {ref}
                </p>
              ))}
            </div>
          )}
        </details>
      )}
      <Link
        to={incidentsHref(inc.orderId)}
        className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
      >
        Ver detalle en Incidencias
      </Link>
    </article>
  );
}
