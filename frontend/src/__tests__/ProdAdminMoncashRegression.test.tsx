import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import pt from '../i18n/locales/pt.json';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { SellerWalletTab } from '../components/seller/SellerWalletTab';
import type { SellerWalletSummary, User } from '../types';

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
  const defaultValue =
    typeof fallbackOrOpts === 'string'
      ? fallbackOrOpts
      : typeof fallbackOrOpts?.defaultValue === 'string'
        ? fallbackOrOpts.defaultValue
        : undefined;
  let out = raw ?? defaultValue ?? key;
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

vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({
    mode: 'USD',
    htgRate: 132,
  }),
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
  return new AxiosError(message, String(status), undefined, undefined, {
    status,
    statusText: 'Error',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { code, message },
  });
}

const ADMIN_USER: User = {
  id: 'admin-1111-2222-3333-444444444444',
  name: 'Jean Admin',
  email: 'admin@hteasy.com',
  role: 'ADMIN',
  emailVerified: true,
  twoFactorEnabled: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const BASE_WALLET_SUMMARY: SellerWalletSummary = {
  wallet: {
    currency: 'USD',
    heldCents: 2000,
    availableCents: 5500,
    totalWithdrawnCents: 0,
  },
  limits: {
    minWithdrawalCents: 1000,
    maxDailyWithdrawalCents: 50000,
    dailyUsedCents: 0,
    dailyRemainingCents: 50000,
  },
  security: {
    kycApproved: true,
    twoFactorEnabled: true,
    withdrawalLockedUntil: null,
    isWithdrawalLocked: false,
  },
  payoutAccounts: [],
};

describe('Production Regression UI - Resilient AdminDashboard & MonCash Payout Account Feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: ADMIN_USER,
      isLoading: false,
    });
  });

  it('renders Admin overview, users, and categories even when /admin/orders fails with 500, and displays an isolated error on the Orders tab', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url === '/admin/overview') {
        return Promise.resolve({
          data: {
            overview: {
              totalUsers: 18,
              totalSellers: 4,
              totalProducts: 42,
              totalCategories: 6,
              totalOrders: 9,
              totalRevenueCents: 98000,
              totalPlatformFeesCents: 9800,
            },
          },
        });
      }
      if (url === '/admin/users') {
        return Promise.resolve({
          data: {
            users: [
              {
                id: ADMIN_USER.id,
                name: 'Jean Admin',
                email: 'admin@hteasy.com',
                role: 'ADMIN',
                createdAt: '2026-12-01T00:00:00.000Z',
                _count: { products: 5, orders: 2 },
              },
            ],
          },
        });
      }
      if (url === '/categories') {
        return Promise.resolve({
          data: {
            categories: [
              { id: 'c1', name: 'Eletrônicos', slug: 'eletronicos', _count: { products: 12 } },
              { id: 'c2', name: 'Energia Solar', slug: 'energia-solar', _count: { products: 8 } },
            ],
          },
        });
      }
      if (url === '/admin/orders') {
        return Promise.reject(makeAxiosError(500, 'INTERNAL_ERROR', 'Orders failed'));
      }
      if (url === '/admin/email-usage') {
        return Promise.reject(makeAxiosError(500, 'INTERNAL_ERROR', 'Email usage failed'));
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    // Overview cards and Users tab must populate despite /admin/orders failing
    expect(await screen.findByText('Jean Admin')).toBeInTheDocument();
    expect(screen.getByText('18')).toBeInTheDocument();
    expect(screen.getByText('42 / 6')).toBeInTheDocument();
    expect(screen.getByText('Categorias (2)')).toBeInTheDocument();

    // Switching to Categories shows the 2 loaded categories
    fireEvent.click(screen.getByRole('button', { name: 'Categorias (2)' }));
    expect(await screen.findByText('Eletrônicos')).toBeInTheDocument();
    expect(screen.getByText('Energia Solar')).toBeInTheDocument();

    // Switching to Orders shows the isolated error banner
    fireEvent.click(screen.getByRole('button', { name: 'Todos os pedidos (0)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(pt.admin.errors.GENERIC);
  });

  it('displays visible inline error inside MonCash payout account form on API failure and immediately shows the created account on 201', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url === '/seller/wallet') {
        return Promise.resolve({ data: BASE_WALLET_SUMMARY });
      }
      if (url.startsWith('/seller/withdrawals')) {
        return Promise.resolve({
          data: {
            withdrawals: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
          },
        });
      }
      if (url.startsWith('/seller/escrow')) {
        return Promise.resolve({
          data: {
            entries: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter>
        <SellerWalletTab />
      </MemoryRouter>
    );

    const addAccountBtn = await screen.findByRole('button', {
      name: pt.seller.wallet.addAccountButton,
    });
    fireEvent.click(addAccountBtn);

    fireEvent.change(screen.getByLabelText(pt.seller.wallet.holderNameLabel), {
      target: { value: 'Jean Admin' },
    });
    fireEvent.change(screen.getByLabelText(pt.seller.wallet.walletPhoneLabel), {
      target: { value: '+509 3712-3456' },
    });
    const payoutPwdInput = document.getElementById(
      'payout-current-password'
    ) as HTMLInputElement;
    fireEvent.change(payoutPwdInput, { target: { value: 'WrongPwd' } });

    // 1. Falha com senha incorreta -> erro visível inline dentro do formulário (nunca silencioso)
    mockApiPost.mockRejectedValueOnce(
      makeAxiosError(400, 'INVALID_CURRENT_PASSWORD', 'Wrong password')
    );

    const saveBtn = screen.getByRole('button', {
      name: pt.seller.wallet.saveAccountButton,
    });
    fireEvent.click(saveBtn);

    const inlineErr = await screen.findByTestId('payout-account-form-error');
    expect(inlineErr).toHaveTextContent(pt.financialErrors.INVALID_CURRENT_PASSWORD);
    expect(saveBtn).not.toBeDisabled();

    // 2. Falha com CSRF_INVALID -> erro traduzido visível inline
    mockApiPost.mockRejectedValueOnce(
      makeAxiosError(403, 'CSRF_INVALID', 'Invalid CSRF')
    );
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByTestId('payout-account-form-error')).toHaveTextContent(
        pt.financialErrors.CSRF_INVALID
      );
    });

    // 3. Sucesso 201 -> conta MonCash aparece imediatamente na lista e trava de 48h fica ativa
    const lockUntil = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    mockApiPost.mockResolvedValueOnce({
      data: {
        payoutAccount: {
          id: 'acct-moncash-777',
          channel: 'MONCASH',
          accountLabel: 'MonCash ****3456',
          accountHolderName: 'Jean Admin',
          accountLast4: '3456',
          isDefault: true,
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        withdrawalLockedUntil: lockUntil,
      },
    });
    // Mesmo que o refresh secundário falhe, a conta criada deve continuar visível
    mockApiGet.mockRejectedValueOnce(
      makeAxiosError(500, 'INTERNAL_ERROR', 'Transient refresh error')
    );

    fireEvent.change(payoutPwdInput, {
      target: { value: 'CorrectPassword123' },
    });
    fireEvent.click(saveBtn);

    expect(
      await screen.findByText(pt.seller.wallet.accountSavedSuccess)
    ).toBeInTheDocument();
    expect(screen.getByText('MonCash ****3456')).toBeInTheDocument();
    expect(screen.getByTestId('withdrawal-lock-banner')).toBeInTheDocument();
  });
});
