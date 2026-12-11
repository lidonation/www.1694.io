import { test, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button, TextField, Paper, Alert, Tooltip } from '@mui/material';
import { AppThemeProvider } from '@/components/providers/AppThemeProvider';
import theme from '@/assets/theme';

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

test('MUI aliases semantic roles with native CSS color support and no second scheme', () => {
  expect(theme.vars).toBeDefined();
  expect(theme.palette.primary.main).toBe('var(--action-primary)');
  expect(theme.palette.primary.contrastText).toBe('var(--action-on-primary)');
  expect(theme.palette.background.default).toBe('var(--surface-page)');
  expect(theme.palette.background.paper).toBe('var(--surface-raised)');
  expect(theme.palette.text.primary).toBe('var(--text-primary)');
  expect(theme.palette.text.secondary).toBe('var(--text-secondary)');
  expect(theme.palette.divider).toBe('var(--border-subtle)');
  expect(theme.palette.Alert.errorColor).toBe('var(--status-danger)');
  expect(theme.palette.Alert.errorStandardBg).toBe('var(--status-danger-bg)');
  expect(theme.palette.SnackbarContent.color).toBe('var(--text-primary)');
  expect(Object.keys(theme.colorSchemes!)).toEqual(['light']);
  const css = JSON.stringify(theme.generateStyleSheets());
  expect(css).toContain('var(--action-primary)');
  expect(css).toContain('var(--surface-raised)');
});

test('mounted MUI controls do not override the stored theme or create MUI preferences', () => {
  localStorage.setItem('1694.preferences', '{"v":1,"theme":"dark"}');
  document.documentElement.dataset.theme = 'dark';
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  render(
    <AppThemeProvider>
      <Paper>
        <Button variant="contained">Action</Button>
        <TextField label="Name" />
        <Alert severity="success">Saved</Alert>
        <Tooltip title="Help">
          <button>Details</button>
        </Tooltip>
      </Paper>
    </AppThemeProvider>,
  );
  expect(screen.getByRole('button', { name: 'Action' })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Name' })).toBeVisible();
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(writes).not.toHaveBeenCalled();
  writes.mockRestore();
});
