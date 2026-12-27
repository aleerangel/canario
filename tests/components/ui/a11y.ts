import axe from 'axe-core';
import { expect } from 'vitest';

export async function expectNoA11yViolations(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    rules: {
      // jsdom não computa estilos CSS reais para cálculo de luminância/contraste
      'color-contrast': { enabled: false },
    },
  });

  expect(results.violations).toEqual([]);
}
