export type Role = 'BUYER' | 'SELLER' | 'ADMIN';

export type OrderStatus =
  | 'PENDING'
  | 'PAID'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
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
    images: ProductImage[];
  };
}

export interface Order {
  id: string;
  status: OrderStatus;
  totalCents: number;
  shippingAddress: string;
  createdAt: string;
  items: OrderItem[];
}

export interface SellerStats {
  totalProducts: number;
  activeProducts: number;
  lowStockProducts: number;
  totalOrders: number;
  unitsSold: number;
  revenueCents: number;
}

export interface SellerOrder {
  id: string;
  status: OrderStatus;
  totalCents: number;
  sellerTotalCents: number;
  shippingAddress: string;
  createdAt: string;
  buyer: {
    id: string;
    name: string;
    email: string;
  };
  items: OrderItem[];
}

export interface AdminOverview {
  totalUsers: number;
  totalSellers: number;
  totalProducts: number;
  totalCategories: number;
  totalOrders: number;
  totalRevenueCents: number;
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
  totalCents: number;
  shippingAddress: string;
  createdAt: string;
  buyer: {
    id: string;
    name: string;
    email: string;
  };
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