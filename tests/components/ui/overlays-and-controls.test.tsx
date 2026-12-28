import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDivider,
  CardHeader,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTrigger,
  OfflineStatusBanner,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toast,
} from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Primitivos Radix UI, Feedback e Superfícies (DS-COMP-003 a 008)', () => {
  it('Dialog/Sheet abre com role=dialog acessível e Escape cancela sem efeitos colaterais', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onDelete = vi.fn();

    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="destructive">Excluir lançamento</Button>
        </DialogTrigger>
        <DialogContent
          title="Excluir parcelamento"
          description="Escolha se deseja excluir apenas esta parcela ou todas as futuras."
          onCancel={onCancel}
        >
          <div className="flex gap-2">
            <Button variant="destructive" onClick={onDelete}>
              Excluir só esta
            </Button>
          </div>
        </DialogContent>
      </Dialog>,
    );

    await user.click(screen.getByRole('button', { name: 'Excluir lançamento' }));

    const dialog = screen.getByRole('dialog', { name: 'Excluir parcelamento' });
    expect(dialog).toBeInTheDocument();
    await expectNoA11yViolations(document.body);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('Popover abre, renderiza conteúdo acessível e fecha com Escape', async () => {
    const user = userEvent.setup();

    render(
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="secondary">Ações rápidas</Button>
        </PopoverTrigger>
        <PopoverContent>
          <p>Despesa</p>
        </PopoverContent>
      </Popover>,
    );

    await user.click(screen.getByRole('button', { name: 'Ações rápidas' }));
    expect(screen.getByText('Despesa')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByText('Despesa')).not.toBeInTheDocument();
  });

  it('Tabs, Checkbox, Switch e Select mantêm semântica acessível e teclado', async () => {
    const user = userEvent.setup();

    function ControlsHarness() {
      const [checked, setChecked] = useState(false);
      const [commercial, setCommercial] = useState(true);
      const [account, setAccount] = useState('nubank');

      return (
        <div>
          <Tabs defaultValue="todos">
            <TabsList aria-label="Filtro de escopo">
              <TabsTrigger value="todos">Todos</TabsTrigger>
              <TabsTrigger value="pessoal">Pessoal</TabsTrigger>
              <TabsTrigger value="comercial">Comercial</TabsTrigger>
            </TabsList>
            <TabsContent value="todos">Visão consolidada</TabsContent>
            <TabsContent value="pessoal">Visão pessoal</TabsContent>
            <TabsContent value="comercial">Visão comercial</TabsContent>
          </Tabs>

          <Checkbox
            label="Selecionar pendência"
            checked={checked}
            onCheckedChange={setChecked}
          />

          <Switch
            label="Modo comercial"
            description="Ativa o painel de vendas e fiados"
            checked={commercial}
            onCheckedChange={setCommercial}
          />

          <Select
            label="Conta afetada"
            value={account}
            onValueChange={setAccount}
            options={[
              { value: 'nubank', label: 'Nubank Principal' },
              { value: 'inter', label: 'Inter Empresa' },
            ]}
          />
        </div>
      );
    }

    const { container } = render(<ControlsHarness />);

    const tabTodos = screen.getByRole('tab', { name: 'Todos' });
    tabTodos.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Pessoal' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Visão pessoal')).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', { name: 'Selecionar pendência' });
    await user.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');

    const switchEl = screen.getByRole('switch', { name: /Modo comercial/i });
    expect(switchEl).toHaveAttribute('aria-checked', 'true');
    await user.click(switchEl);
    expect(switchEl).toHaveAttribute('aria-checked', 'false');

    expect(screen.getByLabelText('Conta afetada')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('Toast exibe barra regressiva com fechamento automático e role=alert em erros', async () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    const { rerender } = render(
      <Toast
        open
        variant="positive"
        durationMs={3000}
        message="Aluguel pago na conta Nubank · R$ 1.800,00"
        onDismiss={onDismiss}
      />,
    );

    const statusToast = screen.getByRole('status');
    expect(statusToast).toHaveClass(
      'fixed',
      'safe-area-toast-top',
      'lg:top-5',
      'inset-x-4',
      'lg:left-auto',
      'lg:right-5',
      'lg:w-[360px]',
      'z-50',
      'overflow-hidden',
    );
    expect(statusToast).not.toHaveClass('top-4');
    expect(
      screen.getByRole('button', { name: 'Fechar aviso' }),
    ).toBeInTheDocument();
    expect(statusToast).toHaveTextContent(
      'Aluguel pago na conta Nubank · R$ 1.800,00',
    );
    expect(screen.getByTestId('toast-progress-bar')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const onRetry = vi.fn();
    rerender(
      <Toast
        open
        variant="danger"
        message="Falha ao salvar. Nenhum saldo foi alterado."
        actionLabel="Tentar novamente"
        onAction={onRetry}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Falha ao salvar. Nenhum saldo foi alterado.',
    );
    expect(screen.queryByTestId('toast-progress-bar')).not.toBeInTheDocument();
  });

  it('OfflineStatusBanner, Card, Badge e Skeleton respeitam semântica e acessibilidade', async () => {
    const { container } = render(
      <div>
        <OfflineStatusBanner offline lastSyncMinutesAgo={4} queuedCount={2} />
        <Card>
          <CardHeader>
            <h2>Resumo</h2>
            <Badge variant="positive">Coberta</Badge>
          </CardHeader>
          <CardDivider />
          <CardContent>
            <Skeleton className="h-6 w-32" />
          </CardContent>
        </Card>
      </div>,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Offline · Última sinc. há 4 min',
    );
    expect(screen.getByText('2 na fila segura')).toBeInTheDocument();
    expect(screen.getByText('Coberta')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });
});
