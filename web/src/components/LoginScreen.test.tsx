import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const signIn = vi.hoisted(() => vi.fn());
vi.mock('../services/api', () => ({ signIn }));

import { LoginScreen } from './LoginScreen';

beforeEach(() => {
  signIn.mockReset();
});

describe('LoginScreen', () => {
  it('pide correo y contraseña antes de llamar a Supabase', async () => {
    const user = userEvent.setup();
    render(<LoginScreen />);
    await user.click(screen.getByRole('button', { name: /ingresar/i }));
    expect(screen.getByText('Ingresa tu correo y contraseña.')).toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });

  it('las cuentas del piloto rellenan el correo y enfocan la contraseña', async () => {
    const user = userEvent.setup();
    render(<LoginScreen showDemoAccounts />);
    await user.click(screen.getByRole('button', { name: /^Finanzas/ }));
    expect(screen.getByLabelText('Correo')).toHaveValue('finanzas@alphapartners.test');
    expect(screen.getByLabelText('Contraseña')).toHaveFocus();
  });

  it('en producción no lista las cuentas del piloto', () => {
    render(<LoginScreen showDemoAccounts={false} />);
    expect(screen.queryByText(/Cuentas del piloto/)).not.toBeInTheDocument();
    expect(screen.queryByText(/alphapartners\.test/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Finanzas/ })).not.toBeInTheDocument();
  });

  it('envía correo y contraseña', async () => {
    signIn.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<LoginScreen />);
    await user.type(screen.getByLabelText('Correo'), 'gerencia@alphapartners.test');
    await user.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba');
    await user.click(screen.getByRole('button', { name: /ingresar/i }));
    expect(signIn).toHaveBeenCalledWith('gerencia@alphapartners.test', 'clave-de-prueba');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('muestra el error de Supabase y reactiva el botón', async () => {
    signIn.mockRejectedValue(new Error('Correo o contraseña incorrectos.'));
    const user = userEvent.setup();
    render(<LoginScreen />);
    await user.type(screen.getByLabelText('Correo'), 'finanzas@alphapartners.test');
    await user.type(screen.getByLabelText('Contraseña'), 'mala');
    await user.click(screen.getByRole('button', { name: /ingresar/i }));
    expect(await screen.findByText('Correo o contraseña incorrectos.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ingresar/i })).toBeEnabled();
  });
});
