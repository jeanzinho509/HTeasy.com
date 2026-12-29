import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import pt from '../i18n/locales/pt.json';
import { UnsubscribePage } from '../pages/UnsubscribePage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { RegisterPage } from '../pages/RegisterPage';
import { ProfilePage } from '../pages/ProfilePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { AdminEmailUsageCard } from '../components/admin/AdminEmailUsageCard';
import type { EmailDailyUsageSnapshot, User } from '../types';

const mockUseAuth = vi.fn();
const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();

function resolveKey(
  obj: Record<string, unknown>,
  key: string
): string | undefined {
  const parts = key.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

function mockT(
  key: string,
  fallbackOrOpts?: string | Record<string, unknown>
): string {
  const raw = resolveKey(pt as unknown as Record<string, unknown>, key);
  let out = raw ?? (typeof fallbackOrOpts === 'string' ? fallbackOrOpts : key);
  if (fallbackOrOpts && typeof fallbackOrOpts === 'object') {
    for (const [k, v] of Object.entries(fallbackOrOpts)) {
      if (k === 'defaultValue') continue;
      out = out.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
    }
  }
  return out;
}

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: mockT,
      i18n: { language: 'pt', changeLanguage: vi.fn() },
    }),
  };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: (...args: unknown[]) => mockApiPatch(...args),
    delete: vi.fn(),
  },
}));

function makeAxiosError(status: number, code: string, message = 'Error') {
  return new AxiosError(
    message,
    String(status),
    undefined,
    undefined,
    {
      status,
      statusText: 'Error',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { code, message },
    }
  );
}

