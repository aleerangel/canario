import { useState } from 'react';
import { Button, Card, OfflineStatusBanner } from '@web/components/ui';
import { getGoogleLoginUrl } from '@web/lib/api-client';
import { useNetworkStatus } from '@web/offline/network-status';

export interface LoginPageProps {
  errorCode?: string;
  returnTo?: string;
  onRedirect?: (url: string) => void;
}

interface LoginErrorCopy {
  title: string;
  description: string;
}

function getLoginErrorCopy(errorCode?: string): LoginErrorCopy | null {
  if (!errorCode) {
    return null;
  }

  switch (errorCode) {
    case 'FORBIDDEN_USER':
      return {
        title: 'Acesso não autorizado',
        description:
          'Esta conta Google não está liberada para acessar o Canário. Nenhum dado foi alterado. Tente novamente com a conta autorizada.',
      };
    case 'UNAUTHORIZED':
      return {
        title: 'Não foi possível concluir o acesso',
        description:
          'A autenticação Google expirou ou foi cancelada. Tente novamente para entrar com segurança.',
      };
    default:
      return {
        title: 'Falha ao conectar com o Google',
        description:
          'Ocorreu um erro inesperado ao iniciar a sessão. Nenhum saldo foi alterado. Tente novamente.',
      };
  }
}

function GoogleMarkIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        className="text-accent-interactive"
        fill="currentColor"
        d="M23.7 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.6c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8z"
      />
      <path
        className="text-semantic-positive"
        fill="currentColor"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"
      />
      <path
        className="text-semantic-warning"
        fill="currentColor"
        d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l4-3.1z"
      />
      <path
        className="text-semantic-danger"
        fill="currentColor"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9z"
      />
    </svg>
  );
}

export function LoginPage({ errorCode, returnTo, onRedirect }: LoginPageProps) {
  const [isConnecting, setIsConnecting] = useState(false);
  const { isOnline, lastSyncMinutesAgo, queuedCount } = useNetworkStatus();
  const errorCopy = getLoginErrorCopy(errorCode);

  function handleGoogleLogin() {
    if (!isOnline || isConnecting) {
      return;
    }

    setIsConnecting(true);
    const loginUrl = getGoogleLoginUrl(returnTo);

    if (onRedirect) {
      onRedirect(loginUrl);
      return;
    }

    if (typeof window !== 'undefined') {
      window.location.assign(loginUrl);
    }
  }

  return (
    <main className="min-h-dvh w-full bg-surface-canvas text-text-primary flex flex-col items-center justify-center px-4 py-8 safe-area-top safe-area-bottom">
      <div className="w-full max-w-[380px]">
        {!isOnline ? (
          <OfflineStatusBanner
            offline
            lastSyncMinutesAgo={lastSyncMinutesAgo}
            queuedCount={queuedCount}
          />
        ) : null}

        <Card className="w-full text-center px-6 pt-9 pb-7 shadow-dialog">
          <div
            aria-hidden="true"
            className="brand-mark-gradient h-13 w-13 rounded-fab mx-auto mb-4 grid place-items-center text-surface-canvas text-2xl font-extrabold"
          >
            C
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-text-primary">
            Canário
          </h1>
          <p className="text-sm text-text-secondary mt-1.5">
            Clareza diária do seu caixa, caixinhas e cartões.
          </p>

          {errorCopy ? (
            <div
              role="alert"
              className="mt-5 rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3.5 py-3 text-left"
            >
              <p className="text-sm font-bold text-semantic-danger">
                {errorCopy.title}
              </p>
              <p className="text-xs text-text-primary mt-1 leading-relaxed">
                {errorCopy.description}
              </p>
            </div>
          ) : null}

          <Button
            variant="secondary"
            size="lg"
            submitting={isConnecting}
            submittingLabel="Conectando…"
            disabled={!isOnline}
            onClick={handleGoogleLogin}
            leftIcon={<GoogleMarkIcon />}
            className="w-full mt-6 bg-text-primary text-surface-canvas border-transparent hover:bg-text-primary hover:text-surface-canvas hover:brightness-95 font-bold"
          >
            Continuar com Google
          </Button>

          {!isOnline ? (
            <p className="text-xs text-text-muted mt-3">
              A entrada via Google OAuth requer conexão com a internet.
            </p>
          ) : null}
        </Card>
      </div>
    </main>
  );
}
