import React, { useEffect, useState } from 'react';
import { ImagePlus, ZoomIn } from 'lucide-react';
import {
  fetchIncidentPhotoUrl,
  uploadIncidentPhoto,
  type ServerIncident,
} from '../../services/api/incidentsApi';
import { useApp } from '../../context/AppContext';

interface IncidentPhotosSectionProps {
  incident: ServerIncident;
  canUpload: boolean;
  onPhotoUploaded: (updatedIncident: ServerIncident) => void;
}

export const IncidentPhotosSection: React.FC<IncidentPhotosSectionProps> = ({
  incident,
  canUpload,
  onPhotoUploaded,
}) => {
  const { showToast } = useApp();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const photos = incident.photos ?? [];

  useEffect(() => {
    let alive = true;
    const createdUrls: string[] = [];

    if (photos.length === 0) {
      setUrls({});
      return;
    }

    void Promise.all(
      photos.map(async (photo) => {
        try {
          const url = await fetchIncidentPhotoUrl(incident.id, photo.id);
          createdUrls.push(url);
          return [photo.id, url] as const;
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (!alive) {
        for (const u of createdUrls) URL.revokeObjectURL(u);
        return;
      }
      const next: Record<string, string> = {};
      for (const entry of entries) {
        if (entry) next[entry[0]] = entry[1];
      }
      setUrls(next);
    });

    return () => {
      alive = false;
      for (const u of createdUrls) URL.revokeObjectURL(u);
    };
  }, [incident.id, photos.length]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const added = [];
      for (const file of Array.from(files)) {
        added.push(await uploadIncidentPhoto(incident.id, file));
      }
      onPhotoUploaded({
        ...incident,
        photos: [...photos, ...added],
      });
      showToast({
        type: 'success',
        title: 'Fotos agregadas',
        message: `Se subieron ${added.length} foto(s) a la incidencia.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'No se pudo subir la foto',
        message: err instanceof Error ? err.message : 'Intenta de nuevo.',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-slate-900">
          Fotos de evidencia ({photos.length})
        </h4>
        {canUpload && photos.length < 10 && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <ImagePlus className="h-3.5 w-3.5 text-sky-700" />
            {uploading ? 'Subiendo...' : 'Subir fotos'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploading}
              className="hidden"
              onChange={(e) => {
                void handleUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>

      {photos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-500">
          Aún no se han adjuntado fotos a esta incidencia.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p) => {
            const src = urls[p.id];
            return (
              <div
                key={p.id}
                className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
              >
                {src ? (
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(src)}
                    className="block w-full cursor-pointer"
                  >
                    <img
                      src={src}
                      alt="Evidencia de incidencia"
                      className="h-32 w-full object-cover transition-transform group-hover:scale-105"
                    />
                    <span className="absolute right-2 bottom-2 rounded-full bg-slate-900/70 p-1 text-white">
                      <ZoomIn className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ) : (
                  <div className="flex h-32 items-center justify-center text-xs text-slate-400">
                    Cargando...
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
        >
          <img
            src={lightboxUrl}
            alt="Vista ampliada de incidencia"
            className="max-h-[88vh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </section>
  );
};
