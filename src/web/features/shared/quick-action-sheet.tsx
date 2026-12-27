import {
  ExtractIcon,
  Sheet,
  SheetContent,
  StoreIcon,
  WalletIcon,
} from '@web/components/ui';

export type QuickActionKind = 'expense' | 'income' | 'transfer' | 'sale';

export interface QuickActionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commercialEnabled: boolean;
  onSelectAction: (action: QuickActionKind) => void;
}

interface QuickActionOption {
  kind: QuickActionKind;
  title: string;
  description: string;
  icon: 'expense' | 'income' | 'transfer' | 'sale';
  commercialOnly?: boolean;
}

const QUICK_ACTIONS: QuickActionOption[] = [
  {
    kind: 'expense',
    title: 'Despesa',
    description: 'Lançar gasto em conta ou cartão',
    icon: 'expense',
  },
  {
    kind: 'income',
    title: 'Entrada',
    description: 'Registrar receita ou recebimento',
    icon: 'income',
  },
  {
    kind: 'transfer',
    title: 'Transferência / Caixinha',
    description: 'Mover saldo entre contas ou caixinhas',
    icon: 'transfer',
  },
  {
    kind: 'sale',
    title: 'Nova Venda',
    description: 'Registrar venda à vista ou fiado',
    icon: 'sale',
    commercialOnly: true,
  },
];

function renderActionIcon(icon: QuickActionOption['icon']) {
  switch (icon) {
    case 'expense':
      return <ExtractIcon size={18} className="text-semantic-danger" />;
    case 'income':
      return <ExtractIcon size={18} className="text-semantic-positive" />;
    case 'transfer':
      return <WalletIcon size={18} className="text-accent-interactive" />;
    case 'sale':
      return <StoreIcon size={18} className="text-semantic-warning" />;
  }
}

export function QuickActionSheet({
  open,
  onOpenChange,
  commercialEnabled,
  onSelectAction,
}: QuickActionSheetProps) {
  const visibleActions = QUICK_ACTIONS.filter(
    (action) => !action.commercialOnly || commercialEnabled,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Ação rápida"
        description="Escolha o tipo de movimentação para iniciar."
      >
        <div className="space-y-2">
          {visibleActions.map((action) => (
            <button
              key={action.kind}
              type="button"
              onClick={() => {
                onOpenChange(false);
                onSelectAction(action.kind);
              }}
              className="pressable w-full flex items-center gap-3 p-3 rounded-control bg-surface-subtle border border-border-hairline text-left hover:bg-surface-elevated cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="h-10 w-10 rounded-btn-row bg-surface-card border border-border-hairline grid place-items-center shrink-0"
              >
                {renderActionIcon(action.icon)}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-text-primary">
                  {action.title}
                </span>
                <span className="block text-xs text-text-secondary">
                  {action.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
