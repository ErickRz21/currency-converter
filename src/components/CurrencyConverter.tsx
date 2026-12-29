import { useState, useEffect, useCallback, useId, useRef } from 'react';
import type { CurrenciesResponse, RatesResponse } from '../types/currency';
import { THEMES, DEFAULT_THEME, type ThemeName, type ThemeClasses } from '../themes';
import {
  fetchCurrencies,
  fetchRates,
  getCachedCurrencies,
  getCachedRates,
  crossRate,
  getCurrencySymbol,
} from '../lib/rates';
import {
  DEFAULT_SEPARATORS,
  formatAmountInput,
  formatNumber,
  formatResult,
  getCurrencyDecimals,
  getSeparators,
  parsePastedAmount,
  parseTypedAmount,
} from '../lib/format';

const POPULAR_PAIRS = [
  { from: 'MXN', to: 'USD' },
  { from: 'CAD', to: 'MXN' },
  { from: 'EUR', to: 'MXN' },
  { from: 'GBP', to: 'MXN' },
  { from: 'JPY', to: 'MXN' },
];

const THEME_STORAGE_KEY = 'cc:theme:v1';

function readSavedTheme(): ThemeName | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved && Object.hasOwn(THEMES, saved) ? (saved as ThemeName) : null;
  } catch {
    return null;
  }
}

function saveTheme(name: ThemeName) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, name);
  } catch {
    // Storage full or unavailable (private mode): persistence is best-effort.
  }
}

// ── Searchable currency combobox ──────────────────────────────────────────────
interface CurrencySelectProps {
  /** id of the visible label ("From" / "To") that names this control */
  labelId: string;
  value: string;
  currencies: CurrenciesResponse;
  onChange: (code: string) => void;
  align?: 'left' | 'right';
  tc: ThemeClasses;
}

