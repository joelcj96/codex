/**
 * Tailwind CSS v3 configuration.
 *
 * Defines the futuristic design system:
 * - Dark background with neon cyan/violet/emerald accents
 * - Glassmorphism utilities
 * - Custom animation keyframes for the neural background
 */
import type { Config } from 'tailwindcss';

const config: Config = {
  // Scan all source files for class names to include in the bundle
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],

  // Enable class-based dark mode (toggled by adding 'dark' to <html>)
  darkMode: 'class',

  theme: {
    extend: {
      // ── Neon accent color palette ──────────────────────────────────────────
      colors: {
        // Primary neon cyan — used for interactive elements and highlights
        neon: {
          cyan: '#00f5ff',
          violet: '#8b5cf6',
          emerald: '#10b981',
          gold: '#f59e0b',
        },
        // Dark background shades
        dark: {
          900: '#050510',
          800: '#0a0a1a',
          700: '#0f0f2a',
          600: '#1a1a3e',
        },
      },

      // ── Glassmorphism backdrop blur ────────────────────────────────────────
      backdropBlur: {
        glass: '20px',
      },

      // ── Custom animation keyframes ─────────────────────────────────────────
      keyframes: {
        // Floating animation for 3D cards
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        // Neon glow pulse for borders and text
        'neon-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
        // Particle drift for background effects
        drift: {
          '0%': { transform: 'translateX(0) translateY(0)' },
          '100%': { transform: 'translateX(100vw) translateY(-100vh)' },
        },
      },

      animations: {
        float: 'float 3s ease-in-out infinite',
        'neon-pulse': 'neon-pulse 2s ease-in-out infinite',
        drift: 'drift 20s linear infinite',
      },

      // ── Font family ────────────────────────────────────────────────────────
      fontFamily: {
        // Inter for body text, Space Grotesk for headings
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Space Grotesk', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },

  plugins: [],
};

export default config;
