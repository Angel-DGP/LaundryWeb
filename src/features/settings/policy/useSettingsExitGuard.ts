import { useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_NavigationContext, useLocation } from 'react-router-dom';
import { registerNavigationGuard, registerHistoryGuard } from '../../../shared/navigation/pendingNavigation';

// BrowserRouter no admite useBlocker. Intercepta su Navigator durante esta pantalla,
// restaura sus métodos al salir y conserva el índice de historial del propio router.
export function useSettingsExitGuard(dirty: boolean, busy: boolean) {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const location = useLocation();
  const protectedPath = useRef(location.pathname);
  const latest = useRef({ dirty, busy, pathname: location.pathname });
  latest.current = { dirty, busy, pathname: protectedPath.current };
  const [pending, setPending] = useState(false);
  const action = useRef<(() => void) | null>(null);
  const allow = useRef(false);
  const bypassPop = useRef(false);
  const index = useRef<number | undefined>(window.history.state?.idx);
  useEffect(() => {
    if (location.pathname === protectedPath.current) index.current = window.history.state?.idx;
  }, [location.key, location.pathname]);
  useEffect(() => {
    const request = (run: () => void) => {
      if (allow.current) {
        run();
        return;
      }
      if (latest.current.busy) return;
      if (!latest.current.dirty) {
        run();
        return;
      }
      action.current = run;
      setPending(true);
    };
    const unregister = registerNavigationGuard(request);
    const originalPush = navigator.push;
    const originalReplace = navigator.replace;
    const originalGo = navigator.go;
    const wrap =
      (method: typeof navigator.push): typeof navigator.push =>
      (...args) => {
        const href = navigator.createHref(args[0]);
        if (
          new URL(href, window.location.href).pathname ===
          latest.current.pathname
        )
          method(...args);
        else request(() => method(...args));
      };
    const push = wrap(originalPush),
      replace = wrap(originalReplace);
    const go: typeof navigator.go = (delta) =>
      request(() => {
        bypassPop.current = true;
        originalGo(delta);
      });
    navigator.push = push;
    navigator.replace = replace;
    navigator.go = go;
    let restoring = false;
    const pop = (event: PopStateEvent) => {
      if (restoring) {
        restoring = false;
        event.stopImmediatePropagation();
        return;
      }
      if (bypassPop.current) {
        bypassPop.current = false;
        index.current = event.state?.idx;
        return;
      }
      const next = event.state?.idx as number | undefined;
      const previous = index.current;
      if (
        (latest.current.dirty || latest.current.busy) &&
        next !== undefined &&
        previous !== undefined &&
        next !== previous
      ) {
        event.stopImmediatePropagation();
        restoring = true;
        window.history.go(previous - next);
        request(() => {
          bypassPop.current = true;
          window.history.go(next - previous);
        });
      } else index.current = next;
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (
        (latest.current.dirty || latest.current.busy) &&
        !allow.current &&
        !bypassPop.current
      ) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const unregisterHistory = registerHistoryGuard(pop);
    window.addEventListener('beforeunload', unload);
    return () => {
      unregister();
      if (navigator.push === push) navigator.push = originalPush;
      if (navigator.replace === replace) navigator.replace = originalReplace;
      if (navigator.go === go) navigator.go = originalGo;
      unregisterHistory();
      window.removeEventListener('beforeunload', unload);
    };
  }, [navigator]);
  return {
    pending,
    stay: () => {
      action.current = null;
      setPending(false);
    },
    leave: () => {
      const run = action.current;
      action.current = null;
      setPending(false);
      allow.current = true;
      try {
        run?.();
      } catch (error) {
        allow.current = false;
        throw error;
      }
    },
  };
}