function CurrencySelect({ labelId, value, currencies, onChange, align = 'left', tc }: CurrencySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Option highlighted with the keyboard; DOM focus stays in the search input.
  const [activeIndex, setActiveIndex] = useState(0);
  const uid = useId();
  const valueId = `${uid}-value`;
  const listId = `${uid}-list`;
  const optionId = (code: string) => `${uid}-option-${code}`;

  const entries = Object.entries(currencies); // [code, name][]

  const filtered = query.trim()
    ? entries.filter(([code, name]) =>
        code.toLowerCase().includes(query.toLowerCase()) ||
        (name as string).toLowerCase().includes(query.toLowerCase())
      )
    : entries;

  // Close on outside click
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Focus input when opening
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 10);
  }, [open]);

  // Keep the highlighted option visible while moving with the keyboard
  useEffect(() => {
    if (open) listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const activeCode = filtered[activeIndex]?.[0];

  function openList() {
    setActiveIndex(Math.max(0, entries.findIndex(([code]) => code === value)));
    setOpen(true);
  }

  function closeList() {
    setOpen(false);
    setQuery('');
    // The focused input is about to unmount; don't let focus fall back to <body>.
    triggerRef.current?.focus();
  }

  function handleSelect(code: string) {
    onChange(code);
    closeList();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeList();
    } else if (e.key === 'Tab') {
      closeList(); // no preventDefault: Tab continues from the trigger
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && e.target === inputRef.current) {
      e.preventDefault();
      if (activeCode) handleSelect(activeCode);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full" onKeyDown={handleKeyDown}>
      {/* Trigger button */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? closeList() : openList())}
        className="from-to currency-select w-full flex items-center justify-between gap-2 text-left"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${valueId}`}
      >
        <span id={valueId} className="truncate font-semibold tracking-wide">{value}</span>
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className={`absolute z-50 mt-2 w-60 rounded-xl border ${tc.dropdownBorder} bg-neutral-950/60 backdrop-blur-sm shadow-md ${tc.dropdownShadow} overflow-hidden ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {/* Search input */}
          <div className={`p-2 border-b ${tc.searchBorder}`}>
            <div className={`relative flex items-center ${tc.searchIcon}`}>
              <svg className="absolute left-3 w-4 h-4 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
              </svg>
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-label="Search currency"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={activeCode ? optionId(activeCode) : undefined}
                autoComplete="off"
                value={query}
                onChange={e => { setQuery(e.target.value); setActiveIndex(0); }}
                placeholder="Search currency…"
                className={`w-full bg-neutral-900/40 border ${tc.searchBorder} rounded-lg py-2 pl-9 pr-3 text-sm text-white ${tc.searchPlaceholder} focus:outline-none ${tc.searchFocus} transition-all`}
              />
            </div>
          </div>

          {/* List */}
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-labelledby={labelId}
            className="max-h-52 overflow-y-auto py-1 overscroll-contain"
          >
            {filtered.length === 0 ? (
              <li role="option" aria-disabled="true" aria-selected={false} className={`px-4 py-3 text-sm ${tc.noResults} text-center`}>No results</li>
            ) : (
              filtered.map(([code, name], index) => (
                <li
                  key={code}
                  id={optionId(code)}
                  role="option"
                  aria-selected={code === value}
                  onClick={() => handleSelect(code)}
                  className={`flex items-center gap-3 px-4 py-1.5 cursor-pointer text-xs transition-colors
                    ${index === activeIndex ? 'ring-1 ring-inset ring-white/60' : ''}
                    ${code === value
                      ? `${tc.selectedItem} text-white`
                      : `border-l border-transparent text-white/70 ${tc.itemHover} hover:text-white`
                    }`}
                >
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className={`font-semibold ${tc.codeText} text-sm leading-tight`}>{code}</span>
                    <span className="text-xs leading-snug wrap-break-word">{name as string}</span>
                  </div>
                  {code === value && (
                    <svg className={`ml-auto w-3.5 h-3.5 ${tc.accent} shrink-0`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Main converter ────────────────────────────────────────────────────────────
export default function CurrencyConverter() {
  const [currencies, setCurrencies] = useState<CurrenciesResponse | null>(null);
  const [rates, setRates] = useState<RatesResponse | null>(null);

  // Plain number text ("1234.5"), independent of how the locale displays it.
  const [amount, setAmount] = useState<string>('');
  const [separators, setSeparators] = useState(DEFAULT_SEPARATORS);
  // Read after hydration: the prerendered HTML can't know the visitor's locale.
  useEffect(() => setSeparators(getSeparators()), []);
  const [fromCurrency, setFromCurrency] = useState('USD');
  const [toCurrency, setToCurrency] = useState('MXN');

  const [error, setError] = useState<string | null>(null);
  // True when showing cached rates because the latest refresh failed (e.g. offline).
  const [stale, setStale] = useState(false);
  const loadControllerRef = useRef<AbortController | null>(null);
  const [isSwapping, setIsSwapping] = useState(false);

  // ── Theme state ────────────────────────────────────────────────────────────
  const [currentTheme, setCurrentTheme] = useState<ThemeName>(DEFAULT_THEME);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement>(null);
  const closePicker = () => {
    setPickerOpen(false);
    pickerTriggerRef.current?.focus();
  };

  const uid = useId();
  const amountId = `${uid}-amount`;
  const fromLabelId = `${uid}-from`;
  const toLabelId = `${uid}-to`;

  const theme = THEMES[currentTheme];
  const tc = theme.classes;

  // Restore the saved theme after hydration: reading it in useState would not match
  // the prerendered HTML, which always uses the default theme.
  useEffect(() => {
    const saved = readSavedTheme();
    if (saved) setCurrentTheme(saved);
  }, []);

  // Sync theme to <html> so Astro static components (Footer, badge) can use it.
  // Also set CSS vars globally so elements outside the card wrapper inherit them.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme);
    document.documentElement.style.setProperty('--theme-card-border-rgb', theme.cssVars.cardBorderRgb);
    document.documentElement.style.setProperty('--theme-card-bg-rgb', theme.cssVars.cardBgRgb);
    document.documentElement.style.setProperty('--theme-glow-rgb', theme.cssVars.glowRgb);
  }, [currentTheme, theme.cssVars]);

  // Close picker on outside click
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Load currencies + rates. Rates are fetched ONCE against a fixed base and every
  // pair is derived as a cross rate, so changing/swapping currencies never refetches.
  // Cached data is shown immediately; the network is only hit when the cache is stale
  // (or on an explicit retry). If the refresh fails but a cache exists, we keep working offline.
  const loadData = useCallback((force = false) => {
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;
    const { signal } = controller;

    const cachedCurrencies = getCachedCurrencies();
    const cachedRates = getCachedRates();
    if (cachedCurrencies) setCurrencies(cachedCurrencies.data);
    if (cachedRates) setRates(cachedRates.data);
    setError(null);

    const needCurrencies = force || !cachedCurrencies?.fresh;
    const needRates = force || !cachedRates?.fresh;
    if (!needCurrencies && !needRates) {
      setStale(false);
      return;
    }

    Promise.allSettled([
      needCurrencies ? fetchCurrencies(signal) : Promise.resolve(null),
      needRates ? fetchRates(signal) : Promise.resolve(null),
    ]).then(([cur, rts]) => {
      if (signal.aborted) return;
      if (cur.status === 'fulfilled' && cur.value) setCurrencies(cur.value);
      if (rts.status === 'fulfilled' && rts.value) setRates(rts.value);

      const haveCurrencies = (cur.status === 'fulfilled' && cur.value) || cachedCurrencies;
      const haveRates = (rts.status === 'fulfilled' && rts.value) || cachedRates;
      const anyFailed = cur.status === 'rejected' || rts.status === 'rejected';

      if (!haveCurrencies || !haveRates) {
        setError("Couldn't load exchange rates. Check your connection and try again.");
      } else {
        setStale(anyFailed);
      }
    });
  }, []);

  useEffect(() => {
    loadData();
    return () => loadControllerRef.current?.abort();
  }, [loadData]);

  // Re-check rates when the app returns to the foreground (tab or Android resume).
  // loadData only hits the network if the cache has expired.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') loadData();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [loadData]);

  const handleSwap = () => {
    setIsSwapping(true);
    setTimeout(() => setIsSwapping(false), 350);
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parseTypedAmount(e.target.value, separators);
    if (parsed !== null) setAmount(parsed);
  };

  const handleAmountPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    // Pasting into part of a number is a normal edit; only whole numbers are reinterpreted.
    if (selectionStart !== 0 || selectionEnd !== value.length) return;
    e.preventDefault();
    const parsed = parsePastedAmount(e.clipboardData.getData('text'), separators);
    if (parsed !== null) setAmount(parsed);
  };

  const displayAmount = formatAmountInput(amount, separators);
  const fromDecimals = getCurrencyDecimals(fromCurrency).min;
  const placeholder = fromDecimals ? `0${separators.decimal}${'0'.repeat(fromDecimals)}` : '0';

  // Convert
  const parsedAmount = parseFloat(amount) || 0;
  const rate = rates ? crossRate(rates, fromCurrency, toCurrency) : null;
  const result = rate === null ? null : parsedAmount * rate;
  const fromSymbol = getCurrencySymbol(fromCurrency);
  const toSymbol = getCurrencySymbol(toCurrency);
  const formattedResult = result === null ? '' : formatResult(result, toCurrency);
  // Approximate width in em, used to shrink long results so they fit on one line.
  // In this font separators are ~0.3em and other glyphs ~0.7em; 0.3em covers the symbol gap.
  const resultWidthEm = [...toSymbol, ...formattedResult].reduce(
    (width, char) => width + (/[.,\s'’]/.test(char) ? 0.3 : 0.7),
    0.3,
  );

  return (
    <div
      data-theme={currentTheme}
      style={
        {
          "--theme-card-border-rgb": theme.cssVars.cardBorderRgb,
          "--theme-card-bg-rgb": theme.cssVars.cardBgRgb,
          "--theme-glow-rgb": theme.cssVars.glowRgb,
          "--theme-glow-opacity": theme.cssVars.glowOpacity,
          "--theme-glow-spread": theme.cssVars.glowSpread + "px",
        } as React.CSSProperties
      }
      className="w-full max-w-md lg:max-w-xl mx-auto p-4 lg:p-6 glass-card"
    >
      {/* Header */}
      <div className="mb-8 text-center text-white relative">
        <h1 className="text-3xl font-medium tracking-tight mb-2">Converter</h1>
        <p className={`${tc.subtitle} text-sm`}>Real-time exchange rates</p>

        {/* ── Theme Picker ────────────────────────────────────────────────── */}
        <div
          ref={pickerRef}
          className="absolute top-0 right-0"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && pickerOpen) closePicker();
          }}
        >
          <button
            ref={pickerTriggerRef}
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="w-7 h-7 rounded-full opacity-80 hover:opacity-100 hover:scale-110 transition-all shadow-lg cursor-pointer"
            style={{ background: theme.preview }}
            aria-label="Change color theme"
            aria-expanded={pickerOpen}
            title="Change theme"
          />
          <p aria-hidden="true" className={`${tc.label} text-sm font-medium`}>Theme</p>

          {pickerOpen && (
            <div className={`absolute right-0 mt-2 p-3 rounded-2xl bg-neutral-950/95 backdrop-blur-md border ${tc.dropdownBorder} shadow-2xl ${tc.dropdownShadow} z-50 min-w-max`}>
              <p className={`${tc.label} text-[10px] font-semibold uppercase tracking-widest mb-2.5 text-center`}>
                Theme
              </p>
              <div className="flex gap-3">
                {(Object.keys(THEMES) as ThemeName[]).map((name) => (
                  <button
                    key={name}
                    onClick={() => {
                      setCurrentTheme(name);
                      saveTheme(name);
                      closePicker();
                    }}
                    type="button"
                    aria-pressed={currentTheme === name}
                    className="flex flex-col items-center gap-1.5 group"
                    title={THEMES[name].name}
                  >
                    <span
                      className={`w-7 h-7 rounded-full border-2 block transition-all duration-200 group-hover:scale-110 cursor-pointer ${
                        currentTheme === name
                          ? `${tc.accent} border-transparent ring-2 ring-current ring-offset-2 ring-offset-neutral-950`
                          : "border-white/20 group-hover:border-white/50"
                      }`}
                      style={{ background: THEMES[name].preview }}
                    />
                    <span
                      className={`text-[9px] font-medium transition-colors ${
                        currentTheme === name
                          ? tc.accent
                          : "text-white/60 group-hover:text-white/80"
                      }`}
                    >
                      {THEMES[name].name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {error ? (
        <div role="alert" className="bg-red-500/20 border border-red-500/50 rounded-xl p-4 text-center">
          <p className="text-red-200 text-sm mb-3">{error}</p>
          <button
            type="button"
            onClick={() => loadData(true)}
            className="px-4 py-2 bg-red-500/20 hover:bg-red-500/40 text-red-100 rounded-lg text-sm transition-colors"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="space-y-6 relative">
          {/* Amount input */}
          <div className="relative">
            <label
              htmlFor={amountId}
              className={`block text-xs font-semibold ${tc.label} uppercase tracking-wider mb-2`}
            >
              Amount
            </label>
            <div className="relative flex items-center text-2xl">
              <span
                className={`absolute left-4 font-medium ${tc.accent} select-none pointer-events-none`}
              >
                {fromSymbol}
              </span>
              <input
                id={amountId}
                type="text"
                inputMode="decimal"
                value={displayAmount}
                onChange={handleAmountChange}
                onPaste={handleAmountPaste}
                // Leave room for the symbol, whose width varies ("$", "CHF", "AAVE"…)
                style={{ paddingLeft: `calc(1.5rem + ${fromSymbol.length}ch)` }}
                className="from-to py-4! pr-4! font-light! text-2xl!"
                placeholder={placeholder}
              />
            </div>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 z-20 relative">
            {/* From */}
            <div className="min-w-0">
              <span
                id={fromLabelId}
                className={`block text-xs font-semibold ${tc.label} uppercase tracking-wider mb-2`}
              >
                From
              </span>
              {currencies ? (
                <CurrencySelect
                  labelId={fromLabelId}
                  value={fromCurrency}
                  currencies={currencies}
                  onChange={setFromCurrency}
                  align="left"
                  tc={tc}
                />
              ) : (
                <div className="h-12.5 skeleton w-full" />
              )}
            </div>

            {/* Swap Button */}
            <div className="flex justify-center pb-1">
              <button
                type="button"
                onClick={handleSwap}
                className={`p-3 rounded-full bg-transparent border-2 ${tc.swapButton} cursor-pointer text-white shadow-lg transition-all duration-300 active:scale-90 ${isSwapping ? "swap-spin" : ""}`}
                aria-label="Swap currencies"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                  />
                </svg>
              </button>
            </div>

            {/* To */}
            <div className="min-w-0">
              <span
                id={toLabelId}
                className={`block text-xs font-semibold ${tc.label} uppercase tracking-wider mb-2 text-right`}
              >
                To
              </span>
              {currencies ? (
                <CurrencySelect
                  labelId={toLabelId}
                  value={toCurrency}
                  currencies={currencies}
                  onChange={setToCurrency}
                  align="right"
                  tc={tc}
                />
              ) : (
                <div className="h-12.5 skeleton w-full" />
              )}
            </div>
          </div>

          {/* Result */}
          <div
            role="status"
            aria-busy={!rates}
            className={`mt-8 ${tc.resultBg} rounded-xl p-6 border ${tc.resultBorder} text-center relative overflow-hidden min-h-30 flex flex-col justify-center`}
          >
            {!rates ? (
              <div
                className={`absolute inset-0 flex flex-col items-center justify-center p-6 space-y-4 ${tc.loadingOverlay} backdrop-blur-sm z-10 fade-slide-up`}
              >
                <div className="w-3/4 h-12 skeleton mx-auto rounded-lg"></div>
                <div className="w-1/2 h-4 skeleton mx-auto rounded-lg"></div>
              </div>
            ) : result === null || rate === null ? (
              <div className="fade-slide-up">
                <p className="text-white/80 text-base">Rate not available</p>
                <p className={`mt-1 text-xs ${tc.rateText}`}>
                  No exchange rate for {fromCurrency} → {toCurrency}. Try another pair.
                </p>
              </div>
            ) : (
              <div className="fade-slide-up @container">
                <div
                  className="font-light text-white tracking-tight leading-tight [--result-max:2.25rem] sm:[--result-max:3rem]"
                  style={{ fontSize: `clamp(1rem, calc(100cqi / ${resultWidthEm}), var(--result-max))` }}
                >
                  <span className="inline-block max-w-full wrap-break-word">
                    <span className={`${tc.accent} mr-[0.2em]`}>{toSymbol}</span>
                    {formattedResult}
                  </span>
                  {/* "$" is shared by USD, MXN, CAD…; skip when the symbol is already the code */}
                  {toSymbol !== toCurrency && (
                    <span className={`${tc.accent} ml-2 text-[max(0.5em,0.875rem)] font-medium`}>{toCurrency}</span>
                  )}
                </div>

                <div
                  className={`mt-4 text-xs lg:text-sm ${tc.rateText} py-1 px-3 bg-black/60 rounded-2xl inline-block border ${tc.rateChipBorder}`}
                >
                  {/* Each part stays whole, so narrow screens only wrap between parts */}
                  <span className="whitespace-nowrap">
                    Rate {formatNumber(rate, { maximumSignificantDigits: 6 })} •
                  </span>{" "}
                  <span className="whitespace-nowrap">
                    Updated {rates.date}
                    {stale && " •"}
                  </span>
                  {stale && <> <span className="whitespace-nowrap">Offline</span></>}
                </div>
              </div>
            )}
          </div>

          {/* Quick Pairs */}
          <div className="pt-4">
            <div className="flex flex-wrap gap-2 justify-center">
              {POPULAR_PAIRS.map((pair) => {
                const isActive =
                  fromCurrency === pair.from && toCurrency === pair.to;

                return (
                  <button
                    key={`${pair.from}-${pair.to}`}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setFromCurrency(pair.from);
                      setToCurrency(pair.to);
                    }}
                    className={`text-xs px-3 py-1.5 rounded-full border cursor-pointer transition-all duration-200 ease-out active:translate-y-px active:shadow-[inset_0_2px_6px_rgba(0,0,0,0.7)] ${
                      isActive ? tc.pillActive : tc.pill
                    }`}
                  >
                    {pair.from} → {pair.to}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
