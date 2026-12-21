export type Role = 'BUYER' | 'SELLER' | 'ADMIN';

export type SellerApplicationStatus =
  | 'NONE'
  | 'ONBOARDING_PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED';

export interface MfaFactor {
  id: string;
  type: string;
  friendlyName: string;
  status: 'verified' | 'unverified';
  createdAt: string;
}

export interface SellerApplication {
  id: string;
  userId: string;
  storeName: string;
  storeDescription: string;
  businessPhone: string;
  businessAddress: string;
  city: string;
  country: string;
  documentType?: string | null;
  documentLast4?: string | null;
  status: SellerApplicationStatus;
  rejectionReason?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export type AddressType = 'HOME' | 'WORK' | 'OTHER';

export type OrderStatus =
  | 'PENDING'
  | 'PAID'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

export type FulfillmentType = 'DELIVERY' | 'PICKUP';

export type Currency = 'USD' | 'HTG';

export type PaymentProvider =
  | 'MONCASH'
  | 'NATCASH'
  | 'HAITI_CARD'
  | 'STRIPE'
  | 'PAYPAL'
  | 'CASHAPP';

export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';

export type ShipmentStatus =
  | 'PREPARING'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'RETURNED';

export interface PaymentMethodCatalogItem {
  provider: PaymentProvider;
  region: 'HAITI_LOCAL' | 'INTERNATIONAL';
  supportedCurrencies: Currency[];
  defaultCurrency: Currency;
  requiresPhone: boolean;
  requiresCardDetails: boolean;
}

export interface PaymentMethodsResponse {
  mode: string;
  baseCurrency: 'USD';
  htgExchangeRate: number;
  methods: PaymentMethodCatalogItem[];
}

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
  cookieAnalytics?: boolean;
  cookieMarketing?: boolean;
  createdAt: string;
  wantsToSell?: boolean;
  sellerStatus?: SellerApplicationStatus;
  withdrawalLockedUntil?: string | null;
}

export interface Address {
  id: string;
  label: string;
  recipientName: string;
  phone: string | null;
  street: string;
  city: string;
  state: string | null;
  postalCode: string | null;
  country: string;
  type: AddressType;
  businessHours: string | null;
  notes: string | null;
  isDefault: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  _count?: {
    products: number;
  };
}

export interface ProductImage {
  id: string;
  url: string;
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
  ratingAverage?: number;
  reviewCount?: number;
  createdAt: string;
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
  productId: string;
  quantity: number;
  product: {
    id: string;
    title: string;
    slug: string;
    priceCents: number;
    stock: number;
    active: boolean;
    images: ProductImage[];
  };
}

export interface Cart {
  items: CartItem[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  freeShipping: boolean;
  freeShippingReason: 'FIRST_ORDER' | 'ORDER_THRESHOLD' | 'SELLER_PICKUP' | null;
  totalCents: number;
}

export interface Payment {
  id: string;
  orderId: string;
  provider: PaymentProvider;
  mode: string;
  status: PaymentStatus;
  amountCents: number;
  currency: Currency;
  chargedAmountCents: number;
  exchangeRate: number;
  payerPhone?: string | null;
  platformFeeCents: number;
  sellerPayoutCents: number;
  externalId: string;
  failureReason: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
}

export interface Shipment {
  id: string;
  orderId: string;
  carrier: string | null;
  trackingCode: string | null;
  status: ShipmentStatus;
  estimatedDelivery: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

export interface OrderItem {
  id: string;
  productId: string;
  quantity: number;
  unitPriceCents: number;
  product: {
    id: string;
    title: string;
    slug: string;
    seller?: {
      id: string;
      name: string;
      phone?: string | null;
    };
    images: ProductImage[];
  };
}

export interface Order {
  id: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  isGiftForOther: boolean;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientNote: string | null;
  pickupCode: string | null;
  pickedUpAt: string | null;
  subtotalCents: number;
  shippingCents: number;
  platformFeeCents: number;
  sellerPayoutCents: number;
  totalCents: number;
  shippingAddress: string;
  createdAt: string;
  items: OrderItem[];
  payment?: Payment | null;
  shipment?: Shipment | null;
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
}

export interface SellerOrder {
  id: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  isGiftForOther: boolean;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientNote: string | null;
  pickupCode?: string | null;
  pickedUpAt: string | null;
  totalCents: number;
  sellerTotalCents: number;
  sellerFeeCents: number;
  sellerNetCents: number;
  shippingAddress: string | null;
  createdAt: string;
  buyer: {
    id: string;
    name: string;
    email?: string;
  };
  payment?: Payment | null;
  shipment?: Shipment | null;
  items: OrderItem[];
}

export interface AdminOverview {
  totalUsers: number;
  totalSellers: number;
  totalProducts: number;
  totalCategories: number;
  totalOrders: number;
  totalRevenueCents: number;
  totalPlatformFeesCents?: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  _count: {
    products: number;
    orders: number;
  };
}

export interface AdminOrder {
  id: string;
  status: OrderStatus;
  fulfillmentType?: FulfillmentType;
  isGiftForOther?: boolean;
  recipientName?: string | null;
  totalCents: number;
  shippingAddress: string;
  createdAt: string;
  buyer: {
    id: string;
    name: string;
    email: string;
  };
  payment?: Payment | null;
  shipment?: Shipment | null;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    unitPriceCents: number;
    product: {
      id: string;
      title: string;
      slug: string;
      seller: {
        id: string;
        name: string;
      };
    };
  }>;
}
export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  verifiedPurchase: boolean;
  user: {
    id: string;
    name: string;
    preferredName?: string | null;
    avatarUrl?: string | null;
  };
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