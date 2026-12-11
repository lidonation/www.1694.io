'use client';
import Typography from '@mui/material/Typography';
import type { SxProps } from '@mui/material/styles';
interface Props {
  children: React.ReactNode;
  sx?: SxProps;
}

export function ModalHeader({ children, sx }: Props) {
  return (
    <Typography
      sx={[
        {
          marginBottom: '8px',
          fontSize: '28px',
          fontWeight: '500',
          textAlign: 'center',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Typography>
  );
}
