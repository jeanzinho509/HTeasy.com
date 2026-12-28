import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { CartProvider } from './contexts/CartContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { CartPage } from './pages/CartPage';
import { OrdersPage } from './pages/OrdersPage';
import { PaymentCheckoutPage } from './pages/PaymentCheckoutPage';
import { SellerDashboardPage } from './pages/SellerDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { CurrencyProvider } from './contexts/CurrencyContext';
import { CookieConsentBanner } from './components/layout/CookieConsentBanner';
import { PrivacyPolicyPage } from './pages/legal/PrivacyPolicyPage';
import { TermsPage } from './pages/legal/TermsPage';
import { CookiePolicyPage } from './pages/legal/CookiePolicyPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { EmailVerificationBanner } from './components/layout/EmailVerificationBanner';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { BecomeSellerPage } from './pages/BecomeSellerPage';
import { MfaResumeModal } from './components/security/MfaResumeModal';

const UnsubscribePage = lazy(() => import('./pages/UnsubscribePage'));

function RouteSkeletonFallback() {
  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="h-6 w-2/3 animate-pulse rounded bg-gray-200" />
        <div className="h-16 w-full animate-pulse rounded-lg bg-gray-100" />
        <div className="h-10 w-full animate-pulse rounded-lg bg-gray-200" />
      </div>
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CurrencyProvider>
          <CartProvider>
            <BrowserRouter>
              <MfaResumeModal />
              <div className="flex min-h-screen flex-col">
                <Header />
                <EmailVerificationBanner />
                <main className="flex-1">
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/catalog" element={<CatalogPage />} />
                    <Route path="/product/:slug" element={<ProductDetailPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/verify-email" element={<VerifyEmailPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route
                      path="/unsubscribe"
                      element={
                        <Suspense fallback={<RouteSkeletonFallback />}>
                          <UnsubscribePage />
                        </Suspense>
                      }
                    />
                    <Route path="/cart" element={<CartPage />} />
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route
                      path="/payment/:orderId"
                      element={<PaymentCheckoutPage />}
                    />
                    <Route path="/seller" element={<SellerDashboardPage />} />
                    <Route path="/admin" element={<AdminDashboardPage />} />
                    <Route path="/become-seller" element={<BecomeSellerPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/privacy" element={<PrivacyPolicyPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/cookies" element={<CookiePolicyPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </main>
                <CookieConsentBanner />
                <Footer />
              </div>
            </BrowserRouter>
          </CartProvider>
        </CurrencyProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;