describe('Security Block 4 UI — Turnstile, Unsubscribe, Privacy Toggle, Admin Email Quota & 404', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete window.turnstile;
  });

  afterEach(() => {
    delete window.turnstile;
  });

  it('runs full UnsubscribePage flow: skeleton -> GET verify -> confirm click -> POST unsubscribe -> success', async () => {
    let resolveVerify!: (val: unknown) => void;
    const verifyPromise = new Promise((res) => {
      resolveVerify = res;
    });

    mockApiGet.mockReturnValueOnce(verifyPromise);
    mockApiPost.mockResolvedValueOnce({ data: { unsubscribed: true } });

    const token = 'a'.repeat(64);
    render(
      <MemoryRouter initialEntries={[`/unsubscribe?token=${token}`]}>
        <Routes>
          <Route path="/unsubscribe" element={<UnsubscribePage />} />
        </Routes>
      </MemoryRouter>
    );

    // Exibe skeleton enquanto verifica
    expect(screen.getByTestId('unsubscribe-skeleton')).toBeTruthy();

    resolveVerify({
      data: {
        valid: true,
        maskedEmail: 'je***@hteasy.com',
        marketingEmailsEnabled: true,
      },
    });

    await waitFor(() => {
      expect(screen.getByText('je***@hteasy.com')).toBeTruthy();
    });

    expect(mockApiGet).toHaveBeenCalledWith(
      '/notifications/unsubscribe/verify',
      { params: { token } }
    );
    expect(mockApiPost).not.toHaveBeenCalled();

    // Confirma descadastro
    const confirmBtn = screen.getByRole('button', {
      name: pt.unsubscribe.confirmButton,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText(pt.unsubscribe.successTitle)).toBeTruthy();
    });

    expect(mockApiPost).toHaveBeenCalledWith('/notifications/unsubscribe', {
      token,
    });
  });

  it('shows friendly error state on UnsubscribePage when token is invalid', async () => {
    mockApiGet.mockRejectedValueOnce(
      makeAxiosError(400, 'INVALID_UNSUBSCRIBE_TOKEN', 'Invalid token')
    );

    render(
      <MemoryRouter initialEntries={['/unsubscribe?token=invalidtoken']}>
        <Routes>
          <Route path="/unsubscribe" element={<UnsubscribePage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(pt.unsubscribe.invalidTokenTitle)).toBeTruthy();
    });

    expect(
      screen.getByRole('button', { name: pt.unsubscribe.retryButton })
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: pt.unsubscribe.backHomeButton })
    ).toBeTruthy();
  });

  it('sends Turnstile captchaToken and renders translated CAPTCHA_FAILED and RATE_LIMITED errors', async () => {
    const resetMock = vi.fn();
    const removeMock = vi.fn();
    let capturedCallback: ((token: string) => void) | undefined;

    window.turnstile = {
      render: (_container, options) => {
        capturedCallback = options.callback;
        options.callback?.('turnstile-token-123');
        return 'widget-1';
      },
      reset: resetMock,
      remove: removeMock,
    };

    mockApiPost
      .mockRejectedValueOnce(makeAxiosError(400, 'CAPTCHA_FAILED'))
      .mockRejectedValueOnce(makeAxiosError(429, 'RATE_LIMITED'));

    const { unmount } = render(
      <MemoryRouter>
        <ForgotPasswordPage turnstileSiteKey="site-key-test" />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('turnstile-container')).toBeTruthy();
    });

    const emailInput = screen.getByLabelText(pt.auth.emailLabel);
    fireEvent.change(emailInput, { target: { value: 'user@hteasy.com' } });

    const submitBtn = screen.getByRole('button', {
      name: pt.auth.forgotSubmit,
    }) as HTMLButtonElement;
    await waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(pt.auth.errors.CAPTCHA_FAILED)).toBeTruthy();
    });

    expect(mockApiPost).toHaveBeenCalledWith('/auth/forgot-password', {
      email: 'user@hteasy.com',
      captchaToken: 'turnstile-token-123',
    });
    expect(resetMock).toHaveBeenCalledWith('widget-1');

    // Simula novo token apos reset e recebe RATE_LIMITED
    capturedCallback?.('turnstile-token-456');
    await waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(pt.auth.errors.RATE_LIMITED)).toBeTruthy();
    });

    unmount();

    // Verifica tambem RegisterPage enviando captchaToken e mostrando regras da senha
    const mockRegister = vi.fn().mockResolvedValue({
      user: {
        id: 'u-1',
        name: 'Jean',
        email: 'jean@hteasy.com',
        role: 'BUYER',
        createdAt: new Date().toISOString(),
      },
    });
    mockUseAuth.mockReturnValue({
      register: mockRegister,
    });

    render(
      <MemoryRouter>
        <RegisterPage turnstileSiteKey="site-key-test" />
      </MemoryRouter>
    );

    expect(screen.getByText(pt.auth.passwordRulesHint)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(pt.auth.nameLabel), {
      target: { value: 'Jean' },
    });
    fireEvent.change(screen.getByLabelText(pt.auth.emailLabel), {
      target: { value: 'jean@hteasy.com' },
    });
    fireEvent.change(screen.getByLabelText(pt.auth.passwordLabel), {
      target: { value: 'SenhaForte123' },
    });

    fireEvent.click(
      document.getElementById('register-accept-terms') as HTMLInputElement
    );
    fireEvent.click(
      document.getElementById('register-adult-confirmed') as HTMLInputElement
    );

    const registerBtn = screen.getByRole('button', {
      name: pt.auth.registerSubmit,
    }) as HTMLButtonElement;
    await waitFor(() => {
      expect(registerBtn.disabled).toBe(false);
    });
    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'jean@hteasy.com',
          acceptTerms: true,
          isAdultConfirmed: true,
          captchaToken: 'turnstile-token-123',
        })
      );
    });
  });

  it('toggles marketingEmailsEnabled in ProfilePage privacy tab and sends PATCH /profile/privacy', async () => {
    const baseUser: User = {
      id: 'user-1',
      name: 'Maria',
      email: 'maria@hteasy.com',
      role: 'BUYER',
      emailVerified: true,
      cookieAnalytics: true,
      cookieMarketing: false,
      marketingEmailsEnabled: true,
      createdAt: new Date().toISOString(),
    };

    const updateUser = vi.fn();
    mockUseAuth.mockReturnValue({
      user: baseUser,
      isLoading: false,
      updateUser,
      logout: vi.fn(),
    });

    mockApiGet.mockResolvedValueOnce({
      data: { user: baseUser, addresses: [] },
    });
    mockApiPatch.mockResolvedValueOnce({
      data: { user: { ...baseUser, marketingEmailsEnabled: false } },
    });

    render(
      <MemoryRouter initialEntries={['/profile?tab=privacy']}>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
        </Routes>
      </MemoryRouter>
    );

    const checkbox = (await screen.findByLabelText(
      pt.profile.privacy.marketingEmailsTitle
    )) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);

    const saveBtn = screen.getByRole('button', {
      name: pt.profile.privacy.savePreferences,
    });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockApiPatch).toHaveBeenCalledWith('/profile/privacy', {
        cookieAnalytics: true,
        cookieMarketing: false,
        marketingEmailsEnabled: false,
      });
    });
  });

  it('renders NotFoundPage (404) with catalog/home links and zero em dashes', () => {
    const { container } = render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>
    );

    expect(screen.getByText(pt.notFound.title)).toBeTruthy();
    const catalogLink = screen.getByRole('link', {
      name: pt.notFound.catalogButton,
    });
    const homeLink = screen.getByRole('link', {
      name: pt.notFound.homeButton,
    });
    expect(catalogLink.getAttribute('href')).toBe('/catalog');
    expect(homeLink.getAttribute('href')).toBe('/');
    expect(container.textContent).not.toContain('\u2014');
  });

  it('renders AdminEmailUsageCard with quota metrics and paused marketing alert', async () => {
    const snapshot: EmailDailyUsageSnapshot = {
      dateKey: '2026-12-28',
      dailyLimit: 300,
      warnPercent: 80,
      marketingReservePercent: 85,
      totalSent: 260,
      criticalSent: 40,
      transactionalSent: 180,
      marketingSent: 40,
      marketingBlocked: 12,
      fallbackUsed: 3,
      usagePercent: 87,
      marketingPaused: true,
      primaryProvider: 'brevo',
      fallbackConfigured: true,
    };

    mockApiGet.mockResolvedValueOnce({ data: { usage: snapshot } });

    render(<AdminEmailUsageCard />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-email-usage-card')).toBeTruthy();
    });

    expect(screen.getByText('260 / 300 enviados')).toBeTruthy();
    expect(screen.getByText('87% usado')).toBeTruthy();
    expect(
      screen.getByText(
        pt.admin.emailUsage.marketingPausedBanner.replace('{{percent}}', '85')
      )
    ).toBeTruthy();
  });
});
