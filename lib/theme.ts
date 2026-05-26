export const Colors = {
  primary: '#FF6B35',
  primaryDark: '#AB3500',
  primaryLight: '#FFB59D',
  primaryContainer: '#FFDBD0',

  secondary: '#FFD97D',
  secondaryDark: '#765B06',
  secondaryContainer: '#FFDF96',

  background: '#FFF8F5',
  surface: '#FFFFFF',
  surfaceContainer: '#F5ECE7',
  surfaceContainerHigh: '#EFE6E2',
  surfaceContainerHighest: '#E9E1DC',

  onBackground: '#1E1B18',
  onSurface: '#1E1B18',
  onSurfaceVariant: '#594139',
  onPrimary: '#FFFFFF',

  outline: '#8D7168',
  outlineVariant: '#E1BFB5',

  error: '#BA1A1A',
  errorContainer: '#FFDAD6',

  success: '#2E7D32',
  successLight: '#E8F5E9',

  white: '#FFFFFF',
  black: '#000000',

  // Status colors
  statusReceived: '#FF6B35',
  statusPreparing: '#FFB300',
  statusOutForDelivery: '#2196F3',
  statusDelivered: '#4CAF50',
  statusCancelled: '#F44336',

  // Shadows
  shadowOrange: 'rgba(255, 107, 53, 0.08)',
  shadowDark: 'rgba(0, 0, 0, 0.06)',
};

export const Fonts = {
  headline: {
    fontFamily: 'System',
    fontWeight: '700' as const,
  },
  headlineMedium: {
    fontFamily: 'System',
    fontWeight: '600' as const,
  },
  body: {
    fontFamily: 'System',
    fontWeight: '400' as const,
  },
  label: {
    fontFamily: 'System',
    fontWeight: '600' as const,
  },
  labelSmall: {
    fontFamily: 'System',
    fontWeight: '500' as const,
  },
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  xxxxl: 40,
};

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 999,
};
