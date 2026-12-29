import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import pt from '../i18n/locales/pt.json';
import { AdminAuditExportsTab } from '../components/admin/AdminAuditExportsTab';
import { ProfilePage } from '../pages/ProfilePage';
import type {
  AdminExportRecord,
  AuditLogEntry,
  User,
} from '../types';

const mockUseAuth = vi.fn();
const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();
const mockLogout = vi.fn();
const mockUpdateUser = vi.fn();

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

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: (...args: unknown[]) => mockApiPatch(...args),
    delete: vi.fn(),
  },
}));

function makeAxiosError(
  status: number,
  code: string,
  message = 'Error',
  asBlob = false
) {
  const payload = asBlob
    ? new Blob([JSON.stringify({ code, message })], {
        type: 'application/json',
      })
    : { code, message };

  return new AxiosError(message, String(status), undefined, undefined, {
    status,
    statusText: 'Error',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: payload,
  });
}

const BUYER_USER: User = {
  id: 'buyer-1111-2222-3333-444444444444',
  name: 'Jean Buyer',
  email: 'jean@hteasy.test',
  role: 'BUYER',
  emailVerified: true,
  twoFactorEnabled: false,
  marketingEmailsEnabled: true,
  cookieAnalytics: true,
  cookieMarketing: false,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_LOG_PAGE_1: AuditLogEntry = {
  id: 'audit-001',
  actorId: 'admin-001',
  actorRole: 'ADMIN',
  action: 'WITHDRAWAL_REVIEWED',
  targetType: 'WithdrawalRequest',
  targetId: 'wd-1234567890ab',
  ipHash: 'a1b2c3d4e5f67890',
  userAgent: 'Mozilla/5.0',
  metadata: { status: 'APPROVED', amountCents: 5000 },
  createdAt: '2026-12-29T12:00:00.000Z',
  actor: {
    id: 'admin-001',
    name: 'Admin HTEasy',
    email: 'admin@hteasy.test',
    role: 'ADMIN',
  },
};

const SAMPLE_LOG_PAGE_2: AuditLogEntry = {
  id: 'audit-002',
  actorId: null,
  actorRole: null,
  action: 'ACCOUNT_DELETED_ANONYMIZED',
  targetType: 'User',
  targetId: 'usr-9876543210cd',
  ipHash: 'ffeeddccbbaa1122',
  userAgent: null,
  metadata: { reason: 'user_request' },
  createdAt: '2026-12-28T15:30:00.000Z',
  actor: null,
};

const SAMPLE_EXPORT_RECORD: AdminExportRecord = {
  id: 'exp-1111-2222',
  scope: 'ORDERS_SUMMARY',
  format: 'CSV',
  recordCount: 14,
  expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  downloadedAt: null,
  createdAt: '2026-12-29T12:05:00.000Z',
  requestedBy: {
    id: 'admin-001',
    name: 'Admin HTEasy',
    email: 'admin@hteasy.test',
  },
};

describe('Security Block 6 UI: Admin Audit & Controlled Exports + User Data Export & Real Deletion', () => {
  const createObjectUrlSpy = vi.fn(() => 'blob:mock-hteasy-download');
  const revokeObjectUrlSpy = vi.fn();
  const anchorClickSpy = vi.fn();
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    URL.createObjectURL = createObjectUrlSpy;
    URL.revokeObjectURL = revokeObjectUrlSpy;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
      anchorClickSpy
    );
    mockUseAuth.mockReturnValue({
      user: BUYER_USER,
      isLoading: false,
      updateUser: mockUpdateUser,
      logout: mockLogout,
    });
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('renders AdminAuditExportsTab, applies filters and paginates GET /admin/audit-logs', async () => {
    mockApiGet.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/admin/exports') {
        return Promise.resolve({ data: { exports: [SAMPLE_EXPORT_RECORD] } });
      }
      if (url === '/admin/audit-logs') {
        if (config?.params?.page === 2) {
          return Promise.resolve({
            data: {
              logs: [SAMPLE_LOG_PAGE_2],
              pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
            },
          });
        }
        return Promise.resolve({
          data: {
            logs: [SAMPLE_LOG_PAGE_1],
            pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter>
        <AdminAuditExportsTab />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(pt.admin.audit.actions.WITHDRAWAL_REVIEWED)
    ).toBeInTheDocument();
    expect(screen.getByText('Admin HTEasy')).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2 (21 registros)')).toBeInTheDocument();

    // Apply action and targetType filters
    fireEvent.change(screen.getByLabelText(pt.admin.audit.filterAction), {
      target: { value: 'WITHDRAWAL_REVIEWED' },
    });
    fireEvent.change(screen.getByLabelText(pt.admin.audit.filterTargetType), {
      target: { value: 'WithdrawalRequest' },
    });

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith(
        '/admin/audit-logs',
        expect.objectContaining({
          params: expect.objectContaining({
            action: 'WITHDRAWAL_REVIEWED',
            targetType: 'WithdrawalRequest',
            page: 1,
            limit: 20,
          }),
        })
      );
    });

    // Paginate to page 2
    fireEvent.click(screen.getByRole('button', { name: pt.admin.audit.nextPage }));

    expect(
      await screen.findByText(pt.admin.audit.actions.ACCOUNT_DELETED_ANONYMIZED)
    ).toBeInTheDocument();
    expect(screen.getByText('Página 2 de 2 (21 registros)')).toBeInTheDocument();
  });

  it('creates controlled export with in-memory token only (never localStorage), downloads as blob, and shows translated errors', async () => {
    const oneTimeToken = 'one-time-secret-token-9999';
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    mockApiGet.mockImplementation((url: string) => {
      if (url === '/admin/audit-logs') {
        return Promise.resolve({
          data: {
            logs: [SAMPLE_LOG_PAGE_1],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        });
      }
      if (url === '/admin/exports') {
        return Promise.resolve({ data: { exports: [] } });
      }
      if (url === '/admin/exports/exp-999/download') {
        return Promise.resolve({
          data: new Blob(['id,total\n1,100'], { type: 'text/csv' }),
        });
      }
      if (url === '/admin/exports/exp-expired/download') {
        return Promise.reject(
          makeAxiosError(403, 'EXPORT_LINK_EXPIRED', 'Expired')
        );
      }
      if (url === '/admin/exports/exp-used/download') {
        return Promise.reject(
          makeAxiosError(403, 'EXPORT_ALREADY_USED', 'Already used', true)
        );
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    mockApiPost.mockResolvedValueOnce({
      data: {
        export: {
          id: 'exp-999',
          scope: 'WITHDRAWALS_SUMMARY',
          format: 'CSV',
          recordCount: 3,
          expiresAt,
          downloadedAt: null,
          createdAt,
          expiresInSeconds: 300,
        },
        downloadToken: oneTimeToken,
      },
    });

    render(
      <MemoryRouter>
        <AdminAuditExportsTab />
      </MemoryRouter>
    );

    await screen.findByText(pt.admin.exports.title);

    fireEvent.change(screen.getByLabelText(pt.admin.exports.scopeLabel), {
      target: { value: 'WITHDRAWALS_SUMMARY' },
    });
    fireEvent.change(screen.getByLabelText(pt.admin.exports.formatLabel), {
      target: { value: 'CSV' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: pt.admin.exports.createButton })
    );

    const downloadBtn = await screen.findByRole('button', {
      name: pt.admin.exports.downloadNowButton,
    });

    // Token must live strictly in memory, never in browser storage
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(JSON.stringify(window.localStorage)).not.toContain(oneTimeToken);

    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/admin/exports/exp-999/download', {
        params: { token: oneTimeToken },
        responseType: 'blob',
      });
    });

    expect(openSpy).not.toHaveBeenCalled();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-hteasy-download');
    expect(
      await screen.findByText(pt.admin.exports.downloadedNotice)
    ).toBeInTheDocument();

    // Test EXPORT_LINK_EXPIRED (JSON payload) and EXPORT_ALREADY_USED (Blob payload)
    mockApiPost.mockResolvedValueOnce({
      data: {
        export: {
          id: 'exp-expired',
          scope: 'AUDIT_LOGS',
          format: 'JSON',
          recordCount: 2,
          expiresAt,
          downloadedAt: null,
          createdAt,
          expiresInSeconds: 300,
        },
        downloadToken: 'tok-expired',
      },
    });

    fireEvent.click(
      screen.getByRole('button', { name: pt.admin.exports.createButton })
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: pt.admin.exports.downloadNowButton,
      })
    );
    expect(
      await screen.findByText(pt.admin.audit.errors.EXPORT_LINK_EXPIRED)
    ).toBeInTheDocument();

    mockApiPost.mockResolvedValueOnce({
      data: {
        export: {
          id: 'exp-used',
          scope: 'ORDERS_SUMMARY',
          format: 'JSON',
          recordCount: 1,
          expiresAt,
          downloadedAt: null,
          createdAt,
          expiresInSeconds: 300,
        },
        downloadToken: 'tok-used',
      },
    });

    fireEvent.click(
      screen.getByRole('button', { name: pt.admin.exports.createButton })
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: pt.admin.exports.downloadNowButton,
      })
    );
    expect(
      await screen.findByText(pt.admin.audit.errors.EXPORT_ALREADY_USED)
    ).toBeInTheDocument();
  });

  it('downloads personal data via GET /profile/export in ProfilePage privacy tab', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url === '/profile') {
        return Promise.resolve({
          data: { user: BUYER_USER, addresses: [] },
        });
      }
      if (url === '/profile/export') {
        return Promise.resolve({
          data: {
            report: {
              exportedAt: '2026-12-29T12:00:00.000Z',
              account: { id: BUYER_USER.id, email: BUYER_USER.email },
              privateDocuments: [],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter initialEntries={['/profile?tab=privacy']}>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(pt.profile.privacy.reportIncludes)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: pt.profile.privacy.exportButton })
    );

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/profile/export');
    });
    expect(
      await screen.findByText(pt.profile.privacy.exportSuccess)
    ).toBeInTheDocument();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-hteasy-download');
  });

  it('requires consent + password to delete account, displays 409 blocked obligations alert, and logs out on success', async () => {
    mockApiGet.mockResolvedValue({
      data: { user: BUYER_USER, addresses: [] },
    });

    render(
      <MemoryRouter initialEntries={['/profile?tab=privacy']}>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(pt.profile.privacy.retentionFiscal)
    ).toBeInTheDocument();

    const deleteButton = screen.getByRole('button', {
      name: pt.profile.privacy.deactivateButton,
    });
    const consentCheckbox = screen.getByLabelText(
      pt.profile.privacy.deleteConsentLabel
    );
    const passwordInput = screen.getByLabelText(
      pt.profile.privacy.confirmPasswordLabel
    );

    // Disabled until both consent and password are provided
    expect(deleteButton).toBeDisabled();

    fireEvent.change(passwordInput, { target: { value: 'MyPass123!' } });
    expect(deleteButton).toBeDisabled();

    fireEvent.click(consentCheckbox);
    expect(deleteButton).not.toBeDisabled();

    // 409 ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS
    mockApiPost.mockRejectedValueOnce(
      makeAxiosError(
        409,
        'ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS',
        'Pending obligations'
      )
    );

    fireEvent.click(deleteButton);

    expect(
      await screen.findByText(
        pt.profile.errors.ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: pt.profile.privacy.goToOrdersLink })
    ).toHaveAttribute('href', '/orders');
    expect(mockLogout).not.toHaveBeenCalled();

    // Retry when clear of pending obligations -> 200 + logout
    mockApiPost.mockResolvedValueOnce({
      data: { message: 'Account deleted and anonymized.' },
    });

    fireEvent.click(deleteButton);

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith('/profile/privacy/deactivate', {
        password: 'MyPass123!',
      });
    });
    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
    });
  });
});
