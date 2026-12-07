import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Coins } from 'lucide-react';
import {
  useCurrency,
  type DisplayCurrencyMode,
} from '../../contexts/CurrencyContext';

const OPTIONS: Array<{
  mode: DisplayCurrencyMode;
  shortLabel: string;
  labelKey: string;
}> = [
  { mode: 'BOTH', shortLabel: 'USD/HTG', labelKey: 'header.currencyBoth' },
  { mode: 'USD', shortLabel: 'USD', labelKey: 'header.currencyUsd' },
  { mode: 'HTG', shortLabel: 'HTG', labelKey: 'header.currencyHtg' },
];

export function CurrencySelector() {
  const { t } = useTranslation();
  const { mode, setMode, htgRate } = useCurrency();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const current = OPTIONS.find((opt) => opt.mode === mode) ?? OPTIONS[0];

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSelect(nextMode: DisplayCurrencyMode) {
    setMode(nextMode);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t('header.currencyAria')}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex cursor-pointer items-center gap-1 rounded-md bg-brand-secondary/70 px-2 py-1.5 text-xs font-bold text-white ring-1 ring-white/20 transition hover:bg-brand-secondary"
      >
        <Coins size={14} className="shrink-0 text-brand-highlight" />
        <span>{current.shortLabel}</span>
        <ChevronDown
          size={13}
          className={`transition ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1.5 w-44 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 text-gray-800 shadow-lg">
          {OPTIONS.map((opt) => {
            const active = opt.mode === mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => handleSelect(opt.mode)}
                className={`flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs transition ${
                  active
                    ? 'bg-brand-light font-bold text-brand-primary'
                    : 'font-medium text-gray-700 hover:bg-gray-50'
                }`}
              >
                <span>{t(opt.labelKey)}</span>
                <span className="text-[10px] font-bold text-gray-400">
                  {opt.shortLabel}
                </span>
              </button>
            );
          })}
          <div className="border-t border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-gray-500">
            {t('header.exchangeRateShort', { rate: htgRate })}
          </div>
        </div>
      )}
    </div>
  );
}