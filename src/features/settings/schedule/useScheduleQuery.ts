import { useCallback, useEffect, useRef, useState } from 'react';

// Cada respuesta pertenece a una consulta concreta; una petición anterior nunca puede
// publicar datos sobre los filtros nuevos, ni actualizar un componente desmontado.
export function useScheduleQuery<T>(key: string, query: () => Promise<T[]>) {
  const version = useRef(0);
  const activeKey = useRef(key);
  const mounted = useRef(false);
  activeKey.current = key;
  const [state, setState] = useState<{
    key: string;
    rows: T[];
    loading: boolean;
    error: string;
  }>({
    key: '',
    rows: [],
    loading: true,
    error: '',
  });
  const reload = useCallback(async () => {
    if (!mounted.current || activeKey.current !== key) return undefined;
    const request = ++version.current;
    const isCurrent = () =>
      mounted.current &&
      activeKey.current === key &&
      request === version.current;
    // Una actualización del mismo contexto conserva el calendario y su foco mientras consulta.
    setState((previous) =>
      previous.key === key && !previous.error
        ? previous
        : { key, rows: [], loading: true, error: '' },
    );
    try {
      const rows = await query();
      if (isCurrent()) setState({ key, rows, loading: false, error: '' });
      return isCurrent() ? rows : undefined;
    } catch (error) {
      if (isCurrent())
        setState({
          key,
          rows: [],
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : 'No se pudo consultar el servidor.',
        });
      return undefined;
    }
  }, [key, query]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      version.current++;
    };
  }, [reload]);
  return {
    rows: state.key === key ? state.rows : [],
    loading: state.key !== key || state.loading,
    error: state.key === key ? state.error : '',
    reload,
  };
}
