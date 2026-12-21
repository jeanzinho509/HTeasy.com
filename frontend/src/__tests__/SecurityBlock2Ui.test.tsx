import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MfaResumeModal } from '../components/security/MfaResumeModal';
import { LoginPage } from '../pages/LoginPage';
import { ContactChangeCard } from '../components/security/ContactChangeCard';
import type { User } from '../types';

const mockUseAuth = vi.fn();
const mockApiPost = vi.fn();

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string) => key,
      i18n: {
        language: 'pt',
        changeLanguage: vi.fn(),
      },
    }),
  };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../lib/api', () => ({
  api: {
    post: (...args: unknown[]) => mockApiPost(...args),
  },
}));

const sampleUser: User = {
  id: 'user-1',
  name: 'Jean Estime',
  email: 'jean@hteasy.com',
  phone: '+509 3700-1111',
  role: 'SELLER',
  twoFactorEnabled: true,
  emailVerified: true,
  phoneVerified: false,
  createdAt: new Date().toISOString(),
};

describe('Security Block 2 UI — 2FA resumption and protected contact change', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows localized MfaResumeModal outside /login and verifies 6-digit code', async () => {
    const verifyMfa = vi.fn().mockResolvedValue(sampleUser);
    const logout = vi.fn().mockResolvedValue(undefined);

    mockUseAuth.mockReturnValue({
      user: sampleUser,
      mfaRequired: true,
      mfaFactorId: 'factor-123',
      verifyMfa,
      logout,
    });

    render(
      <MemoryRouter initialEntries={['/seller']}>
        <MfaResumeModal />
      </MemoryRouter>
    );

    expect(
      screen.getByText('profile.security.mfaResume.title')
    ).toBeInTheDocument();

    const input = screen.getByPlaceholderText('000000');
    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(screen.getByText('profile.security.mfaResume.confirm'));

    await waitFor(() => {
      expect(verifyMfa).toHaveBeenCalledWith('factor-123', '123456');
    });

    fireEvent.click(screen.getByText('profile.security.mfaResume.signOut'));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('hides MfaResumeModal on /login and resumes 2FA directly inside LoginPage', async () => {
    const verifyMfa = vi.fn().mockResolvedValue(sampleUser);
    const logout = vi.fn().mockResolvedValue(undefined);

    mockUseAuth.mockReturnValue({
      user: sampleUser,
      mfaRequired: true,
      mfaFactorId: 'factor-reload-456',
      login: vi.fn(),
      verifyMfa,
      logout,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <MfaResumeModal />
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByText('profile.security.mfaResume.title')
    ).toBeInTheDocument();

    const input = screen.getByPlaceholderText('000000');
    fireEvent.change(input, { target: { value: '654321' } });
    fireEvent.click(screen.getByText('profile.security.mfaResume.confirm'));

    await waitFor(() => {
      expect(verifyMfa).toHaveBeenCalledWith('factor-reload-456', '654321');
    });
  });

  it('runs protected dual-confirmation email change and displays active 48h withdrawal lock', async () => {
    const updateUser = vi.fn();
    const onUserUpdated = vi.fn();
    const futureLock = new Date(
      Date.now() + 48 * 60 * 60 * 1000
    ).toISOString();

    mockUseAuth.mockReturnValue({
      user: { ...sampleUser, withdrawalLockedUntil: futureLock },
      updateUser,
    });

    mockApiPost
      .mockResolvedValueOnce({
        data: {
          requestId: 'req-999',
          type: 'EMAIL',
          expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          devOldCode: '111222',
          devNewCode: '333444',
        },
      })
      .mockResolvedValueOnce({
        data: {
          user: {
            ...sampleUser,
            email: 'novo@hteasy.com',
            withdrawalLockedUntil: futureLock,
          },
          withdrawalLockedUntil: futureLock,
        },
      });

    render(<ContactChangeCard onUserUpdated={onUserUpdated} />);

    expect(screen.getByText('jean@hteasy.com')).toBeInTheDocument();
    expect(
      screen.getByText('profile.security.contactChange.withdrawalLockTitle')
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByLabelText('profile.security.contactChange.newEmailLabel'),
      { target: { value: 'novo@hteasy.com' } }
    );
    fireEvent.change(
      screen.getByLabelText(
        'profile.security.contactChange.currentPasswordLabel'
      ),
      { target: { value: 'Password123!' } }
    );
    fireEvent.click(
      screen.getByText('profile.security.contactChange.requestButton')
    );

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        '/profile/security/contact-change/request',
        {
          type: 'EMAIL',
          newValue: 'novo@hteasy.com',
          currentPassword: 'Password123!',
        }
      );
    });

    expect(screen.getByText('111222')).toBeInTheDocument();
    expect(screen.getByText('333444')).toBeInTheDocument();

    fireEvent.change(
      screen.getByLabelText('profile.security.contactChange.oldCodeLabel'),
      { target: { value: '111222' } }
    );
    fireEvent.change(
      screen.getByLabelText('profile.security.contactChange.newCodeEmailLabel'),
      { target: { value: '333444' } }
    );
    fireEvent.click(
      screen.getByText('profile.security.contactChange.confirmButton')
    );

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        '/profile/security/contact-change/confirm',
        {
          requestId: 'req-999',
          oldCode: '111222',
          newCode: '333444',
        }
      );
      expect(updateUser).toHaveBeenCalledTimes(1);
      expect(onUserUpdated).toHaveBeenCalledTimes(1);
    });

    expect(
      screen.getByText('profile.security.contactChange.successEmail')
    ).toBeInTheDocument();
  });
});
