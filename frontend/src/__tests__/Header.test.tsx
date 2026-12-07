import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import type { User, Cart } from '../types';

const mockUseAuth = vi.fn();
const mockUseCart = vi.fn();

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string) => key,
      i18n: {
        language: 'ht',
        changeLanguage: vi.fn(),
      },
    }),
  };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../contexts/CartContext', () => ({
  useCart: () => mockUseCart(),
}));

const emptyCart: Cart = {
  items: [],
  itemCount: 0,
  subtotalCents: 0,
  shippingCents: 0,
  freeShipping: true,
  freeShippingReason: null,
  totalCents: 0,
};

function renderHeader() {
  return render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>
  );
}

describe('Header navigation and role visibility', () => {
  beforeEach(() => {
    mockUseCart.mockReturnValue({ cart: emptyCart });
  });

  it('shows sign-in link and hides protected menus for guests', () => {
    mockUseAuth.mockReturnValue({ user: null, logout: vi.fn() });

    renderHeader();

    expect(screen.getByText('header.signIn')).toBeInTheDocument();
    expect(screen.queryByTitle('header.seller')).not.toBeInTheDocument();
    expect(screen.queryByTitle('header.admin')).not.toBeInTheDocument();
    expect(screen.queryByTitle('header.orders')).not.toBeInTheDocument();
  });

  it('shows profile, orders, and cart count for a buyer without seller/admin links', () => {
    const buyer: User = {
      id: 'u1',
      name: 'Jean Pierre',
      preferredName: 'Jean',
      email: 'jean@hteasy.com',
      role: 'BUYER',
      createdAt: new Date().toISOString(),
    };

    mockUseAuth.mockReturnValue({ user: buyer, logout: vi.fn() });
    mockUseCart.mockReturnValue({ cart: { ...emptyCart, itemCount: 3 } });

    renderHeader();

    expect(screen.getByText('Jean')).toBeInTheDocument();
    expect(screen.getByTitle('header.orders')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.queryByTitle('header.seller')).not.toBeInTheDocument();
    expect(screen.queryByTitle('header.admin')).not.toBeInTheDocument();
  });

  it('shows both seller and admin links for an administrator', () => {
    const admin: User = {
      id: 'u2',
      name: 'Admin User',
      email: 'admin@hteasy.com',
      role: 'ADMIN',
      createdAt: new Date().toISOString(),
    };

    mockUseAuth.mockReturnValue({ user: admin, logout: vi.fn() });

    renderHeader();

    expect(screen.getByTitle('header.seller')).toBeInTheDocument();
    expect(screen.getByTitle('header.admin')).toBeInTheDocument();
    expect(screen.getByTitle('header.profile')).toBeInTheDocument();
  });
});