export type ThemeMode = 'dark' | 'light' | 'system';

const STORAGE_KEY = 'jt_theme_preference';

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined') return true;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemeMode;
    if (saved === 'dark' || saved === 'light' || saved === 'system') {
      return saved;
    }
  } catch (_) {}
  return 'dark'; // Default trading terminal aesthetic
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const isDark = theme === 'dark' || (theme === 'system' && getSystemPrefersDark());

  if (isDark) {
    root.classList.add('dark');
    root.classList.remove('light');
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.classList.add('light');
    root.style.colorScheme = 'light';
  }

  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch (_) {}
}

export function initTheme(initialPreference?: ThemeMode | null): ThemeMode {
  const theme = initialPreference || getStoredTheme();
  applyTheme(theme);

  // Listen to system changes if system theme is selected
  if (typeof window !== 'undefined' && window.matchMedia) {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      const current = getStoredTheme();
      if (current === 'system') {
        applyTheme('system');
      }
    };
    try {
      media.removeEventListener('change', handler);
      media.addEventListener('change', handler);
    } catch (_) {}
  }

  return theme;
}
