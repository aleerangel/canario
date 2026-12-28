import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BrandMark,
  BRAND_MARK_BODY_PATH,
  BRAND_MARK_WING_PATH,
} from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

describe('BrandMark (CR-002 Opção C)', () => {
  it('renderiza o SVG canônico do canário com aria-hidden="true" por padrão e tokens CSS', async () => {
    const { container } = render(<BrandMark className="h-8 w-8 rounded-lg" />);

    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('viewBox', '0 0 512 512');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('h-8', 'w-8', 'rounded-lg', 'overflow-hidden');

    const paths = Array.from(container.querySelectorAll('path')).map((node) =>
      node.getAttribute('d'),
    );
    expect(paths).toContain(BRAND_MARK_BODY_PATH);
    expect(paths).toContain(BRAND_MARK_WING_PATH);

    const eye = container.querySelector('circle');
    expect(eye).toHaveAttribute('cx', '342');
    expect(eye).toHaveAttribute('cy', '180');
    expect(eye).toHaveAttribute('r', '10');
    expect(eye).toHaveAttribute('fill', 'var(--color-surface-canvas)');

    const stops = Array.from(container.querySelectorAll('stop')).map((stop) =>
      stop.getAttribute('stop-color'),
    );
    expect(stops).toContain('var(--color-accent-interactive)');
    expect(stops).toContain('var(--color-semantic-positive)');
    expect(stops).toContain('var(--color-text-primary)');

    await expectNoA11yViolations(container);
  });

  it('gera IDs de gradiente únicos entre múltiplas instâncias simultâneas', () => {
    const { container } = render(
      <div>
        <BrandMark size={32} />
        <BrandMark size={48} />
      </div>,
    );

    const gradients = Array.from(
      container.querySelectorAll('linearGradient, radialGradient'),
    );
    expect(gradients).toHaveLength(8);

    const ids = gradients.map((node) => node.getAttribute('id'));
    expect(ids.every((id) => Boolean(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('suporta enquadramento crop="default" e crop="fab" (CR-004)', async () => {
    const { container, rerender } = render(<BrandMark crop="default" />);

    expect(container.querySelector('svg')).toHaveAttribute(
      'viewBox',
      '0 0 512 512',
    );

    rerender(<BrandMark crop="fab" />);
    const fabSvg = container.querySelector('svg');
    expect(fabSvg).toHaveAttribute('viewBox', '72 96 368 340');
    expect(fabSvg).toHaveAttribute('aria-hidden', 'true');
    expect(
      fabSvg?.querySelector(`path[d="${BRAND_MARK_BODY_PATH}"]`),
    ).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('suporta aria-label acessível quando usado como imagem semântica', async () => {
    const { container, getByRole } = render(
      <BrandMark aria-label="Marca Canário" size={40} />,
    );

    const img = getByRole('img', { name: 'Marca Canário' });
    expect(img).not.toHaveAttribute('aria-hidden');
    expect(img).toHaveAttribute('width', '40');
    expect(img).toHaveAttribute('height', '40');

    await expectNoA11yViolations(container);
  });
});
