import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Button,
  Card,
  CardContent,
  SettingsIcon,
  Switch,
} from '@web/components/ui';
import {
  getUserInitials,
  useLogoutMutation,
  useMeQuery,
  useUpdatePreferencesMutation,
} from '@web/features/auth/use-session';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useNetworkStatus } from '@web/offline/network-status';

export interface SettingsPageProps {
  onLoggedOut?: () => void;
}

export function SettingsPage({ onLoggedOut }: SettingsPageProps) {
  const displayNameId = useId();
  const businessNameId = useId();
  const { showToast } = useToast();
  const { isOnline, lastSyncMinutesAgo, queuedCount } = useNetworkStatus();

  const meQuery = useMeQuery();
  const updatePreferences = useUpdatePreferencesMutation();
  const logout = useLogoutMutation();

  const user = meQuery.data?.user;

  const [displayName, setDisplayName] = useState('');
  const [businessDisplayName, setBusinessDisplayName] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }
    setDisplayName(user.name);
    setBusinessDisplayName(user.businessDisplayName ?? '');
  }, [user]);

  if (meQuery.isPending) {
    return (
      <section className="space-y-4">
        <header className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold tracking-tight text-text-primary">
            Configurações
          </h1>
        </header>
        <ScreenStateView
          state="loading"
          icon={<SettingsIcon size={24} />}
          emptyTitle="Configurações"
          emptyDescription="Carregando suas preferências."
        />
      </section>
    );
  }

  if (meQuery.isError || !user) {
    return (
      <section className="space-y-4">
        <header className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold tracking-tight text-text-primary">
            Configurações
          </h1>
        </header>
        <ScreenStateView
          state="error"
          icon={<SettingsIcon size={24} />}
          emptyTitle="Configurações"
          emptyDescription="Não foi possível carregar suas preferências."
          errorTitle="Não foi possível carregar suas preferências"
          errorDescription="Nenhum saldo ou configuração foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => meQuery.refetch()}
        />
      </section>
    );
  }

  const trimmedName = displayName.trim();
  const normalizedBusinessName =
    businessDisplayName.trim().length === 0 ? null : businessDisplayName.trim();

  const hasTextChanges =
    trimmedName !== user.name ||
    normalizedBusinessName !== (user.businessDisplayName ?? null);

  async function handleToggleCommercial(nextChecked: boolean) {
    if (!isOnline || updatePreferences.isPending) {
      return;
    }
    setFieldErrors({});
    setSubmitError(null);

    try {
      await updatePreferences.mutateAsync({
        businessModeEnabled: nextChecked,
      });
      showToast({
        message: nextChecked
          ? 'Modo comercial ativado'
          : 'Modo comercial desativado',
        variant: 'positive',
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível atualizar o modo comercial. Nenhum dado foi alterado.';
      setSubmitError(message);
      showToast({ message, variant: 'danger' });
    }
  }

  async function handleSavePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOnline || updatePreferences.isPending || !hasTextChanges) {
      return;
    }

    setFieldErrors({});
    setSubmitError(null);

    if (trimmedName.length === 0) {
      setFieldErrors({ name: ['Informe seu nome de exibição.'] });
      return;
    }

    try {
      await updatePreferences.mutateAsync({
        name: trimmedName,
        businessDisplayName: normalizedBusinessName,
      });
      showToast({
        message: 'Preferências salvas com sucesso',
        variant: 'positive',
      });
    } catch (error) {
      if (isApiClientError(error)) {
        setFieldErrors(error.fieldErrors);
        setSubmitError(error.message);
        showToast({ message: error.message, variant: 'danger' });
      } else {
        const message =
          'Não foi possível salvar suas preferências. Nenhum dado foi alterado.';
        setSubmitError(message);
        showToast({ message, variant: 'danger' });
      }
    }
  }

  async function handleLogout() {
    if (!isOnline || logout.isPending) {
      return;
    }
    setSubmitError(null);

    try {
      await logout.mutateAsync();
      showToast({
        message: 'Sessão encerrada com segurança',
        variant: 'positive',
      });
      onLoggedOut?.();
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível encerrar a sessão. Tente novamente.';
      setSubmitError(message);
      showToast({ message, variant: 'danger' });
    }
  }

  const nameError = fieldErrors.name?.[0];
  const businessNameError = fieldErrors.businessDisplayName?.[0];

  return (
    <section className="space-y-4 max-w-[680px]">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold tracking-tight text-text-primary">
          Configurações
        </h1>
      </header>

      {!isOnline ? (
        <div className="space-y-2">
          <ScreenStateView
            state="offline"
            offline
            lastSyncMinutesAgo={lastSyncMinutesAgo}
            queuedCount={queuedCount}
            icon={<SettingsIcon size={24} />}
            emptyTitle="Configurações"
            emptyDescription=""
          />
          <p className="text-xs text-text-secondary">
            Alterações de preferências e encerramento de sessão exigem conexão com a internet.
          </p>
        </div>
      ) : null}

      {submitError ? (
        <div
          role="alert"
          className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3.5 py-3 text-sm text-semantic-danger font-medium"
        >
          {submitError}
        </div>
      ) : null}

      {/* Card 1 — Perfil Google OAuth */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="h-11 w-11 rounded-pill bg-surface-elevated grid place-items-center text-sm font-bold text-text-primary shrink-0"
            >
              {getUserInitials(user.name)}
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold text-text-primary truncate">
                {user.name}
              </p>
              <p className="text-xs text-text-secondary truncate">
                {user.email} · Google OAuth
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePreferences} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor={displayNameId}
                className="block text-xs font-semibold text-text-secondary"
              >
                Nome de exibição
              </label>
              <input
                id={displayNameId}
                name="name"
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                disabled={!isOnline || updatePreferences.isPending}
                aria-invalid={Boolean(nameError)}
                className="w-full h-11 px-3 rounded-control bg-surface-subtle border border-border-strong text-sm text-text-primary placeholder:text-text-muted disabled:opacity-55"
              />
              {nameError ? (
                <p role="alert" className="text-xs text-semantic-danger font-medium">
                  {nameError}
                </p>
              ) : null}
            </div>

            {user.businessModeEnabled ? (
              <div className="space-y-1.5">
                <label
                  htmlFor={businessNameId}
                  className="block text-xs font-semibold text-text-secondary"
                >
                  Nome de exibição comercial (opcional)
                </label>
                <input
                  id={businessNameId}
                  name="businessDisplayName"
                  type="text"
                  value={businessDisplayName}
                  placeholder="Ex.: Estúdio Rangel"
                  onChange={(event) => setBusinessDisplayName(event.target.value)}
                  disabled={!isOnline || updatePreferences.isPending}
                  aria-invalid={Boolean(businessNameError)}
                  className="w-full h-11 px-3 rounded-control bg-surface-subtle border border-border-strong text-sm text-text-primary placeholder:text-text-muted disabled:opacity-55"
                />
                {businessNameError ? (
                  <p role="alert" className="text-xs text-semantic-danger font-medium">
                    {businessNameError}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={!isOnline || !hasTextChanges}
                submitting={updatePreferences.isPending}
                submittingLabel="Salvando…"
              >
                Salvar preferências
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Card 2 — Modo Comercial */}
      <Card>
        <CardContent>
          <Switch
            label="Modo comercial"
            description="Exibe Raio-X, Vendas, Fiados, Clientes e Catálogo"
            checked={user.businessModeEnabled}
            disabled={!isOnline || updatePreferences.isPending}
            onCheckedChange={(checked) => {
              void handleToggleCommercial(checked);
            }}
          />
        </CardContent>
      </Card>

      {/* Card 3 — Sessão */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-text-primary">Sessão</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Encerrar acesso neste dispositivo
            </p>
          </div>
          <Button
            variant="destructive"
            disabled={!isOnline}
            submitting={logout.isPending}
            submittingLabel="Saindo…"
            onClick={handleLogout}
          >
            Sair da conta
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}
