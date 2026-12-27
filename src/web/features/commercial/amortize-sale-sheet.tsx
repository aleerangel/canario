import { useEffect, useMemo, useRef, useState } from 'react';
import type { SaleDto } from '@domain/contracts/commercial';
import { getTodayInSaoPaulo } from '@domain/date';
import {
  Button,
  MoneyInput,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  formatCentsToBRL,
  type SelectOption,
} from '@web/components/ui';
import { useCreateSaleAmortizationMutation } from '@web/features/commercial/use-commercial';
import {
  generateIdempotencyKey,
  isApiClientError,
  type AccountsListResponse,
} from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';

export interface AmortizeSaleSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale: SaleDto | null;
  accounts: AccountsListResponse['accounts'];
  onAmortized?: (updatedSale: SaleDto) => void;
}

export function AmortizeSaleSheet({
  open,
  onOpenChange,
  sale,
  accounts,
  onAmortized,
}: AmortizeSaleSheetProps) {
  const { showToast } = useToast();
  const amortizeMutation = useCreateSaleAmortizationMutation();

  const operationalAccounts = useMemo(
    () =>
      accounts.filter(
        (account) => !account.archivedAt && account.role === 'operational',
      ),
    [accounts],
  );

  const accountOptions: SelectOption[] = useMemo(
    () =>
      operationalAccounts.map((account) => ({
        value: account.id,
        label: account.name,
      })),
    [operationalAccounts],
  );

  const [amountCents, setAmountCents] = useState(0);
  const [accountId, setAccountId] = useState('');
  const [paidDate, setPaidDate] = useState(() => getTodayInSaoPaulo());
  const [notes, setNotes] = useState('');
  const [amountError, setAmountError] = useState<string | undefined>(undefined);
  const [accountError, setAccountError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !sale) {
      return;
    }
    setAmountCents(sale.remainingAmountCents);
    setAccountId(
      sale.accountId && operationalAccounts.some((acc) => acc.id === sale.accountId)
        ? sale.accountId
        : (operationalAccounts[0]?.id ?? ''),
    );
    setPaidDate(getTodayInSaoPaulo());
    setNotes('');
    setAmountError(undefined);
    setAccountError(undefined);
    setSubmitError(undefined);
    idempotencyKeyRef.current = null;
  }, [open, sale, operationalAccounts]);

  if (!sale) {
    return null;
  }

  const remainingCents = sale.remainingAmountCents;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sale) return;

    setAmountError(undefined);
    setAccountError(undefined);
    setSubmitError(undefined);

    if (amountCents <= 0 || amountCents > remainingCents) {
      setAmountError(
        `Informe entre R$ 0,01 e ${formatCentsToBRL(remainingCents)}.`,
      );
      return;
    }

    if (!accountId) {
      setAccountError('Selecione a conta de destino.');
      return;
    }

    const key = idempotencyKeyRef.current ?? generateIdempotencyKey();
    idempotencyKeyRef.current = key;

    try {
      const result = await amortizeMutation.mutateAsync({
        saleId: sale.id,
        input: {
          accountId,
          amountCents,
          paidDate,
          notes: notes.trim() ? notes.trim() : null,
        },
        idempotencyKey: key,
      });

      const targetAccountName =
        operationalAccounts.find((acc) => acc.id === accountId)?.name ?? 'conta';
      showToast({
        message: `Amortização de ${formatCentsToBRL(amountCents)} recebida em ${targetAccountName}.`,
        variant: 'positive',
      });
      idempotencyKeyRef.current = null;
      onOpenChange(false);
      onAmortized?.(result.sale);
    } catch (error) {
      if (isApiClientError(error)) {
        const fields = error.fieldErrors;
        if (fields.amountCents?.[0]) {
          setAmountError(fields.amountCents[0]);
        }
        if (fields.accountId?.[0]) {
          setAccountError(fields.accountId[0]);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError(
          'Não foi possível registrar a amortização. Nenhum saldo foi alterado.',
        );
      }
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Registrar amortização"
        description={`${sale.clientName} · Saldo em aberto ${formatCentsToBRL(remainingCents)}`}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <MoneyInput
            id="amortize-sale-amount"
            label="Valor recebido agora"
            valueCents={amountCents}
            onValueChange={(next) => {
              setAmountCents(next);
              setAmountError(undefined);
            }}
            error={amountError}
          />

          <Select
            id="amortize-sale-account"
            label="Conta de destino"
            value={accountId}
            onValueChange={(next) => {
              setAccountId(next);
              setAccountError(undefined);
            }}
            options={accountOptions}
            placeholder={
              accountOptions.length > 0
                ? 'Selecione a conta'
                : 'Nenhuma conta operacional ativa'
            }
            error={accountError}
            disabled={accountOptions.length === 0}
          />

          <TextInput
            id="amortize-sale-date"
            label="Data do recebimento"
            type="date"
            value={paidDate}
            onChange={(event) => setPaidDate(event.target.value)}
          />

          <TextInput
            id="amortize-sale-notes"
            label="Observação (opcional)"
            type="text"
            placeholder="Ex.: Transferência parcial"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
          />

          {submitError ? (
            <p
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger/30 px-3 py-2.5 text-xs font-medium text-semantic-danger"
            >
              {submitError}
            </p>
          ) : null}

          <div className="flex items-center gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => onOpenChange(false)}
              disabled={amortizeMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              submitting={amortizeMutation.isPending}
              submittingLabel="Confirmando…"
              disabled={accountOptions.length === 0}
            >
              Confirmar
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
