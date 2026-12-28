import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SellerWalletTab } from '../components/seller/SellerWalletTab';
import { OrdersPage } from '../pages/OrdersPage';
import { PaymentCheckoutPage } from '../pages/PaymentCheckoutPage';
import { AdminWithdrawalsTab } from '../components/admin/AdminWithdrawalsTab';
import { AdminRefundsTab } from '../components/admin/AdminRefundsTab';
import type {
  Order,
  PaymentStatusResponse,
  RefundRequest,
  SellerWalletSummary,
  User,
  WithdrawalRequest,
} from '../types';

const mockUseAuth = vi.fn();
const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const mockT = (key: string, opts?: Record<string, unknown>) =>
  opts?.amount ? `${key}:${String(opts.amount)}` : key;
const mockI18n = {
  language: 'pt',
  changeLanguage: vi.fn(),
};

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: mockT,
      i18n: mockI18n,
    }),
  };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({
    mode: 'USD',
    setMode: vi.fn(),
    htgRate: 132,
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: (...args: unknown[]) => mockApiPatch(...args),
  },
}));

const sellerUser: User = {
  id: 'seller-1',
  name: 'Boutique Lakay',
  email: 'seller@hteasy.com',
  role: 'SELLER',
  twoFactorEnabled: true,
  emailVerified: true,
  createdAt: new Date().toISOString(),
};

const buyerUser: User = {
  id: 'buyer-1',
  name: 'Marie Claire',
  email: 'buyer@hteasy.com',
  role: 'BUYER',
  emailVerified: true,
  createdAt: new Date().toISOString(),
};

const payoutAccount = {
  id: 'acc-1',
  channel: 'MONCASH' as const,
  accountLabel: 'MonCash Principal',
  accountHolderName: 'Boutique Lakay',
  accountLast4: '4321',
  isDefault: true,
  isActive: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function makeWalletSummary(
  overrides?: Partial<SellerWalletSummary['security']>
): SellerWalletSummary {
  return {
    wallet: {
      currency: 'USD',
      heldCents: 25000,
      availableCents: 12000,
      totalWithdrawnCents: 5000,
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
      ...overrides,
    },
    payoutAccounts: [payoutAccount],
  };
}

function makeOrder(overrides?: Partial<Order>): Order {
  return {
    id: 'order-12345678',
    status: 'PAID',
    fulfillmentType: 'DELIVERY',
    isGiftForOther: false,
    recipientName: 'Paul Jean',
    recipientPhone: '+509 3700-0000',
    recipientNote: null,
    pickupCode: null,
    pickedUpAt: null,
    subtotalCents: 4500,
    shippingCents: 500,
    platformFeeCents: 450,
    sellerPayoutCents: 4050,
    totalCents: 5000,
    shippingAddress: 'Delmas 33, Port-au-Prince',
    createdAt: new Date().toISOString(),
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        quantity: 1,
        unitPriceCents: 4500,
        product: {
          id: 'prod-1',
          title: 'Radio Solaire',
          slug: 'radio-solaire',
          images: [],
        },
      },
    ],
    payment: {
      id: 'pay-1',
      orderId: 'order-12345678',
      provider: 'MONCASH',
      mode: 'sandbox',
      status: 'SUCCEEDED',
      amountCents: 5000,
      currency: 'USD',
      chargedAmountCents: 5000,
      exchangeRate: 132,
      platformFeeCents: 450,
      sellerPayoutCents: 4050,
      externalId: 'SIM-EXT-123',
      failureReason: null,
      paidAt: new Date().toISOString(),
      refundedAt: null,
      createdAt: new Date().toISOString(),
    },
    shipment: {
      id: 'ship-1',
      orderId: 'order-12345678',
      carrier: null,
      trackingCode: null,
      status: 'PREPARING',
      estimatedDelivery: null,
      shippedAt: null,
      deliveredAt: null,
    },
    ...overrides,
  };
}

