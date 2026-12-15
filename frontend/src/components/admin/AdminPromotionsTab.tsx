import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { CheckCircle2, Megaphone, Plus, Send, Tag } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/formatPrice';
import type { Coupon, DiscountType } from '../../types';

export function AdminPromotionsTab() {
  const { t } = useTranslation();

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Formulario de novo cupom
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('PERCENTAGE');
  const [discountInput, setDiscountInput] = useState('10');
  const [minOrderUsd, setMinOrderUsd] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresDate, setExpiresDate] = useState('');
  const [firstOrderOnly, setFirstOrderOnly] = useState(false);
  const [creatingCoupon, setCreatingCoupon] = useState(false);

  // Formulario de campanha promocional
  const [campaignTitle, setCampaignTitle] = useState('');
  const [campaignBody, setCampaignBody] = useState('');
  const [campaignCouponCode, setCampaignCouponCode] = useState('');
  const [campaignRoute, setCampaignRoute] = useState('/catalog');
  const [sendEmail, setSendEmail] = useState(true);
  const [onlyMarketingOptIn, setOnlyMarketingOptIn] = useState(true);
  const [sendingCampaign, setSendingCampaign] = useState(false);

  const extractError = useCallback(
    (err: unknown) => {
      if (axios.isAxiosError(err)) {
        const apiCode = err.response?.data?.code as string | undefined;
        if (apiCode) {
          return t(`coupons.errors.${apiCode}`, {
            defaultValue:
              err.response?.data?.message || t('coupons.errors.GENERIC'),
          });
        }
      }
      return t('coupons.errors.GENERIC');
    },
    [t]
  );

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ coupons: Coupon[] }>('/coupons/admin');
      setCoupons(data.coupons);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, [extractError]);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  async function handleCreateCoupon(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const parsedValue = Number(discountInput.replace(',', '.'));
    if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
      setError(t('coupons.errors.INVALID_DISCOUNT_VALUE'));
      return;
    }

    const discountValue =
      discountType === 'PERCENTAGE'
        ? Math.round(parsedValue)
        : Math.round(parsedValue * 100);

    const minOrderCents = minOrderUsd.trim()
      ? Math.max(0, Math.round(Number(minOrderUsd.replace(',', '.')) * 100))
      : 0;

    const parsedMaxUses = maxUses.trim()
      ? Math.max(1, parseInt(maxUses, 10))
      : null;

    const expiresAt = expiresDate.trim()
      ? new Date(`${expiresDate}T23:59:59.000Z`).toISOString()
      : null;

    setCreatingCoupon(true);
    try {
      await api.post('/coupons/admin', {
        code: code.trim().toUpperCase(),
        description: description.trim(),
        discountType,
        discountValue,
        minOrderCents,
        maxUses: parsedMaxUses,
        firstOrderOnly,
        expiresAt,
      });

      setCode('');
      setDescription('');
      setDiscountInput('10');
      setMinOrderUsd('');
      setMaxUses('');
      setExpiresDate('');
      setFirstOrderOnly(false);
      setNotice(t('coupons.createdNotice'));
      await loadCoupons();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setCreatingCoupon(false);
    }
  }

  async function handleToggleCoupon(couponId: string) {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/coupons/admin/${couponId}/toggle`);
      await loadCoupons();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleBroadcast(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSendingCampaign(true);

    try {
      const { data } = await api.post<{
        targetedUsers: number;
        sentCount: number;
      }>('/coupons/admin/broadcast', {
        title: campaignTitle.trim(),
        body: campaignBody.trim(),
        ...(campaignCouponCode.trim()
          ? { couponCode: campaignCouponCode.trim().toUpperCase() }
          : {}),
        route: campaignRoute,
        sendEmail,
        onlyMarketingOptIn,
      });

      setCampaignTitle('');
      setCampaignBody('');
      setCampaignCouponCode('');
      setNotice(t('coupons.campaignSentNotice', { sent: data.sentCount }));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSendingCampaign(false);
    }
  }

  return (
    <div className="mt-5 space-y-6">
      {notice && (
        <div className="flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Formulario de criacao de cupom */}
        <form
          onSubmit={handleCreateCoupon}
          className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <Tag size={18} className="text-brand-primary" />
            <h2 className="text-base font-bold text-gray-900">
              {t('coupons.createTitle')}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.codeLabel')}
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={30}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="HTEASY10"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm uppercase outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.typeLabel')}
              </label>
              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value as DiscountType)
                }
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
              >
                <option value="PERCENTAGE">{t('coupons.typePercentage')}</option>
                <option value="FIXED_CENTS">{t('coupons.typeFixed')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700">
              {t('coupons.descriptionLabel')}
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('coupons.descriptionPlaceholder')}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {discountType === 'PERCENTAGE'
                  ? t('coupons.valueLabelPercent')
                  : t('coupons.valueLabelFixed')}
              </label>
              <input
                type="number"
                required
                min="1"
                step={discountType === 'PERCENTAGE' ? '1' : '0.5'}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.minOrderLabel')}
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={minOrderUsd}
                onChange={(e) => setMinOrderUsd(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.maxUsesLabel')}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="100"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.expiresLabel')}
              </label>
              <input
                type="date"
                value={expiresDate}
                onChange={(e) => setExpiresDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-700">
              <input
                type="checkbox"
                checked={firstOrderOnly}
                onChange={(e) => setFirstOrderOnly(e.target.checked)}
                className="accent-brand-primary"
              />
              <span>{t('coupons.firstOrderOnlyLabel')}</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={creatingCoupon}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
          >
            <Plus size={16} />
            <span>
              {creatingCoupon
                ? t('coupons.creating')
                : t('coupons.createButton')}
            </span>
          </button>
        </form>

        {/* Formulario de disparo de campanha promocional */}
        <form
          onSubmit={handleBroadcast}
          className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
        >
          <div>
            <div className="flex items-center gap-2">
              <Megaphone size={18} className="text-brand-primary" />
              <h2 className="text-base font-bold text-gray-900">
                {t('coupons.broadcastTitle')}
              </h2>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {t('coupons.broadcastSubtitle')}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700">
              {t('coupons.campaignTitleLabel')}
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={campaignTitle}
              onChange={(e) => setCampaignTitle(e.target.value)}
              placeholder={t('coupons.campaignTitlePlaceholder')}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700">
              {t('coupons.campaignBodyLabel')}
            </label>
            <textarea
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={campaignBody}
              onChange={(e) => setCampaignBody(e.target.value)}
              placeholder={t('coupons.campaignBodyPlaceholder')}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.campaignCouponLabel')}
              </label>
              <input
                type="text"
                maxLength={30}
                value={campaignCouponCode}
                onChange={(e) =>
                  setCampaignCouponCode(e.target.value.toUpperCase())
                }
                placeholder="HTEASY10"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm uppercase outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700">
                {t('coupons.campaignRouteLabel')}
              </label>
              <select
                value={campaignRoute}
                onChange={(e) => setCampaignRoute(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
              >
                <option value="/catalog">{t('coupons.routeCatalog')}</option>
                <option value="/">{t('coupons.routeHome')}</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 text-xs text-gray-700">
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
                className="accent-brand-primary"
              />
              <span>{t('coupons.sendEmailCheck')}</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={onlyMarketingOptIn}
                onChange={(e) => setOnlyMarketingOptIn(e.target.checked)}
                className="accent-brand-primary"
              />
              <span>{t('coupons.optInOnlyCheck')}</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={sendingCampaign}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-highlight px-4 py-2 text-sm font-extrabold text-brand-secondary transition hover:brightness-95 disabled:opacity-60"
          >
            <Send size={15} />
            <span>
              {sendingCampaign
                ? t('coupons.sendingCampaign')
                : t('coupons.sendCampaignButton')}
            </span>
          </button>
        </form>
      </div>

      {/* Lista de cupons cadastrados */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-bold text-gray-900">
          {t('coupons.listTitle')}
        </h3>

        {loading ? (
          <p className="mt-4 text-sm text-gray-500">{t('admin.loading')}</p>
        ) : coupons.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500">{t('coupons.emptyList')}</p>
        ) : (
          <div className="mt-4 divide-y divide-gray-100">
            {coupons.map((coupon) => {
              const discountText =
                coupon.discountType === 'PERCENTAGE'
                  ? `${coupon.discountValue}%`
                  : formatPrice(coupon.discountValue);

              return (
                <div
                  key={coupon.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-brand-light px-2.5 py-0.5 text-xs font-extrabold text-brand-primary">
                        {coupon.code}
                      </span>
                      <span className="font-bold text-gray-900">
                        -{discountText}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          coupon.active
                            ? 'bg-green-100 text-green-800'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {coupon.active
                          ? t('coupons.statusActive')
                          : t('coupons.statusPaused')}
                      </span>
                      {coupon.firstOrderOnly && (
                        <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {t('coupons.firstOrderBadge')}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-gray-600">
                      {coupon.description}
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">
                      {coupon.maxUses
                        ? t('coupons.usedWithMax', {
                            used: coupon.usedCount ?? 0,
                            max: coupon.maxUses,
                          })
                        : t('coupons.usedLabel', {
                            used: coupon.usedCount ?? 0,
                          })}
                      {coupon.minOrderCents > 0
                        ? ` · ${t('coupons.minOrderHint', {
                            amount: formatPrice(coupon.minOrderCents),
                          })}`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleCoupon(coupon.id)}
                    className="cursor-pointer rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    {coupon.active
                      ? t('coupons.pauseAction')
                      : t('coupons.activateAction')}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}