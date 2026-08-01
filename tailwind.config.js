export default {content: [
  './index.html',
  './src/**/*.{js,ts,jsx,tsx}'
],
  darkMode: 'selector',
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px'
      }
    },
    extend: {
      colors: {
        base: 'var(--bg-base)',
        raised: 'var(--bg-raised)',
        overlay: 'var(--bg-overlay)',
        'border-subtle': 'var(--border-subtle)',
        'border-strong': 'var(--border-strong)',
        tertiary: 'var(--text-tertiary)',
        'mode-text': 'var(--mode-text)',
        'mode-component': 'var(--mode-component)',
        'mode-web': 'var(--mode-web)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        'card-foreground': 'var(--card-foreground)',
        popover: 'var(--popover)',
        'popover-foreground': 'var(--popover-foreground)',
        primary: 'var(--primary)',
        'primary-foreground': 'var(--primary-foreground)',
        secondary: 'var(--secondary)',
        'secondary-foreground': 'var(--secondary-foreground)',
        muted: 'var(--muted)',
        'muted-foreground': 'var(--muted-foreground)',
        accent: 'var(--accent)',
        'accent-foreground': 'var(--accent-foreground)',
        destructive: 'var(--destructive)',
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        'chart-1': 'var(--chart-1)',
        'chart-2': 'var(--chart-2)',
        'chart-3': 'var(--chart-3)',
        'chart-4': 'var(--chart-4)',
        'chart-5': 'var(--chart-5)',
        sidebar: 'var(--sidebar)',
        'sidebar-foreground': 'var(--sidebar-foreground)',
        'sidebar-primary': 'var(--sidebar-primary)',
        'sidebar-primary-foreground': 'var(--sidebar-primary-foreground)',
        'sidebar-accent': 'var(--sidebar-accent)',
        'sidebar-accent-foreground': 'var(--sidebar-accent-foreground)',
        'sidebar-border': 'var(--sidebar-border)',
        'sidebar-ring': 'var(--sidebar-ring)',
        'destructive-foreground': 'var(--destructive-foreground)'
      },
      fontFamily: {
        sans: ['Geist', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['Geist', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'monospace']
      },
      fontSize: {
        '2xs': ['11px', { lineHeight: '14px', letterSpacing: '0.002em' }],
        xs: ['12px', { lineHeight: '16px', letterSpacing: '0em' }],
        sm: ['13px', { lineHeight: '18px', letterSpacing: '-0.006em' }],
        base: ['14px', { lineHeight: '20px', letterSpacing: '-0.011em' }],
        md: ['16px', { lineHeight: '24px', letterSpacing: '-0.014em' }],
        lg: ['16px', { lineHeight: '24px', letterSpacing: '-0.014em' }],
        xl: ['20px', { lineHeight: '26px', letterSpacing: '-0.019em' }],
        '2xl': ['24px', { lineHeight: '30px', letterSpacing: '-0.021em' }],
        '3xl': ['32px', { lineHeight: '38px', letterSpacing: '-0.025em' }],
        '4xl': ['40px', { lineHeight: '46px', letterSpacing: '-0.028em' }]
      },
      borderRadius: {
        sm: 'calc(var(--radius) - 4px)',
        DEFAULT: 'calc(var(--radius) - 2px)',
        md: 'calc(var(--radius) - 2px)',
        lg: 'var(--radius)',
        xl: 'calc(var(--radius) + 4px)',
        '2xl': 'calc(var(--radius) + 8px)',
        '3xl': 'calc(var(--radius) + 16px)',
        '4xl': 'calc(var(--radius) + 24px)'
      },
      boxShadow: {
        hairline: '0 0 0 1px var(--border-subtle)',
        raised: '0 1px 2px oklch(0 0 0 / 0.18), 0 2px 8px -4px oklch(0 0 0 / 0.24)',
        overlay:
          'inset 0 1px 0 oklch(1 0 0 / 0.06), 0 4px 12px -2px oklch(0 0 0 / 0.28), 0 16px 40px -12px oklch(0 0 0 / 0.45)',
        glow: '0 0 0 1px var(--primary), 0 0 24px -6px var(--primary)'
      },
      transitionTimingFunction: {
        entrance: 'cubic-bezier(0.32, 0.72, 0, 1)',
        exit: 'cubic-bezier(0.4, 0, 0.2, 1)'
      },
      transitionDuration: {
        120: '120ms',
        200: '200ms',
        320: '320ms',
        480: '480ms'
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' }
        },
        shimmer: {
          '0%,100%': { opacity: '1' },
          '50%': { opacity: '0.2' }
        }
      },
      animation: {
        'fade-up': 'fade-up 200ms cubic-bezier(0.32, 0.72, 0, 1) both',
        shimmer: 'shimmer 1s ease-in-out infinite'
      }
    }
  }
}
