type Guard = (action: () => void) => void;
let guard: Guard | null = null;
let historyGuard: ((event: PopStateEvent) => void) | null = null;

// Se instala al cargar la aplicación, antes del listener de BrowserRouter. Un listener
// añadido desde el efecto de la página llegaría después de la actualización del router.
const handlePop = (event: PopStateEvent) => historyGuard?.(event);
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', handlePop, true);
  import.meta.hot?.dispose(() => window.removeEventListener('popstate', handlePop, true));
}
export function registerHistoryGuard(next: (event: PopStateEvent) => void) {
  historyGuard = next;
  return () => { if (historyGuard === next) historyGuard = null; };
}

// Registro efímero: permite proteger acciones que cierran sesión antes de navegar.
export function registerNavigationGuard(next: Guard) {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}
export function requestGuardedNavigation(action: () => void) {
  if (guard) guard(action);
  else action();
}
