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