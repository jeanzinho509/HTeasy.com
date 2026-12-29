import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import pt from '../i18n/locales/pt.json';
import ht from '../i18n/locales/ht.json';
import mobileHt from '../../../mobile/src/i18n/locales/ht.json';
import { getMediaVariantUrl } from '../lib/mediaVariants';
import { BecomeSellerPage } from '../pages/BecomeSellerPage';
import { AdminSellerApplicationsTab } from '../components/admin/AdminSellerApplicationsTab';
import { ProfilePage } from '../pages/ProfilePage';
import type { PrivateDocumentSummary, User } from '../types';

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

const BUYER_USER: User = {
  id: 'buyer-1111-2222-3333-444444444444',
  name: 'Jean Buyer',
  email: 'jean@hteasy.test',
  role: 'BUYER',
  emailVerified: true,
  twoFactorEnabled: true,
  sellerStatus: 'NONE',
  wantsToSell: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_KYC_DOC: PrivateDocumentSummary = {
  id: 'doc-1111-2222-3333-444444444444',
  ownerId: BUYER_USER.id,
  purpose: 'KYC_ID',
  mimeType: 'application/pdf',
  sizeBytes: 245760,
  scanStatus: 'CLEAN',
  createdAt: '2026-12-28T10:00:00.000Z',
};

describe('Security Block 5 UI: WebP 3G variants, private KYC upload/signed URL, error codes & Kreyol fix', () => {
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    openSpy.mockClear();
  });

  it('derives -list.webp and -thumb.webp variants for Block 5 URLs and preserves legacy/video URLs', () => {
    const cloudDetail =
      'https://res.cloudinary.com/hteasy/image/upload/v1735000000/hteasy-products/abc-123-detail.webp';
    expect(getMediaVariantUrl(cloudDetail, 'list')).toBe(
      'https://res.cloudinary.com/hteasy/image/upload/v1735000000/hteasy-products/abc-123-list.webp'
    );
    expect(getMediaVariantUrl(cloudDetail, 'thumb')).toBe(
      'https://res.cloudinary.com/hteasy/image/upload/v1735000000/hteasy-products/abc-123-thumb.webp'
    );
    expect(getMediaVariantUrl(cloudDetail, 'detail')).toBe(cloudDetail);

    const localDetail =
      'http://localhost:4000/uploads/9f4f23aa-detail.webp?v=1';
    expect(getMediaVariantUrl(localDetail, 'list')).toBe(
      'http://localhost:4000/uploads/9f4f23aa-list.webp?v=1'
    );
    expect(getMediaVariantUrl(localDetail, 'thumb')).toBe(
      'http://localhost:4000/uploads/9f4f23aa-thumb.webp?v=1'
    );

    const legacyJpg =
      'https://res.cloudinary.com/hteasy/image/upload/v1700000000/hteasy-products/old-photo.jpg';
    expect(getMediaVariantUrl(legacyJpg, 'list')).toBe(legacyJpg);
    expect(getMediaVariantUrl(legacyJpg, 'thumb')).toBe(legacyJpg);

    const videoUrl =
      'https://res.cloudinary.com/hteasy/video/upload/v1735000000/hteasy-products/demo.mp4';
    expect(getMediaVariantUrl(videoUrl, 'thumb')).toBe(videoUrl);
    expect(getMediaVariantUrl(null, 'list')).toBe('');
  });

  it('lists existing KYC documents, uploads a private KYC document, and opens an on-demand 120s signed URL without persisting it', async () => {
    mockUseAuth.mockReturnValue({
      user: BUYER_USER,
      isLoading: false,
      aal: 'aal2',
      refreshUser: vi.fn(),
    });

    mockApiGet.mockImplementation((url: string) => {
      if (url === '/seller-applications/me') {
        return Promise.resolve({
          data: {
            role: 'BUYER',
            wantsToSell: true,
            sellerStatus: 'NONE',
            emailVerified: true,
            twoFactorEnabled: true,
            application: null,
          },
        });
      }
      if (url === '/uploads/private-document') {
        return Promise.resolve({ data: { documents: [SAMPLE_KYC_DOC] } });
      }
      if (url === `/uploads/private-document/${SAMPLE_KYC_DOC.id}/signed-url`) {
        return Promise.resolve({
          data: {
            url: 'https://res.cloudinary.com/hteasy/raw/authenticated/s--abc--/kyc-temp.pdf',
            expiresAt: '2026-12-28T10:02:00.000Z',
            expiresInSeconds: 120,
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    const newDoc: PrivateDocumentSummary = {
      ...SAMPLE_KYC_DOC,
      id: 'doc-9999-2222-3333-444444444444',
      mimeType: 'image/webp',
      sizeBytes: 120400,
    };
    mockApiPost.mockResolvedValueOnce({ data: { document: newDoc } });

    render(
      <MemoryRouter>
        <BecomeSellerPage />
      </MemoryRouter>
    );

    // Lista carregada via GET /uploads/private-document
    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith(
        '/uploads/private-document',
        undefined
      );
    });

    expect(
      await screen.findByText(pt.kyc.purposes.KYC_ID)
    ).toBeInTheDocument();

    // Upload de documento KYC (POST /uploads/private-document)
    const fileInput = screen.getByLabelText(pt.kyc.uploadButton);
    const pdfFile = new File(['%PDF-1.4 safe content'], 'id-card.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        '/uploads/private-document',
        expect.any(FormData),
        expect.objectContaining({
          onUploadProgress: expect.any(Function),
        })
      );
    });

    const sentForm = mockApiPost.mock.calls[0][1] as FormData;
    expect(sentForm.get('purpose')).toBe('KYC_ID');
    expect(await screen.findByText(pt.kyc.uploadSuccess)).toBeInTheDocument();

    // Visualizacao sob demanda gera URL assinada e abre com noopener,noreferrer
    const viewButtons = screen.getAllByRole('button', {
      name: pt.kyc.viewDocument,
    });
    fireEvent.click(viewButtons[1]);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith(
        `/uploads/private-document/${SAMPLE_KYC_DOC.id}/signed-url`
      );
    });

    expect(openSpy).toHaveBeenCalledWith(
      'https://res.cloudinary.com/hteasy/raw/authenticated/s--abc--/kyc-temp.pdf',
      '_blank',
      'noopener,noreferrer'
    );
    expect(window.localStorage.length).toBe(0);
  });

  it('displays translated errors for INVALID_FILE_TYPE, MALWARE_DETECTED, and UNTRUSTED_MEDIA_URL', async () => {
    mockUseAuth.mockReturnValue({
      user: BUYER_USER,
      isLoading: false,
      aal: 'aal2',
      refreshUser: vi.fn(),
      updateUser: vi.fn(),
    });

    mockApiGet.mockImplementation((url: string) => {
      if (url === '/seller-applications/me') {
        return Promise.resolve({
          data: {
            role: 'BUYER',
            wantsToSell: true,
            sellerStatus: 'NONE',
            emailVerified: true,
            twoFactorEnabled: true,
            application: null,
          },
        });
      }
      if (url === '/uploads/private-document') {
        return Promise.resolve({ data: { documents: [] } });
      }
      if (url === '/profile') {
        return Promise.resolve({ data: { user: BUYER_USER, addresses: [] } });
      }
      return Promise.resolve({ data: {} });
    });

    // 1. Pre-validacao no cliente bloqueia tipo nao permitido -> INVALID_FILE_TYPE
    const firstRender = render(
      <MemoryRouter>
        <BecomeSellerPage />
      </MemoryRouter>
    );

    const fileInput1 = await screen.findByLabelText(pt.kyc.uploadButton);
    const badFile = new File(['<svg></svg>'], 'xss.svg', {
      type: 'image/svg+xml',
    });
    fireEvent.change(fileInput1, { target: { files: [badFile] } });

    expect(
      await screen.findByText(pt.upload.errors.INVALID_FILE_TYPE)
    ).toBeInTheDocument();
    expect(mockApiPost).not.toHaveBeenCalled();
    firstRender.unmount();

    // 2. Resposta da API com MALWARE_DETECTED exibe erro traduzido
    const secondRender = render(
      <MemoryRouter>
        <BecomeSellerPage />
      </MemoryRouter>
    );

    const fileInput2 = await screen.findByLabelText(pt.kyc.uploadButton);
    mockApiPost.mockRejectedValueOnce(makeAxiosError(400, 'MALWARE_DETECTED'));
    const suspiciousPdf = new File(['%PDF-1.4 /JavaScript'], 'evil.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput2, { target: { files: [suspiciousPdf] } });

    expect(
      await screen.findByText(pt.upload.errors.MALWARE_DETECTED)
    ).toBeInTheDocument();

    secondRender.unmount();

    // 3. Resposta UNTRUSTED_MEDIA_URL ao salvar perfil traduz corretamente
    mockApiPatch.mockRejectedValueOnce(
      makeAxiosError(400, 'UNTRUSTED_MEDIA_URL')
    );

    render(
      <MemoryRouter initialEntries={['/profile?tab=info']}>
        <ProfilePage />
      </MemoryRouter>
    );

    const saveBtn = await screen.findByRole('button', {
      name: pt.profile.info.saveButton,
    });
    fireEvent.click(saveBtn);

    expect(
      await screen.findByText(pt.upload.errors.UNTRUSTED_MEDIA_URL)
    ).toBeInTheDocument();
  });

  it('allows Admin in AdminSellerApplicationsTab to list candidate KYC docs and open 120s signed URL', async () => {
    const candidateId = 'cand-1111-2222-3333-444444444444';
    const candidateDoc: PrivateDocumentSummary = {
      ...SAMPLE_KYC_DOC,
      id: 'cand-doc-1111-2222-3333-444444444444',
      ownerId: candidateId,
    };

    mockApiGet.mockImplementation(
      (url: string, config?: { params?: { ownerId?: string } }) => {
        if (url === '/seller-applications/admin') {
          return Promise.resolve({
            data: {
              applications: [
                {
                  id: 'app-1',
                  userId: candidateId,
                  storeName: 'Boutik Lakay',
                  storeDescription: 'Produtos locais de qualidade no Haiti',
                  businessPhone: '+509 3712-3456',
                  businessAddress: 'Rue 12, Delmas',
                  city: 'Port-au-Prince',
                  country: 'Haiti',
                  documentType: 'CIN',
                  documentLast4: '9876',
                  status: 'UNDER_REVIEW',
                  submittedAt: '2026-12-28T09:00:00.000Z',
                  user: {
                    id: candidateId,
                    name: 'Marie Seller',
                    email: 'marie@hteasy.test',
                    role: 'BUYER',
                    emailVerified: true,
                    twoFactorEnabled: true,
                    createdAt: '2026-12-01T09:00:00.000Z',
                  },
                },
              ],
            },
          });
        }
        if (
          url === '/uploads/private-document' &&
          config?.params?.ownerId === candidateId
        ) {
          return Promise.resolve({ data: { documents: [candidateDoc] } });
        }
        if (
          url === `/uploads/private-document/${candidateDoc.id}/signed-url`
        ) {
          return Promise.resolve({
            data: {
              url: 'https://res.cloudinary.com/hteasy/raw/authenticated/s--admin--/cand.pdf',
              expiresAt: '2026-12-28T10:02:00.000Z',
              expiresInSeconds: 120,
            },
          });
        }
        return Promise.reject(new Error(`Unexpected GET ${url}`));
      }
    );

    render(<AdminSellerApplicationsTab />);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/uploads/private-document', {
        params: { ownerId: candidateId },
      });
    });

    const viewBtn = await screen.findByRole('button', {
      name: pt.kyc.viewDocument,
    });
    fireEvent.click(viewBtn);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith(
        `/uploads/private-document/${candidateDoc.id}/signed-url`
      );
    });

    expect(openSpy).toHaveBeenCalledWith(
      'https://res.cloudinary.com/hteasy/raw/authenticated/s--admin--/cand.pdf',
      '_blank',
      'noopener,noreferrer'
    );
  });

  it('confirms Dezinbskripsyon typo is completely absent from ht.json (web and mobile)', () => {
    expect(JSON.stringify(ht)).not.toMatch(/dezinbskripsyon/i);
    expect(JSON.stringify(mobileHt)).not.toMatch(/dezinbskripsyon/i);
    expect(ht.unsubscribe.title).toContain('Dezenskripsyon');
    expect(mobileHt.unsubscribe.title).toContain('Dezenskripsyon');
  });
});
