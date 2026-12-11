'use client';
import type {} from '@mui/material/themeCssVarsAugmentation';
import { createTheme } from '@mui/material/styles';

const role = (name: string) => `var(--${name})`;
const color = (main: string, contrast: string, hover = main) => ({
  main: role(main),
  light: role(main),
  dark: role(hover),
  contrastText: role(contrast),
});

const theme = createTheme({
  cssVariables: {
    nativeColor: true,
    colorSchemeSelector: '[data-theme="%s"]',
    disableCssColorScheme: true,
  },
  colorSchemes: {
    light: {
      palette: {
        primary: color(
          'action-primary',
          'action-on-primary',
          'action-primary-hover',
        ),
        secondary: color('accent-text', 'surface-page'),
        error: color('status-danger', 'status-danger-bg'),
        warning: color('status-warning', 'status-warning-bg'),
        info: color('status-info', 'status-info-bg'),
        success: color('status-success', 'status-success-bg'),
        background: {
          default: role('surface-page'),
          paper: role('surface-raised'),
        },
        text: {
          primary: role('text-primary'),
          secondary: role('text-secondary'),
          disabled: role('text-secondary'),
        },
        divider: role('border-subtle'),
        Alert: Object.fromEntries(
          Object.entries({
            error: 'danger',
            warning: 'warning',
            info: 'info',
            success: 'success',
          }).flatMap(([severity, status]) => [
            [`${severity}Color`, role(`status-${status}`)],
            [`${severity}IconColor`, role(`status-${status}`)],
            [`${severity}StandardBg`, role(`status-${status}-bg`)],
            [`${severity}FilledBg`, role(`status-${status}`)],
            [`${severity}FilledColor`, role(`status-${status}-bg`)],
          ]),
        ),
        AppBar: {
          defaultBg: role('surface-raised'),
          darkBg: role('surface-raised'),
          darkColor: role('text-primary'),
        },
        Avatar: { defaultBg: role('surface-sunken') },
        Button: {
          inheritContainedBg: role('surface-sunken'),
          inheritContainedHoverBg: role('state-hover'),
        },
        Chip: {
          defaultBorder: role('border-control'),
          defaultAvatarColor: role('text-secondary'),
          defaultIconColor: role('text-secondary'),
        },
        FilledInput: {
          bg: role('surface-sunken'),
          hoverBg: role('state-hover'),
          disabledBg: role('surface-sunken'),
        },
        SnackbarContent: {
          bg: role('surface-sunken'),
          color: role('text-primary'),
        },
        StepConnector: { border: role('border-control') },
        StepContent: { border: role('border-control') },
        TableCell: { border: role('border-subtle') },
        Tooltip: { bg: role('surface-sunken') },
        action: {
          active: role('text-secondary'),
          hover: role('state-hover'),
          selected: role('state-hover'),
          disabled: role('text-secondary'),
          disabledBackground: role('surface-sunken'),
          focus: role('state-hover'),
        },
      },
    },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 50,
          textTransform: 'none',
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: role('surface-sunken'),
          color: role('text-primary'),
          border: `1px solid ${role('border-control')}`,
          padding: '8px',
        },
        arrow: {
          color: role('surface-sunken'),
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        input: {
          border: 'none',
          '&:hover:not($disabled):before': {
            borderBottom: 'none',
          },
          '&:after': {
            borderBottom: 'none',
          },
        },
        root: {
          border: 'none',
          // Remove the borderRadius from here
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        notchedOutline: { borderColor: role('border-control') },
        root: {
          border: 'none',
          '&:not(.MuiInputBase-multiline)': {
            borderRadius: '50px',
          },
        },
      },
    },
  },
  typography: {
    fontFamily: 'var(--font-family-sans)',
    fontWeightLight: 400,
    fontWeightRegular: 400,
    fontWeightMedium: 600,
    fontWeightBold: 600,
  },
});

export type Theme = typeof theme;
export default theme;
