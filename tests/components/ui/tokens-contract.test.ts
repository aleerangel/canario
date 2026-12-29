import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const tokensCssPath = path.resolve(process.cwd(), 'src/web/styles/tokens.css');

describe('Contrato de tokens.css (DS-001)', () => {
  const css = fs.readFileSync(tokensCssPath, 'utf-8');

  it('mapeia 100% dos tokens semânticos canônicos via Tailwind CSS v4 @theme', () => {
    expect(css).toContain('@import "tailwindcss";');
    expect(css).toContain('@theme');

    const requiredTokens = [
      '--color-surface-canvas: #090A0D;',
      '--color-surface-card: #14161B;',
      '--color-surface-subtle: #1C1F26;',
      '--color-surface-elevated: #252932;',
      '--color-text-primary: #FAFAFC;',
      '--color-text-secondary: #B2B7C4;',
      '--color-text-muted: #9399A8;',
      '--color-text-on-accent: #FFFFFF;',
      '--color-accent-solid: #2563EB;',
      '--color-accent-solid-hover: #1D4ED8;',
      '--color-accent-solid-active: #1E40AF;',
      '--color-accent-interactive: #4C8DFF;',
      '--color-semantic-positive: #34D399;',
      '--color-semantic-warning: #F5B027;',
      '--color-semantic-danger: #FB7185;',
      '--color-semantic-danger-fill: #BE123C;',
      '--color-semantic-info: #93C5FD;',
      '--color-semantic-neutral-bar: #949DB2;',
    ];

    for (const token of requiredTokens) {
      expect(css).toContain(token);
    }
  });

  it('inclui tabular-nums, safe areas iOS, movimento reduzido e proíbe ellipsis em valores monetários', () => {
    expect(css).toContain('tabular-nums lining-nums');
    expect(css).toContain('--shadow-fab-brand:');
    expect(css).toMatch(
      /\.fab-brand-ring\s*\{[^}]*background:\s*var\(--brand-mark-gradient\);[^}]*box-shadow:\s*var\(--shadow-fab-brand\);/,
    );
    expect(css).toContain('env(safe-area-inset-top');
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toMatch(
      /@utility\s+safe-area-toast-top\s*\{[^}]*top:\s*calc\(var\(--safe-area-top\)\s*\+\s*0\.75rem\);/,
    );
    expect(css).toMatch(
      /\.safe-area-bottom-nav\s*\{[^}]*padding-bottom:\s*max\(0\.5rem,\s*calc\(var\(--safe-area-bottom\)\s*-\s*0\.875rem\)\);/,
    );
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).not.toMatch(/\.money-value[\s\S]*?text-overflow:\s*ellipsis/);
    // html mantém 16px padrão (não reduz escala rem); apenas body aplica 0.875rem
    expect(css).not.toMatch(/html\s*\{[^}]*font-size\s*:/);
    expect(css).toMatch(/body\s*\{[^}]*font-size\s*:\s*0\.875rem/);
  });

  it('mantém salvaguarda anti auto-zoom iOS (>= 16px em mobile < 1024px) estritamente dentro de @layer base (CR-005)', () => {
    const layerBaseStart = css.indexOf('@layer base {');
    expect(layerBaseStart).toBeGreaterThanOrEqual(0);

    let depth = 0;
    let layerBaseEnd = -1;
    for (let i = layerBaseStart; i < css.length; i += 1) {
      if (css[i] === '{') {
        depth += 1;
      } else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          layerBaseEnd = i;
          break;
        }
      }
    }

    expect(layerBaseEnd).toBeGreaterThan(layerBaseStart);
    const layerBaseBlock = css.slice(layerBaseStart, layerBaseEnd + 1);

    expect(layerBaseBlock).toMatch(
      /@media\s*\(max-width:\s*1023px\)\s*\{[\s\S]*?input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\):not\(\[type='range'\]\),\s*textarea,\s*select\s*\{\s*font-size:\s*1rem;\s*\}\s*\}/,
    );

    const outsideLayerBase =
      css.slice(0, layerBaseStart) + css.slice(layerBaseEnd + 1);
    expect(outsideLayerBase).not.toContain('@media (max-width: 1023px)');
  });

  it('garante zero cores hexadecimais avulsas e zero fonte < 12px nos componentes UI (DS-GOV-001)', () => {
    const uiDir = path.resolve(process.cwd(), 'src/web/components/ui');
    const files = fs
      .readdirSync(uiDir)
      .filter((file) => file.endsWith('.ts') || file.endsWith('.tsx'));

    for (const file of files) {
      const content = fs.readFileSync(path.join(uiDir, file), 'utf-8');
      expect(content, `Cor hexadecimal fora de tokens.css em ${file}`).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b/,
      );
      expect(content, `Fonte < 12px proibida em ${file}`).not.toMatch(
        /text-\[(?:[0-9]|10|11)(?:\.\d+)?px\]/,
      );
    }
  });
});
