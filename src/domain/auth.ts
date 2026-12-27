export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmailAllowed(
  candidateEmail: string | null | undefined,
  allowedEmail: string | null | undefined,
  emailVerified = true,
): boolean {
  if (!emailVerified || !candidateEmail || !allowedEmail) {
    return false;
  }

  const normalizedCandidate = normalizeEmail(candidateEmail);
  const normalizedAllowed = normalizeEmail(allowedEmail);

  if (normalizedCandidate.length === 0 || normalizedAllowed.length === 0) {
    return false;
  }

  return normalizedCandidate === normalizedAllowed;
}

export function sanitizeReturnToPath(
  rawPath: string | null | undefined,
  fallback = '/painel',
): string {
  if (!rawPath) {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }

  // Bloqueia caminhos de autenticacao para evitar loops de redirecionamento
  if (trimmed === '/entrar' || trimmed.startsWith('/entrar?') || trimmed.startsWith('/api/')) {
    return fallback;
  }

  return trimmed;
}