describe('Security Block 3.2 UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows held vs available escrow balances and disables withdrawals when 48h lock is active', async () => {
    const lockedUntil = new Date(
      Date.now() + 48 * 60 * 60 * 1000
    ).toISOString();

    mockUseAuth.mockReturnValue({
      user: sellerUser,
      isLoading: false,
    });

    mockApiGet.mockImplementation((url: string) => {
      if (url === '/seller/wallet') {
        return Promise.resolve({
          data: makeWalletSummary({
            isWithdrawalLocked: true,
            withdrawalLockedUntil: lockedUntil,
          }),
        });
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

    render(<SellerWalletTab />);

    await waitFor(() => {
      expect(screen.getByTestId('wallet-held-balance')).toHaveTextContent(
        '$250.00'
      );
    });
    expect(screen.getByTestId('wallet-available-balance')).toHaveTextContent(
      '$120.00'
    );
    expect(screen.getByTestId('withdrawal-lock-banner')).toBeInTheDocument();
    expect(screen.getByTestId('request-withdrawal-btn')).toBeDisabled();
  });

  it('sends Idempotency-Key on seller withdrawal and reuses the same key after a network drop', async () => {
    mockUseAuth.mockReturnValue({
      user: sellerUser,
      isLoading: false,
    });

    mockApiGet.mockImplementation((url: string) => {
      if (url === '/seller/wallet') {
        return Promise.resolve({ data: makeWalletSummary() });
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

    mockApiPost
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({
        data: {
          withdrawal: {
            id: 'w-created',
            sellerId: sellerUser.id,
            payoutAccountId: 'acc-1',
            channel: 'MONCASH',
            amountCents: 2500,
            currency: 'USD',
            status: 'PENDING',
            createdAt: new Date().toISOString(),
            payoutAccount,
          },
          wallet: {
            heldCents: 25000,
            availableCents: 9500,
            totalWithdrawnCents: 5000,
          },
        },
      });

    render(<SellerWalletTab />);

    await waitFor(() => {
      expect(screen.getByTestId('request-withdrawal-btn')).not.toBeDisabled();
    });

    fireEvent.change(screen.getByLabelText('seller.wallet.amountUsdLabel'), {
      target: { value: '25.00' },
    });
    fireEvent.change(
      screen.getByLabelText('seller.wallet.currentPasswordLabel'),
      { target: { value: 'Password123!' } }
    );

    fireEvent.click(screen.getByTestId('request-withdrawal-btn'));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledTimes(1);
    });

    const firstCall = mockApiPost.mock.calls[0];
    const firstKey = firstCall[2]?.headers?.['Idempotency-Key'] as string;
    expect(firstCall[0]).toBe('/seller/withdrawals');
    expect(firstCall[1]).toEqual({
      payoutAccountId: 'acc-1',
      amountCents: 2500,
      currentPassword: 'Password123!',
    });
    expect(firstKey).toMatch(UUID_V4_RE);

    // Retry same payload after transient network failure
    fireEvent.click(screen.getByTestId('request-withdrawal-btn'));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledTimes(2);
    });

    const secondKey = mockApiPost.mock.calls[1][2]?.headers?.[
      'Idempotency-Key'
    ] as string;
    expect(secondKey).toBe(firstKey);
  });

  it('submits buyer refund request with Idempotency-Key and renders returned status from API', async () => {
    const order = makeOrder();
    const returnedRefund: RefundRequest = {
      id: 'ref-1',
      orderId: order.id,
      paymentId: 'pay-1',
      requestedById: buyerUser.id,
      reason: 'Produto chegou com defeito na bateria',
      amountCents: 5000,
      status: 'PENDING_ADMIN',
      autoApproved: false,
      reviewNote: null,
      createdAt: new Date().toISOString(),
    };

    mockUseAuth.mockReturnValue({
      user: buyerUser,
      isLoading: false,
    });

    let persistedRefund: RefundRequest | null = null;

    mockApiGet.mockImplementation((url: string) => {
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            orders: [
              persistedRefund
                ? { ...order, refundRequest: persistedRefund }
                : order,
            ],
          },
        });
      }
      if (url.startsWith('/refunds/mine')) {
        return Promise.resolve({
          data: {
            refunds: persistedRefund ? [persistedRefund] : [],
            pagination: {
              page: 1,
              limit: 50,
              total: persistedRefund ? 1 : 0,
              totalPages: 1,
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    mockApiPost.mockImplementationOnce(() => {
      persistedRefund = returnedRefund;
      return Promise.resolve({
        data: {
          refundRequest: returnedRefund,
          autoRefunded: false,
        },
      });
    });

    render(
      <MemoryRouter initialEntries={['/orders']}>
        <OrdersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText('orders.refund.requestButton')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('orders.refund.requestButton'));
    fireEvent.change(screen.getByLabelText('orders.refund.reasonLabel'), {
      target: { value: 'Produto chegou com defeito na bateria' },
    });
    fireEvent.click(screen.getByText('orders.refund.submitButton'));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledTimes(1);
    });

    const [postUrl, postBody, postConfig] = mockApiPost.mock.calls[0];
    expect(postUrl).toBe('/refunds');
    expect(postBody).toEqual({
      orderId: order.id,
      reason: 'Produto chegou com defeito na bateria',
    });
    expect(postConfig?.headers?.['Idempotency-Key']).toMatch(UUID_V4_RE);

    await waitFor(() => {
      expect(
        screen.getByTestId(`refund-status-${order.id}`)
      ).toHaveTextContent('orders.refund.statuses.PENDING_ADMIN');
    });
  });

  it('recovers interrupted payment status without auto-charging and allows manual re-check', async () => {
    const order = makeOrder({
      id: 'order-123',
      status: 'PENDING',
      payment: {
        ...makeOrder().payment!,
        orderId: 'order-123',
        status: 'PENDING',
        paidAt: null,
      },
    });

    const confirmingStatus: PaymentStatusResponse = {
      orderId: 'order-123',
      orderStatus: 'PENDING',
      recoveryState: 'CONFIRMING',
      payment: {
        id: 'pay-1',
        provider: 'MONCASH',
        mode: 'sandbox',
        status: 'PENDING',
        amountCents: 5000,
        currency: 'USD',
        chargedAmountCents: 5000,
        exchangeRate: 132,
        failureReason: null,
        paidAt: null,
        refundedAt: null,
        updatedAt: new Date().toISOString(),
      },
      checkedAt: new Date().toISOString(),
    };

    const notChargedStatus: PaymentStatusResponse = {
      ...confirmingStatus,
      recoveryState: 'NOT_CHARGED',
    };

    mockUseAuth.mockReturnValue({
      user: buyerUser,
      isLoading: false,
    });

    let statusCallCount = 0;
    mockApiGet.mockImplementation((url: string) => {
      if (url === '/orders/order-123') {
        return Promise.resolve({ data: { order } });
      }
      if (url === '/payments/methods') {
        return Promise.resolve({
          data: {
            mode: 'sandbox',
            baseCurrency: 'USD',
            htgExchangeRate: 132,
            methods: [
              {
                provider: 'MONCASH',
                region: 'HAITI_LOCAL',
                supportedCurrencies: ['HTG'],
                defaultCurrency: 'HTG',
                requiresPhone: true,
                requiresCardDetails: false,
              },
            ],
          },
        });
      }
      if (url === '/payments/order-123/status') {
        statusCallCount += 1;
        return Promise.resolve({
          data: statusCallCount === 1 ? confirmingStatus : notChargedStatus,
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter initialEntries={['/payment/order-123']}>
        <Routes>
          <Route path="/payment/:orderId" element={<PaymentCheckoutPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('payment-recovery-banner')
      ).toHaveTextContent('payment.recovery.confirmingTitle');
    });

    expect(statusCallCount).toBe(1);
    expect(mockApiPost).not.toHaveBeenCalled();

    // While CONFIRMING, payment charge buttons are locked/hidden
    expect(screen.queryByText('payment.declineButton')).not.toBeInTheDocument();

    // Manual re-check transitions cleanly to NOT_CHARGED without auto-charging
    fireEvent.click(screen.getByText('payment.recovery.checkAgainButton'));

    await waitFor(() => {
      expect(statusCallCount).toBe(2);
      expect(
        screen.getByTestId('payment-recovery-banner')
      ).toHaveTextContent('payment.recovery.notChargedPendingTitle');
    });
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it('approves and rejects withdrawals and refunds inside admin queues', async () => {
    const withdrawals: WithdrawalRequest[] = [
      {
        id: 'w-1',
        sellerId: 'seller-1',
        payoutAccountId: 'acc-1',
        channel: 'MONCASH',
        amountCents: 3000,
        currency: 'USD',
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        payoutAccount,
        seller: {
          id: 'seller-1',
          name: 'Boutique Lakay',
          email: 'seller@hteasy.com',
          sellerStatus: 'APPROVED',
        },
      },
      {
        id: 'w-2',
        sellerId: 'seller-2',
        payoutAccountId: 'acc-2',
        channel: 'BANK_ACCOUNT',
        amountCents: 5000,
        currency: 'USD',
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        payoutAccount: {
          ...payoutAccount,
          id: 'acc-2',
          channel: 'BANK_ACCOUNT',
          accountLabel: 'Sogebank',
          accountLast4: '9988',
        },
        seller: {
          id: 'seller-2',
          name: 'Tech Haiti',
          email: 'tech@hteasy.com',
          sellerStatus: 'APPROVED',
        },
      },
    ];

    const refunds: RefundRequest[] = [
      {
        id: 'r-1',
        orderId: 'ord-aaaa1111',
        paymentId: 'pay-1',
        requestedById: 'buyer-1',
        reason: 'Item avariado no transporte',
        amountCents: 4000,
        status: 'PENDING_ADMIN',
        autoApproved: false,
        createdAt: new Date().toISOString(),
        order: {
          id: 'ord-aaaa1111',
          status: 'SHIPPED',
          fulfillmentType: 'DELIVERY',
          totalCents: 4000,
          createdAt: new Date().toISOString(),
        },
        requestedBy: {
          id: 'buyer-1',
          name: 'Marie Claire',
          email: 'buyer@hteasy.com',
        },
      },
      {
        id: 'r-2',
        orderId: 'ord-bbbb2222',
        paymentId: 'pay-2',
        requestedById: 'buyer-2',
        reason: 'Mudei de ideia apos entrega',
        amountCents: 2000,
        status: 'PENDING_ADMIN',
        autoApproved: false,
        createdAt: new Date().toISOString(),
        order: {
          id: 'ord-bbbb2222',
          status: 'DELIVERED',
          fulfillmentType: 'DELIVERY',
          totalCents: 2000,
          createdAt: new Date().toISOString(),
        },
        requestedBy: {
          id: 'buyer-2',
          name: 'Joseph Pierre',
          email: 'joseph@hteasy.com',
        },
      },
    ];

    mockApiGet.mockImplementation((url: string) => {
      if (url.startsWith('/admin/withdrawals')) {
        return Promise.resolve({
          data: {
            withdrawals,
            pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
          },
        });
      }
      if (url.startsWith('/admin/refunds')) {
        return Promise.resolve({
          data: {
            refunds,
            pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    mockApiPatch.mockResolvedValue({ data: {} });

    const { unmount } = render(<AdminWithdrawalsTab />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-withdrawal-w-1')).toBeInTheDocument();
    });

    // Approve w-1
    const approveButtons = screen.getAllByText(
      'admin.withdrawals.approveMarkPaid'
    );
    fireEvent.click(approveButtons[0]);

    await waitFor(() => {
      expect(mockApiPatch).toHaveBeenCalledWith(
        '/admin/withdrawals/w-1/review',
        { decision: 'COMPLETED' }
      );
    });

    // Reject w-2 with mandatory reason
    const rejectButtons = screen.getAllByText('admin.withdrawals.rejectButton');
    fireEvent.click(rejectButtons[1]);
    fireEvent.change(
      screen.getByLabelText('admin.withdrawals.rejectReasonLabelInput'),
      { target: { value: 'Dados bancarios divergentes do KYC' } }
    );
    fireEvent.click(screen.getByText('admin.withdrawals.confirmRejectButton'));

    await waitFor(() => {
      expect(mockApiPatch).toHaveBeenCalledWith(
        '/admin/withdrawals/w-2/review',
        {
          decision: 'REJECTED',
          rejectionReason: 'Dados bancarios divergentes do KYC',
        }
      );
    });

    unmount();

    // AdminRefundsTab
    render(<AdminRefundsTab currentAdminId="admin-99" />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-refund-r-1')).toBeInTheDocument();
    });

    const refundNoteInputs = screen.getAllByLabelText(
      'admin.refunds.reviewNoteLabel'
    );
    fireEvent.change(refundNoteInputs[0], {
      target: { value: 'Foto do dano confirmada' },
    });
    const approveRefundButtons = screen.getAllByText(
      'admin.refunds.approveButton'
    );
    fireEvent.click(approveRefundButtons[0]);

    await waitFor(() => {
      expect(mockApiPatch).toHaveBeenCalledWith('/admin/refunds/r-1/review', {
        decision: 'APPROVED',
        reviewNote: 'Foto do dano confirmada',
      });
    });

    fireEvent.change(refundNoteInputs[1], {
      target: { value: 'Comprovante de entrega assinado validado' },
    });
    const rejectRefundButtons = screen.getAllByText(
      'admin.refunds.rejectButton'
    );
    fireEvent.click(rejectRefundButtons[1]);

    await waitFor(() => {
      expect(mockApiPatch).toHaveBeenCalledWith('/admin/refunds/r-2/review', {
        decision: 'REJECTED',
        reviewNote: 'Comprovante de entrega assinado validado',
      });
    });
  });
});
