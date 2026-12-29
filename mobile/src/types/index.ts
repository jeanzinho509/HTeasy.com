export type Role = 'BUYER' | 'SELLER' | 'ADMIN';

export type SellerApplicationStatus =
  | 'NONE'
  | 'ONBOARDING_PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED';

export type Currency = 'USD' | 'HTG';

export type FulfillmentType = 'DELIVERY' | 'PICKUP';

export type PaymentProvider =
  | 'MONCASH'
  | 'NATCASH'
  | 'HAITI_CARD'
  | 'STRIPE'
  | 'PAYPAL'
  | 'CASHAPP';

export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';

export type OrderStatus =
  | 'PENDING'
  | 'PAID'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

export type ShipmentStatus =
  | 'PREPARING'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'RETURNED';

export interface User {
  id: string;
  name: string;
  preferredName?: string | null;
  username?: string | null;
  email: string;
  phone?: string | null;
  avatarUrl?: string | null;
  taxAddress?: string | null;
  role: Role;
  preferredPaymentProvider?: PaymentProvider | null;
  locationPermission?: boolean;
  twoFactorEnabled?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  wantsToSell?: boolean;
  sellerStatus?: SellerApplicationStatus;
  withdrawalLockedUntil?: string | null;
  cookieAnalytics?: boolean;
  cookieMarketing?: boolean;
  marketingEmailsEnabled?: boolean;
  termsAcceptedAt?: string | null;
  termsVersion?: string | null;
  privacyPolicyVersion?: string | null;
  isAdultConfirmed?: boolean;
  createdAt: string;
}

export interface Address {
  id: string;
  label: string;
  recipientName: string;
  phone?: string | null;
  street: string;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  country: string;
  type?: 'HOME' | 'WORK' | 'OTHER';
  businessHours?: string | null;
  notes?: string | null;
  isDefault: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  _count?: {
    products: number;
  };
}

export type MediaType = 'IMAGE' | 'VIDEO';

export interface ProductImage {
  id: string;
  url: string;
  mediaType?: MediaType;
  position: number;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  priceCents: number;
  stock: number;
  active: boolean;
  createdAt: string;
  ratingAverage?: number;
  reviewCount?: number;
  category: {
    id: string;
    name: string;
    slug: string;
  };
  seller: {
    id: string;
    name: string;
  };
  images: ProductImage[];
}

export interface CartItem {
  id: string;
  quantity: number;
  product: Product;
}

