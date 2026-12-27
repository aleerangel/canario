import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { TransactionDto } from '@domain/contracts/transactions';
import { formatCentsToBRL } from '@web/components/ui';
import { formatIsoDateBR, formatYearMonthLong } from '@web/lib/format';

export interface ExtractPdfExportInput {
  month: string;
  transactions: readonly TransactionDto[];
  accountNames: ReadonlyMap<string, string>;
  categoryNames: ReadonlyMap<string, string>;
  summary: {
    incomeCents: number;
    expenseCents: number;
    balanceCents: number;
  };
  activeFiltersSummary: string[];
}

function getKindLabel(kind: TransactionDto['kind']): string {
  switch (kind) {
    case 'income':
      return 'Entrada';
    case 'expense':
      return 'Despesa';
    case 'refund':
      return 'Estorno';
    case 'transfer':
      return 'Transferência';
    case 'balance_adjustment':
      return 'Ajuste';
    case 'yield':
      return 'Rendimento';
  }
}

function getStatusLabel(tx: TransactionDto): string {
  if (tx.status === 'paid') {
    return 'Consolidado';
  }
  if (tx.coverageStatus === 'reserved') {
    return 'Reservada';
  }
  if (tx.coverageStatus === 'partially_reserved') {
    return 'Parcial';
  }
  return 'Pendente';
}

export function generateExtractPdf(input: ExtractPdfExportInput): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // Cabeçalho
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(17, 19, 24);
  doc.text('Canário · Extrato Financeiro', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90, 98, 112);
  doc.text(`Competência: ${formatYearMonthLong(input.month)}`, 14, 25);

  const filterText =
    input.activeFiltersSummary.length > 0
      ? `Filtros aplicados: ${input.activeFiltersSummary.join(' · ')}`
      : 'Filtros aplicados: Todos os lançamentos do período';
  doc.text(filterText, 14, 31, { maxWidth: 182 });

  // Resumo
  const summaryY = 39;
  doc.setFillColor(244, 246, 250);
  doc.roundedRect(14, summaryY, 182, 16, 2, 2, 'F');

  doc.setFontSize(8.5);
  doc.setTextColor(90, 98, 112);
  doc.text('Entradas', 18, summaryY + 6);
  doc.text('Despesas líquidas', 80, summaryY + 6);
  doc.text('Balanço consolidado', 142, summaryY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(16, 145, 98);
  doc.text(formatCentsToBRL(input.summary.incomeCents), 18, summaryY + 12.5);

  doc.setTextColor(17, 19, 24);
  doc.text(formatCentsToBRL(input.summary.expenseCents), 80, summaryY + 12.5);

  if (input.summary.balanceCents < 0) {
    doc.setTextColor(190, 40, 65);
  } else {
    doc.setTextColor(16, 145, 98);
  }
  doc.text(formatCentsToBRL(input.summary.balanceCents), 142, summaryY + 12.5);

  // Tabela de lançamentos
  const rows = input.transactions.map((tx) => {
    const signedCents =
      tx.direction === 'in' ? tx.amountCents : -tx.amountCents;
    const prefix = tx.direction === 'in' ? '+' : '-';
    return [
      formatIsoDateBR(tx.effectiveDate),
      tx.description,
      tx.accountId ? (input.accountNames.get(tx.accountId) ?? '—') : '—',
      tx.categoryId ? (input.categoryNames.get(tx.categoryId) ?? getKindLabel(tx.kind)) : getKindLabel(tx.kind),
      getStatusLabel(tx),
      `${prefix}${formatCentsToBRL(Math.abs(signedCents))}`,
    ];
  });

  autoTable(doc, {
    startY: summaryY + 22,
    head: [['Data', 'Descrição', 'Conta', 'Categoria', 'Status', 'Valor']],
    body: rows,
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [24, 28, 36],
      lineColor: [230, 234, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [20, 22, 27],
      textColor: [250, 250, 252],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 22 },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: 30 },
    },
    alternateRowStyles: {
      fillColor: [249, 250, 252],
    },
  });

  doc.save(`canario-extrato-${input.month}.pdf`);
}
