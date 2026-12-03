const internalOrigin = "https://pilates.invalid";

export function authReturnPath(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//")) return "/mi-cuenta";
  try {
    const url = new URL(value, internalOrigin);
    if (url.origin === internalOrigin && !url.pathname.startsWith("//"))
      return url.pathname + url.search + url.hash;
  } catch {
    // Un enlace vencido o incompleto vuelve al portal.
  }
  return "/mi-cuenta";
}

export function loginUrl(path: string) {
  return "/ingresar?" + new URLSearchParams({ next: authReturnPath(path) });
}
