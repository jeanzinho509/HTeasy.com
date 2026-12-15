import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Tag, X } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/formatPrice';
import type { AppliedCoupon, DiscountType } from '../../types';

interface CouponBoxProps {
  subtotalCents: number;
  appliedCoupon: AppliedCoupon | null;
  onApply: (coupon: AppliedCoupon) => void;
  onRemove: () => void;
}

export function CouponBox({
  subtotalCents,
  appliedCoupon,
  onApply,
  onRemove,
}: CouponBoxProps) {
  const { t } = useTranslation();
  const [codeInput, setCodeInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleValidate() {
    const clean = codeInput.trim().toUpperCase();
    if (!clean) return;

    setChecking(true);
    setError(null);

    try {
      const { data } = await api.post<{
        valid: boolean;
        discountCents: number;
        coupon: {
          code: string;
          description: string;
          discountType: DiscountType;
          discountValue: number;
        };
      }>('/coupons/validate', {
        code: clean,
        subtotalCents,
      });

      onApply({
        code: data.coupon.code,
        description: data.coupon.description,
        discountType: data.coupon.discountType,
        discountValue: data.coupon.discountValue,
        discountCents: data.discountCents,
      });
      setCodeInput('');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const apiCode = err.response?.data?.code as string | undefined;
        setError(
          apiCode
            ? t(`coupons.errors.${apiCode}`, {
                defaultValue:
                  err.response?.data?.message || t('coupons.errors.GENERIC'),
              })
            : t('coupons.errors.GENERIC')
        );
      } else {
        setError(t('coupons.errors.GENERIC'));
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="mt-4 border-b border-gray-100 pb-4">
      <label
        htmlFor="cart-coupon-input"
        className="flex items-center gap-1.5 text-xs font-semibold text-gray-700"
      >
        <Tag size={14} className="text-brand-primary" />
        <span>{t('coupons.label')}</span>
      </label>

      {appliedCoupon ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          <div>
            <p className="font-bold">
              {t('coupons.appliedNotice', {
                code: appliedCoupon.code,
                amount: formatPrice(appliedCoupon.discountCents),
              })}
            </p>
            <p className="text-[11px] text-green-700">
              {appliedCoupon.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-green-300 bg-white px-2 py-1 text-[11px] font-semibold text-green-800 hover:bg-green-100"
          >
            <X size={12} />
            <span>{t('coupons.remove')}</span>
          </button>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input
            id="cart-coupon-input"
            type="text"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value.toUpperCase());
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleValidate();
              }
            }}
            placeholder={t('coupons.placeholder')}
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-1.5 text-sm uppercase outline-none focus:border-brand-primary"
          />
          <button
            type="button"
            disabled={checking || !codeInput.trim()}
            onClick={handleValidate}
            className="cursor-pointer rounded-md bg-brand-secondary px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-brand-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checking ? t('coupons.applying') : t('coupons.apply')}
          </button>
        </div>
      )}

      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}