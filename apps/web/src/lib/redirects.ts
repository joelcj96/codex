export function getSafeRedirectTarget(target: string | null | undefined): string | null {
  if (!target || !target.startsWith('/')) {
    return null;
  }

  if (target.startsWith('//')) {
    return null;
  }

  return target;
}

export function buildRedirectHref(basePath: string, redirectTarget?: string | null): string {
  const safeTarget = getSafeRedirectTarget(redirectTarget);

  if (!safeTarget) {
    return basePath;
  }

  return `${basePath}?redirect=${encodeURIComponent(safeTarget)}`;
}

export function buildLoginHref(redirectTarget?: string | null): string {
  return buildRedirectHref('/login', redirectTarget);
}

export function buildRegisterHref(redirectTarget?: string | null): string {
  return buildRedirectHref('/register', redirectTarget);
}

export function getCurrentRelativeUrl(): string {
  if (typeof window === 'undefined') {
    return '/';
  }

  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function getDefaultAuthenticatedPath(
  role?: string | null,
  options?: { onboardingRequired?: boolean },
): string {
  const normalizedRole = role?.toUpperCase();

  if (normalizedRole === 'ADMIN') {
    return '/admin/dashboard';
  }

  if (normalizedRole === 'INSTRUCTOR') {
    return '/instructor/studio';
  }

  if (normalizedRole === 'EMPLOYER') {
    return '/employer/dashboard';
  }

  return options?.onboardingRequired ? '/onboarding' : '/home';
}