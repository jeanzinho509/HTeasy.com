import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { LANGUAGE_OPTIONS, type SupportedLanguage } from '../../i18n';

function FlagIcon({ code }: { code: SupportedLanguage }) {
  if (code === 'ht') {
    return (
      <svg viewBox="0 0 24 16" className="h-3.5 w-5 shrink-0 rounded-xs shadow-xs" aria-hidden="true">
        <rect width="24" height="8" fill="#00209F" />
        <rect y="8" width="24" height="8" fill="#D21034" />
        <rect x="9" y="5.5" width="6" height="5" fill="#FFFFFF" />
        <rect x="10.5" y="6.8" width="3" height="2.4" fill="#006A4E" />
      </svg>
    );
  }

  if (code === 'fr') {
    return (
      <svg viewBox="0 0 24 16" className="h-3.5 w-5 shrink-0 rounded-xs shadow-xs" aria-hidden="true">
        <rect width="8" height="16" fill="#002395" />
        <rect x="8" width="8" height="16" fill="#FFFFFF" />
        <rect x="16" width="8" height="16" fill="#ED2939" />
      </svg>
    );
  }

  if (code === 'en') {
    return (
      <svg viewBox="0 0 24 16" className="h-3.5 w-5 shrink-0 rounded-xs shadow-xs" aria-hidden="true">
        <rect width="24" height="16" fill="#FFFFFF" />
        <rect y="0" width="24" height="2.3" fill="#B22234" />
        <rect y="4.6" width="24" height="2.3" fill="#B22234" />
        <rect y="9.2" width="24" height="2.3" fill="#B22234" />
        <rect y="13.7" width="24" height="2.3" fill="#B22234" />
        <rect width="10.5" height="9.2" fill="#3C3B6E" />
        <circle cx="2.5" cy="2.3" r="0.6" fill="#FFFFFF" />
        <circle cx="5.2" cy="2.3" r="0.6" fill="#FFFFFF" />
        <circle cx="8" cy="2.3" r="0.6" fill="#FFFFFF" />
        <circle cx="3.8" cy="4.6" r="0.6" fill="#FFFFFF" />
        <circle cx="6.6" cy="4.6" r="0.6" fill="#FFFFFF" />
        <circle cx="2.5" cy="6.9" r="0.6" fill="#FFFFFF" />
        <circle cx="5.2" cy="6.9" r="0.6" fill="#FFFFFF" />
        <circle cx="8" cy="6.9" r="0.6" fill="#FFFFFF" />
      </svg>
    );
  }

  // pt (Brasil)
  return (
    <svg viewBox="0 0 24 16" className="h-3.5 w-5 shrink-0 rounded-xs shadow-xs" aria-hidden="true">
      <rect width="24" height="16" fill="#009C3B" />
      <polygon points="12,1.8 21.6,8 12,14.2 2.4,8" fill="#FFDF00" />
      <circle cx="12" cy="8" r="3.4" fill="#002776" />
      <path d="M8.8 7.5 Q12 6.2 15.2 8.2" stroke="#FFFFFF" strokeWidth="0.7" fill="none" />
    </svg>
  );
}

export function LanguageSelector() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentCode = (i18n.language || 'ht').slice(0, 2) as SupportedLanguage;
  const currentOption =
    LANGUAGE_OPTIONS.find((opt) => opt.code === currentCode) ?? LANGUAGE_OPTIONS[0];

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSelect(code: SupportedLanguage) {
    i18n.changeLanguage(code);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t('header.languageAria')}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex cursor-pointer items-center gap-1.5 rounded-md bg-brand-secondary/70 px-2.5 py-1.5 text-xs font-bold text-white ring-1 ring-white/20 transition hover:bg-brand-secondary"
      >
        <FlagIcon code={currentOption.code} />
        <span>{currentOption.shortLabel}</span>
        <ChevronDown size={13} className={`transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1.5 w-44 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 text-gray-800 shadow-lg">
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = opt.code === currentOption.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => handleSelect(opt.code)}
                className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-xs transition ${
                  active
                    ? 'bg-brand-light font-bold text-brand-primary'
                    : 'font-medium text-gray-700 hover:bg-gray-50'
                }`}
              >
                <FlagIcon code={opt.code} />
                <span className="flex-1">{opt.label}</span>
                <span className="text-[10px] font-bold text-gray-400">
                  {opt.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}