export interface Cart {
  items: CartItem[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  freeShipping: boolean;
  freeShippingReason?: 'FIRST_ORDER' | 'ORDER_THRESHOLD' | null;
}

export interface PaymentMethodCatalogItem {
  provider: PaymentProvider;
  region: 'HAITI_LOCAL' | 'INTERNATIONAL';
  supportedCurrencies: Currency[];
  defaultCurrency: Currency;
  requiresPhone: boolean;
  requiresCardDetails: boolean;
}

export interface PaymentMethodsResponse {
  methods: PaymentMethodCatalogItem[];
  htgExchangeRate: number;
}

export interface Payment {
  id: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  currency: Currency;
  amountCents: number;
  chargedAmountCents: number;
  exchangeRate?: number | null;
  externalId?: string | null;
  payerPhone?: string | null;
  failureReason?: string | null;
  createdAt: string;
}

export interface Shipment {
  id: string;
  carrier?: string | null;
  trackingCode?: string | null;
  status: ShipmentStatus;
  estimatedDelivery?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
}

export interface OrderItem {
  id: string;
  quantity: number;
  unitPriceCents: number;
  product: {
    id: string;
    title: string;
    slug: string;
    images: ProductImage[];
  };
}

export type EscrowStatus = 'HELD' | 'DISPUTED' | 'RELEASED' | 'REFUNDED';

export type EscrowReleaseReason =
  | 'BUYER_CONFIRMED_RECEIPT'
  | 'PICKUP_CODE_VERIFIED'
  | 'ADMIN_MARKED_DELIVERED'
  | 'AUTO_RELEASE_8_DAYS'
  | 'DISPUTE_REJECTED_MATURED';

export type PayoutChannel = 'MONCASH' | 'NATCASH' | 'BANK_ACCOUNT';

export type WithdrawalStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type RefundRequestStatus =
  | 'PENDING_ADMIN'
  | 'AUTO_APPROVED'
  | 'APPROVED'
  | 'REJECTED';

export type InterruptedPaymentRecoveryState =
  | 'CONFIRMED'
  | 'CONFIRMING'
  | 'NOT_CHARGED'
  | 'REFUNDED';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PayoutAccount {
  id: string;
  channel: PayoutChannel;
  accountLabel: string;
  accountHolderName: string;
  accountLast4: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SellerWalletSummary {
  wallet: {
    currency: Currency;
    heldCents: number;
    availableCents: number;
    totalWithdrawnCents: number;
  };
  limits: {
    minWithdrawalCents: number;
    maxDailyWithdrawalCents: number;
    dailyUsedCents: number;
    dailyRemainingCents: number;
  };
  security: {
    kycApproved: boolean;
    twoFactorEnabled: boolean;
    withdrawalLockedUntil?: string | null;
    isWithdrawalLocked: boolean;
  };
  payoutAccounts: PayoutAccount[];
}

export interface EscrowEntry {
  id: string;
  orderId: string;
  grossCents: number;
  platformFeeCents: number;
  netCents: number;
  status: EscrowStatus;
  releaseAt?: string | null;
  releasedAt?: string | null;
  releaseReason?: EscrowReleaseReason | null;
  refundedAt?: string | null;
  createdAt: string;
  order?: {
    id: string;
    status: OrderStatus;
    fulfillmentType: FulfillmentType;
    createdAt: string;
  };
}

export interface WithdrawalRequest {
  id: string;
  sellerId: string;
  payoutAccountId: string;
  channel: PayoutChannel;
  amountCents: number;
  currency: Currency;
  status: WithdrawalStatus;
  rejectionReason?: string | null;
  reviewedById?: string | null;
  reviewedAt?: string | null;
  processedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  payoutAccount: PayoutAccount;
  seller?: {
    id: string;
    name: string;
    email: string;
    sellerStatus?: SellerApplicationStatus;
  };
  reviewedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface OrderRefundSummary {
  id: string;
  status: RefundRequestStatus;
  reason: string;
  amountCents?: number;
  autoApproved: boolean;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  refundedAt?: string | null;
}

export interface RefundRequest {
  id: string;
  orderId: string;
  paymentId: string;
  requestedById: string;
  reason: string;
  amountCents: number;
  status: RefundRequestStatus;
  autoApproved: boolean;
  reviewedById?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  refundedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  order?: {
    id: string;
    status: OrderStatus;
    fulfillmentType: FulfillmentType;
    totalCents: number;
    createdAt: string;
  };
  payment?: {
    id: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    currency: Currency;
    amountCents: number;
    chargedAmountCents: number;
    paidAt?: string | null;
    refundedAt?: string | null;
  };
  requestedBy?: {
    id: string;
    name: string;
    email: string;
  };
  reviewedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface PaymentStatusResponse {
  orderId: string;
  orderStatus: OrderStatus;
  recoveryState: InterruptedPaymentRecoveryState;
  payment: {
    id: string;
    provider: PaymentProvider;
    mode: string;
    status: PaymentStatus;
    amountCents: number;
    currency: Currency;
    chargedAmountCents: number;
    exchangeRate?: number | null;
    failureReason?: string | null;
    paidAt?: string | null;
    refundedAt?: string | null;
    updatedAt: string;
  };
  refundRequest?: OrderRefundSummary | null;
  checkedAt: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  subtotalCents?: number;
  totalCents: number;
  shippingCents?: number;
  shippingAddress?: string | null;
  fulfillmentType: FulfillmentType;
  isGiftForOther?: boolean;
  recipientName?: string | null;
  recipientPhone?: string | null;
  recipientNote?: string | null;
  pickupCode?: string | null;
  pickedUpAt?: string | null;
  createdAt: string;
  items: OrderItem[];
  payment?: Payment | null;
  shipment?: Shipment | null;
  refundRequest?: OrderRefundSummary | null;
}

export interface SellerStats {
  totalProducts: number;
  activeProducts: number;
  lowStockProducts: number;
  totalOrders: number;
  unitsSold: number;
  revenueCents: number;
  platformFeeCents: number;
  netPayoutCents: number;
  heldCents?: number;
  availableCents?: number;
  totalWithdrawnCents?: number;
}

export interface SellerOrder extends Order {
  buyer: {
    id: string;
    name: string;
    email?: string;
  };
  sellerTotalCents: number;
  sellerFeeCents: number;
  sellerNetCents: number;
}

export interface ReviewMedia {
  id: string;
  url: string;
  mediaType: MediaType;
  position: number;
}

export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  rating: number;
  comment?: string | null;
  verifiedPurchase: boolean;
  createdAt: string;
  user: {
    id: string;
    name: string;
    preferredName?: string | null;
    avatarUrl?: string | null;
  };
  media?: ReviewMedia[];
}

export interface ReviewsSummary {
  averageRating: number;
  reviewCount: number;
  distribution: Record<number, number>;
}

export interface ReviewsResponse {
  reviews: ProductReview[];
  summary: ReviewsSummary;
}

export type NotificationType =
  | 'ORDER_CONFIRMED'
  | 'NEW_SALE'
  | 'ORDER_STATUS_UPDATED'
  | 'PROMOTION'
  | 'SYSTEM';

export interface NotificationData {
  orderId?: string;
  route?: string;
  stage?: string;
  pickupCode?: string | null;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: NotificationData | null;
  readAt: string | null;
  createdAt: string;
}

export type DiscountType = 'PERCENTAGE' | 'FIXED_CENTS';

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderCents: number;
  maxUses?: number | null;
  usedCount?: number;
  firstOrderOnly: boolean;
  active?: boolean;
  expiresAt?: string | null;
  createdAt?: string;
}

export interface AppliedCoupon {
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  discountCents: number;
}

export type PrivateDocumentPurpose =
  | 'KYC_ID'
  | 'KYC_SELFIE'
  | 'PROOF_OF_ADDRESS'
  | 'DISPUTE_EVIDENCE';

export type DocumentScanStatus = 'CLEAN' | 'QUARANTINED' | 'SCAN_SKIPPED_DEV';

export interface PrivateDocumentSummary {
  id: string;
  ownerId?: string;
  purpose: PrivateDocumentPurpose;
  mimeType: string;
  sizeBytes: number;
  scanStatus: DocumentScanStatus;
  createdAt: string;
}

export interface PrivateDocumentSignedUrlResponse {
  url: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export type AuditAction =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGOUT'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET_COMPLETED'
  | 'SENSITIVE_CONTACT_CHANGED'
  | 'MFA_ENROLLED'
  | 'MFA_UNENROLLED'
  | 'USER_ROLE_CHANGED'
  | 'USER_STATUS_CHANGED'
  | 'SELLER_APPLICATION_REVIEWED'
  | 'WITHDRAWAL_REQUESTED'
  | 'WITHDRAWAL_REVIEWED'
  | 'REFUND_REQUESTED'
  | 'REFUND_REVIEWED'
  | 'PRIVATE_DOCUMENT_ACCESSED'
  | 'USER_DATA_EXPORTED'
  | 'ADMIN_DATA_EXPORTED'
  | 'ACCOUNT_DELETED_ANONYMIZED'
  | 'TERMS_ACCEPTED';

export interface AuditLogEntry {
  id: string;
  actorId?: string | null;
  actorRole?: string | null;
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  actor?: {
    id: string;
    name: string;
    email: string;
    role: Role;
  } | null;
}

export type AdminExportScope =
  | 'ORDERS_SUMMARY'
  | 'WITHDRAWALS_SUMMARY'
  | 'AUDIT_LOGS';

export type AdminExportFormat = 'JSON' | 'CSV';

export interface AdminExportRecord {
  id: string;
  scope: AdminExportScope;
  format: AdminExportFormat;
  recordCount: number;
  expiresAt: string;
  downloadedAt?: string | null;
  createdAt: string;
  requestedBy?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface AdminExportCreateResponse {
  export: AdminExportRecord & {
    expiresInSeconds: number;
  };
  downloadToken: string;
}