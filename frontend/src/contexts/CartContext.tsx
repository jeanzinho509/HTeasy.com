import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import type { Cart } from '../types';
import { useAuth } from './AuthContext';

interface CartContextValue {
  cart: Cart;
  isLoading: boolean;
  refreshCart: () => Promise<void>;
  addItem: (productId: string, quantity: number) => Promise<void>;
  updateItem: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
}

const EMPTY_CART: Cart = {
  items: [],
  itemCount: 0,
  subtotalCents: 0,
  shippingCents: 0,
  freeShipping: true,
  freeShippingReason: null,
  totalCents: 0,
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [isLoading, setIsLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!user) {
      setCart(EMPTY_CART);
      return;
    }

    setIsLoading(true);
    try {
      const { data } = await api.get<Cart>('/cart');
      setCart(data);
    } catch {
      setCart(EMPTY_CART);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    refreshCart();
  }, [authLoading, refreshCart]);

  async function addItem(productId: string, quantity: number) {
    const { data } = await api.post<Cart>('/cart/items', {
      productId,
      quantity,
    });
    setCart(data);
  }

  async function updateItem(itemId: string, quantity: number) {
    const { data } = await api.patch<Cart>(`/cart/items/${itemId}`, {
      quantity,
    });
    setCart(data);
  }

  async function removeItem(itemId: string) {
    const { data } = await api.delete<Cart>(`/cart/items/${itemId}`);
    setCart(data);
  }

  async function clearCart() {
    const { data } = await api.delete<Cart>('/cart');
    setCart(data);
  }

  return (
    <CartContext.Provider
      value={{
        cart,
        isLoading,
        refreshCart,
        addItem,
        updateItem,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return context;
}