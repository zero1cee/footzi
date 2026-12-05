import React, { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { useSettingsStore } from '@/store/useSettingsStore';

interface Suggestion {
  id: string;
  name: string;
  slug: string;
  image: string;
  price: number;
  category: string;
}

interface Props {
  /** Called after the visitor picks a result or closes the box. */
  onDone: () => void;
  /** 'bar' opens below the navbar; 'capsule' sits inline inside the v62 desktop pill navbar. */
  variant?: 'bar' | 'capsule';
}

/** Search box with type-ahead, built as an accessible combobox: arrow keys, Enter and Escape all work. */
export const SearchSuggest: React.FC<Props> = ({ onDone, variant = 'bar' }) => {
  const navigate = useNavigate();
  const listId = useId();
  const isV62 = useSettingsStore((s) => s.settings.storefrontTheme) !== 'classic';
  const isCapsule = variant === 'capsule';
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [searched, setSearched] = useState(false);
  const abort = useRef<AbortController | null>(null);

  // Ask the server a moment after the visitor stops typing; a newer question cancels an older one
  useEffect(() => {
    const term = query.trim();
    abort.current?.abort();
    setActive(-1);
    if (term.length < 2) {
      setItems([]);
      setOpen(false);
      setSearched(false);
      return;
    }

    const controller = new AbortController();
    abort.current = controller;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products/suggest?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!res.ok) throw new Error('suggestions unavailable');
        const body = await res.json();
        setItems(Array.isArray(body.suggestions) ? body.suggestions : []);
        setSearched(true);
        setOpen(true);
      } catch (err: any) {
        // An unavailable server simply means no suggestions; the Search button still works
        if (err?.name !== 'AbortError') {
          setItems([]);
          setOpen(false);
        }
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const openProduct = (item: Suggestion) => {
    navigate(`/product/${item.slug}`);
    setQuery('');
    setOpen(false);
    onDone();
  };

  const submitSearch = () => {
    if (!query.trim()) return;
    navigate(`/shop?search=${encodeURIComponent(query.trim())}`);
    setQuery('');
    setOpen(false);
    onDone();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && items.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp' && items.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      openProduct(items[active]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (open) setOpen(false);
      else onDone();
    }
  };

  const status = !searched ? '' : items.length === 0 ? `No styles match "${query.trim()}"` : `${items.length} suggestion${items.length === 1 ? '' : 's'} available`;

  const dropdown = open && items.length > 0 && (
    <div
      className={`absolute z-50 right-0 top-full mt-2 bg-white shadow-xl overflow-hidden ${
        isCapsule ? 'w-80' : 'left-0'
      } ${
        isV62 || isCapsule
          ? 'border border-[#E5E8E3] rounded-2xl'
          : 'border border-ivory-300 rounded-xs'
      }`}
    >
      <ul id={listId} role="listbox" aria-label="Suggested styles">
        {items.map((item, index) => (
          <li
            key={item.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            // mousedown keeps focus in the input, so the click is not lost to the blur handler
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openProduct(item)}
            onMouseEnter={() => setActive(index)}
            className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer ${
              index === active
                ? isV62
                  ? 'bg-[#EEF3EE]'
                  : 'bg-ivory-200'
                : isV62
                  ? 'hover:bg-[#F5F7F4]'
                  : 'hover:bg-ivory-100'
            }`}
          >
            <img
              src={item.image}
              alt=""
              loading="lazy"
              decoding="async"
              className={`w-10 h-10 object-cover shrink-0 ${
                isV62 ? 'rounded-xl border border-[#E5E8E3]' : 'rounded-xs border border-ivory-300'
              }`}
            />
            <span className="flex-1 min-w-0">
              <span className="block text-xs font-semibold text-charcoal-900 truncate">{item.name}</span>
              <span className="block text-[11px] text-charcoal-500">{item.category}</span>
            </span>
            <span className="text-xs font-semibold text-charcoal-900">{formatINR(item.price)}</span>
          </li>
        ))}
      </ul>
      {/* Outside the listbox, which may only contain options */}
      <button
        type="submit"
        onMouseDown={(e) => e.preventDefault()}
        className={`w-full text-left px-3 py-2.5 text-[11px] uppercase tracking-wider font-semibold border-t ${
          isV62
            ? 'text-[#3B664A] hover:bg-[#F5F7F4] border-[#ECEEEB]'
            : 'text-sand-700 hover:bg-ivory-100 border-ivory-200'
        }`}
      >
        See all results for "{query.trim()}"
      </button>
    </div>
  );

  if (isCapsule) {
    return (
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submitSearch();
        }}
        className="hidden md:flex relative items-center bg-[#EEF1EC] hover:bg-[#E4E8E1] rounded-full pl-3.5 pr-1 py-1 border border-[#D4DAD1] focus-within:border-[#3B664A] transition-colors mr-1"
      >
        <input
          type="search"
          role="combobox"
          aria-label="Quick search footwear"
          aria-autocomplete="list"
          aria-expanded={open && items.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => items.length > 0 && setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          placeholder="Search shoes..."
          className="w-28 lg:w-32 bg-transparent text-xs text-[#181A18] placeholder:text-[#5E635D] focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Submit footwear search"
          className="w-7 h-7 rounded-full bg-[#111311] text-white flex items-center justify-center hover:bg-[#3B664A] transition-colors shrink-0"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
        {dropdown}
        <div role="status" aria-live="polite" className="sr-only">
          {status}
        </div>
      </form>
    );
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submitSearch();
      }}
      className={`mt-3 pt-3 flex items-center gap-2 animate-fade-in ${
        isV62 ? 'border-t border-[#E5E8E3]' : 'border-t border-ivory-300'
      }`}
    >
      <div className="relative flex-1">
        <input
          type="text"
          role="combobox"
          aria-label="Search footwear"
          aria-autocomplete="list"
          aria-expanded={open && items.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          placeholder="Search by model or style, e.g. Penny Loafer, Chelsea…"
          className={`w-full bg-white px-4 py-3 pl-10 text-xs text-charcoal-900 placeholder:text-charcoal-400 focus:outline-none ${
            isV62
              ? 'border border-[#DFE3DC] rounded-full focus:border-[#3B664A]'
              : 'border border-ivory-300 rounded-xs focus:border-charcoal-800'
          }`}
        />
        <Search className="w-4 h-4 text-charcoal-400 absolute left-3.5 top-3.5" aria-hidden="true" />
        {dropdown}
        <div role="status" aria-live="polite" className="sr-only">
          {status}
        </div>
      </div>
      <button
        type="submit"
        className={`px-4 py-3 text-xs uppercase tracking-wider font-medium ${
          isV62
            ? 'bg-[#111311] text-white rounded-full hover:bg-[#3B664A]'
            : 'bg-charcoal-900 text-ivory-50 rounded-xs hover:bg-charcoal-800'
        }`}
      >
        Search
      </button>
      <button type="button" onClick={onDone} aria-label="Close search" className="p-3 text-charcoal-500 hover:text-charcoal-800">
        <X className="w-4 h-4" />
      </button>
    </form>
  );
};
