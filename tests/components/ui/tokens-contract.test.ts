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

  it('define todos os 10 temas dark-first de cartões da Wallet, swatches e superfícies auxiliares (DS-TOK-008)', () => {
    const cardThemes = [
      {
        id: 'obsidian',
        baseStart: '#1A1E27',
        baseEnd: '#0E1015',
        glowPrimary: 'rgba(148, 163, 184, 0.22)',
        border: 'rgba(148, 163, 184, 0.30)',
        swatch: '#94A3B8',
      },
      {
        id: 'purple',
        baseStart: '#191523',
        baseEnd: '#0E0C14',
        glowPrimary: 'rgba(168, 85, 247, 0.38)',
        border: 'rgba(168, 85, 247, 0.42)',
        swatch: '#A855F7',
      },
      {
        id: 'orange',
        baseStart: '#1E1714',
        baseEnd: '#110D0B',
        glowPrimary: 'rgba(249, 115, 22, 0.38)',
        border: 'rgba(249, 115, 22, 0.44)',
        swatch: '#F97316',
      },
      {
        id: 'red',
        baseStart: '#1F1418',
        baseEnd: '#110B0D',
        glowPrimary: 'rgba(244, 63, 94, 0.36)',
        border: 'rgba(244, 63, 94, 0.42)',
        swatch: '#F43F5E',
      },
      {
        id: 'blue',
        baseStart: '#131A26',
        baseEnd: '#0B0E16',
        glowPrimary: 'rgba(59, 130, 246, 0.38)',
        border: 'rgba(59, 130, 246, 0.42)',
        swatch: '#3B82F6',
      },
      {
        id: 'navy',
        baseStart: '#141827',
        baseEnd: '#0B0D17',
        glowPrimary: 'rgba(99, 102, 241, 0.34)',
        border: 'rgba(99, 102, 241, 0.40)',
        swatch: '#6366F1',
      },
      {
        id: 'green',
        baseStart: '#121D1A',
        baseEnd: '#0A110F',
        glowPrimary: 'rgba(16, 185, 129, 0.34)',
        border: 'rgba(16, 185, 129, 0.40)',
        swatch: '#10B981',
      },
      {
        id: 'teal',
        baseStart: '#121C1F',
        baseEnd: '#0A1012',
        glowPrimary: 'rgba(20, 184, 166, 0.34)',
        border: 'rgba(20, 184, 166, 0.40)',
        swatch: '#14B8A6',
      },
      {
        id: 'gold',
        baseStart: '#1D1A12',
        baseEnd: '#100E0A',
        glowPrimary: 'rgba(234, 179, 8, 0.28)',
        border: 'rgba(234, 179, 8, 0.42)',
        swatch: '#EAB308',
      },
      {
        id: 'graphite',
        baseStart: '#1D212B',
        baseEnd: '#111319',
        glowPrimary: 'rgba(203, 213, 225, 0.22)',
        border: 'rgba(203, 213, 225, 0.36)',
        swatch: '#CBD5E1',
      },
    ] as const;

    for (const theme of cardThemes) {
      expect(css).toContain(`--card-theme-${theme.id}-base-start: ${theme.baseStart};`);
      expect(css).toContain(`--card-theme-${theme.id}-base-end: ${theme.baseEnd};`);
      expect(css).toContain(`--card-theme-${theme.id}-glow-primary: ${theme.glowPrimary};`);
      expect(css).toMatch(
        new RegExp(`--card-theme-${theme.id}-glow-secondary:\\s*rgba\\([^)]+0\\.(?:1[6-9]|20?)\\);`),
      );
      expect(css).toContain(`--card-theme-${theme.id}-border: ${theme.border};`);
      expect(css).toContain(`--card-theme-${theme.id}-swatch: ${theme.swatch};`);
      expect(css).toContain(`[data-card-theme="${theme.id}"]`);
      expect(css).toContain(`[data-card-theme-swatch="${theme.id}"]`);
    }

    // Regra base do cartão: gradiente 145deg + 2 glows radiais + specular + borda
    expect(css).toMatch(
      /\[data-card-theme\]\s*\{[\s\S]*?radial-gradient\([\s\S]*?radial-gradient\([\s\S]*?linear-gradient\(145deg,[\s\S]*?border-color:\s*var\(--_card-border\);[\s\S]*?box-shadow:\s*var\(--shadow-specular\);[\s\S]*?\}/,
    );
    expect(css).toMatch(/\[data-card-theme-swatch\]\s*\{[\s\S]*?linear-gradient\(145deg,/);

    // Superfície escura translúcida para <Badge> e pílula de alerta semântico sobre cartões
    expect(css).toContain('--card-theme-badge-bg:');
    expect(css).toContain('--card-theme-alert-pill-bg: rgba(9, 10, 13, 0.56);');
    expect(css).toMatch(/\.card-theme-badge,\s*\[data-card-theme-badge\]\s*\{/);
    expect(css).toMatch(/\.card-theme-alert-pill,\s*\[data-card-theme-alert-pill\]\s*\{/);
    expect(css).toContain('[role="radio"]');
  });
});
