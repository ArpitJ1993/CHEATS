import { Theme, ThemeColors } from '../types';
import { ThemeMode } from '../enums';

// Light theme colors
const lightColors: ThemeColors = {
  primary: '#1976d2',
  secondary: '#dc004e',
  background: '#ffffff',
  surface: '#f5f5f5',
  text: '#212121',
  textSecondary: '#757575',
  border: '#e0e0e0',
  error: '#d32f2f',
  warning: '#ed6c02',
  success: '#2e7d32',
  info: '#0288d1'
};

// Dark theme colors
const darkColors: ThemeColors = {
  primary: '#90caf9',
  secondary: '#f48fb1',
  background: '#121212',
  surface: '#1e1e1e',
  text: '#ffffff',
  textSecondary: '#b3b3b3',
  border: '#333333',
  error: '#f44336',
  warning: '#ff9800',
  success: '#4caf50',
  info: '#2196f3'
};

// High contrast theme colors
const highContrastColors: ThemeColors = {
  primary: '#ffffff',
  secondary: '#ffff00',
  background: '#000000',
  surface: '#1a1a1a',
  text: '#ffffff',
  textSecondary: '#cccccc',
  border: '#ffffff',
  error: '#ff0000',
  warning: '#ffff00',
  success: '#00ff00',
  info: '#00ffff'
};

// Helper function to detect system theme preference
const getSystemThemePreference = (): ThemeMode => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches 
      ? ThemeMode.DARK 
      : ThemeMode.LIGHT;
  }
  return ThemeMode.LIGHT; // Default to light if can't detect
};

export const createTheme = (mode: ThemeMode, highContrast = false): Theme => {
  // Handle AUTO mode by detecting system preference
  const effectiveMode = mode === ThemeMode.AUTO ? getSystemThemePreference() : mode;
  
  const colors = highContrast 
    ? highContrastColors 
    : effectiveMode === ThemeMode.DARK 
      ? darkColors 
      : lightColors;

  return {
    mode: effectiveMode as 'light' | 'dark' | 'auto',
    colors,
    typography: {
      fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
      fontSize: {
        small: '12px',
        medium: '14px',
        large: '16px'
      }
    },
    spacing: {
      xs: '4px',
      sm: '8px',
      md: '16px',
      lg: '24px',
      xl: '32px'
    }
  };
};

// Theme utilities
export const getThemeColors = (mode: ThemeMode, highContrast = false): ThemeColors => {
  if (highContrast) return highContrastColors;
  return mode === ThemeMode.DARK ? darkColors : lightColors;
};

export const getContrastColor = (backgroundColor: string): string => {
  // Simple contrast calculation
  const hex = backgroundColor.replace('#', '');
  const r = parseInt(hex.substr(0, 2), 16);
  const g = parseInt(hex.substr(2, 2), 16);
  const b = parseInt(hex.substr(4, 2), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128 ? '#000000' : '#ffffff';
};

// CSS variables for dynamic theming
export const generateCSSVariables = (theme: Theme): Record<string, string> => {
  return {
    '--color-primary': theme.colors.primary,
    '--color-secondary': theme.colors.secondary,
    '--color-background': theme.colors.background,
    '--color-surface': theme.colors.surface,
    '--color-text': theme.colors.text,
    '--color-text-secondary': theme.colors.textSecondary,
    '--color-border': theme.colors.border,
    '--color-error': theme.colors.error,
    '--color-warning': theme.colors.warning,
    '--color-success': theme.colors.success,
    '--color-info': theme.colors.info,
    '--font-family': theme.typography.fontFamily,
    '--font-size-small': theme.typography.fontSize.small,
    '--font-size-medium': theme.typography.fontSize.medium,
    '--font-size-large': theme.typography.fontSize.large,
    '--spacing-xs': theme.spacing.xs,
    '--spacing-sm': theme.spacing.sm,
    '--spacing-md': theme.spacing.md,
    '--spacing-lg': theme.spacing.lg,
    '--spacing-xl': theme.spacing.xl
  };
};

// Default themes
export const defaultLightTheme = createTheme(ThemeMode.LIGHT);
export const defaultDarkTheme = createTheme(ThemeMode.DARK);
export const defaultHighContrastTheme = createTheme(ThemeMode.LIGHT, true);
