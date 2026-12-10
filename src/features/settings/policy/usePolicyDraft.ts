import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import {
  getActivePolicy,
  getPolicyHistory,
  inputFromForm,
  publishPolicy,
  validatePolicyForm,
  type Policy,
  type PolicyForm,
} from '../../../services/api/policyApi';
import { draftFromPolicy, policyChanges } from './settingsModel';

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'No se pudo completar la operación.';
export function usePolicyDraft() {
  const { showToast } = useApp();
  const [active, setActive] = useState<Policy | null>(null);
  const [original, setOriginal] = useState(() => draftFromPolicy(null));
  const [draft, setDraft] = useState<PolicyForm>(original);
  const [history, setHistory] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [errors, setErrors] = useState<ReturnType<typeof validatePolicyForm>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [conflict, setConflict] = useState<Policy | null>(null);
  const locked = useRef(false);
  const alive = useRef(true);
  const accept = useCallback((policy: Policy | null) => {
    setActive(policy);
    const next = draftFromPolicy(policy);
    setOriginal(next);
    setDraft(next);
    setErrors({});
    setPublishError('');
    setConflict(null);
  }, []);
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const policy = await getActivePolicy();
      if (alive.current) accept(policy);
    } catch (error) {
      if (alive.current) setLoadError(errorMessage(error));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [accept]);
  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const rows = await getPolicyHistory();
      if (alive.current) setHistory(rows);
    } catch (error) {
      if (alive.current) setHistoryError(errorMessage(error));
    } finally {
      if (alive.current) setHistoryLoading(false);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    void load();
    void loadHistory();
    return () => {
      alive.current = false;
    };
  }, [load, loadHistory]);
  const changes = policyChanges(original, draft);
  const validate = (includeReason: boolean) => {
    const found = validatePolicyForm(draft);
    if (!includeReason) delete found.reason;
    setErrors(found);
    return found;
  };
  const publish = async () => {
    if (
      locked.current ||
      !changes.length ||
      Object.keys(validate(true)).length ||
      conflict
    )
      return false;
    locked.current = true;
    setBusy(true);
    setPublishError('');
    try {
      const latest = await getActivePolicy();
      if (latest?.id !== active?.id) {
        if (latest) setConflict(latest);
        setPublishError(
          'La configuración vigente cambió durante tu edición. Tus cambios se conservan; carga la versión vigente antes de volver a publicar.',
        );
        return false;
      }
      // Una única publicación completa; versión y estado proceden de la respuesta real.
      const published = await publishPolicy(inputFromForm(draft));
      if (!alive.current) return true;
      accept(published);
      setHistory((previous) => [
        published,
        ...previous
          .filter((p) => p.id !== published.id)
          .map((p) => ({ ...p, active: false })),
      ]);
      showToast({
        type: 'success',
        title: 'Configuración publicada correctamente',
        message: `La versión ${published.version} se encuentra vigente.`,
      });
      await loadHistory();
      return true;
    } catch (error) {
      if (alive.current) setPublishError(errorMessage(error));
      return false;
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const discard = () => {
    if (busy) return;
    if (conflict) accept(conflict);
    else {
      setDraft({ ...original });
      setErrors({});
      setPublishError('');
    }
  };
  return {
    active,
    original,
    draft,
    setDraft,
    changes,
    history,
    historyLoading,
    historyError,
    loadHistory,
    loading,
    loadError,
    load,
    errors,
    setErrors,
    busy,
    publishError,
    conflict,
    validate,
    publish,
    discard,
  };
}
