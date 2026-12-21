import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, ShoppingBag, Heart, User, Menu, X, ArrowRight, LogOut, Shield } from 'lucide-react';
import { useCartStore } from '@/store/useCartStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { SearchSuggest } from '@/components/common/SearchSuggest';
import { BrandMark } from '@/components/common/BrandMark';
import { isAdminRole } from '@/utils/rbac';

export const Navbar: React.FC = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{ top: number; height: number } | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  
  const location = useLocation();
  const navigate = useNavigate();
  const { toggleCart, getTotalItemsCount, wishlist } = useCartStore();
  const { user, isAuthenticated, logout } = useAuthStore();
  const storefrontTheme = useSettingsStore((s) => s.settings.storefrontTheme);
  const isV62 = storefrontTheme !== 'classic';
  const totalCartCount = getTotalItemsCount();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close mobile menu on route change or search param change
  useEffect(() => {
    setMobileMenuOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  // Lock body scroll when mobile menu drawer is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);


  const toggleMobileMenu = () => {
    setMobileMenuOpen((prev) => {
      if (!prev) {
        const rect = headerRef.current?.getBoundingClientRect();
        setMenuAnchor({
          top: Math.max(0, Math.round(rect?.top ?? 0)),
          height: Math.round(rect?.height ?? 0),
        });
        setUserMenuOpen(false);
        setSearchOpen(false);
      }
      return !prev;
    });
  };

  const navLinks = [
    { name: 'Collections', href: '/shop' },
    { name: 'Sports', href: '/shop?category=Sports' },
    { name: 'Sneakers', href: '/shop?category=Sneakers' },
    { name: 'Oxfords', href: '/shop?category=Oxfords' },
    { name: 'Boots', href: '/shop?category=Boots' },
    { name: 'Heritage Edit', href: '/shop?badge=Artisan+Heritage' },
  ];

  const floatingScrolled = isV62 && isScrolled;

  return (
    <>
    {mobileMenuOpen && menuAnchor && menuAnchor.height > 0 && (
      <div aria-hidden="true" className="lg:hidden shrink-0" style={{ height: menuAnchor.height }} />
    )}
    <header
      ref={headerRef}
      style={mobileMenuOpen ? { top: `${menuAnchor?.top ?? 0}px` } : undefined}
      className={`print:hidden ${
        mobileMenuOpen ? 'fixed inset-x-0 lg:sticky lg:!top-0' : 'sticky top-0'
      } ${userMenuOpen || mobileMenuOpen ? 'z-50' : 'z-40'} w-full transition-[padding,background-color] duration-300 ${
        isV62
          ? floatingScrolled
            ? 'bg-transparent py-2 pointer-events-none'
            : `bg-[#ECEEEB]/90 ${mobileMenuOpen ? '' : 'backdrop-blur-md'} py-3 sm:py-3.5`
          : isScrolled
            ? 'bg-ivory-100/95 backdrop-blur-md shadow-subtle border-b border-ivory-300/80 py-3.5'
            : 'bg-ivory-100/90 backdrop-blur-sm border-b border-ivory-200 py-4'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 relative pointer-events-auto">
        <div
          className={`flex items-center justify-between gap-1 sm:gap-2 transition-all duration-300 ${
            isV62
              ? isScrolled
                ? 'bg-white/90 backdrop-blur-xl rounded-full px-2.5 sm:px-5 lg:px-6 py-1.5 sm:py-2 shadow-[0_12px_32px_rgba(17,19,17,0.12)] border border-[#D4DAD1] ring-1 ring-black/[0.03]'
                : 'bg-white rounded-full px-2.5 sm:px-5 lg:px-6 py-2 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-[#E5E8E3]'
              : ''
          }`}
        >
          {/* Mobile hamburger menu toggle */}
          <div className="flex items-center lg:hidden shrink-0">
            <button
              type="button"
              onClick={toggleMobileMenu}
              className="p-2 sm:p-2.5 text-charcoal-800 hover:text-charcoal-950 focus:outline-none"
              aria-label={mobileMenuOpen ? 'Close mobile menu' : 'Open mobile menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          {/* Brand Logo */}
          <div className="flex items-center shrink-0">
            <Link to="/" className="flex items-center gap-1.5 sm:gap-2.5 group">
              {isV62 && (
                <BrandMark className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 text-[#111311] group-hover:text-[#3B664A] transition-colors" />
              )}
              <div className="flex flex-col items-start">
                <span
                  className={`${
                    isV62
                      ? 'text-lg sm:text-2xl tracking-[0.14em] sm:tracking-[0.22em] text-[#181A18]'
                      : 'font-serif text-xl sm:text-3xl tracking-widest text-charcoal-900'
                  } font-semibold group-hover:text-[#3B664A] transition-colors uppercase`}
                >
                  FOOTZI
                </span>
                {!isV62 && (
                  <span className="text-[9px] tracking-ultra text-charcoal-500 uppercase -mt-1 font-light">
                    Agra • Atelier
                  </span>
                )}
              </div>
            </Link>
          </div>

          {/* Desktop Navigation Links */}
          <nav className={`hidden lg:flex items-center ${isV62 ? 'space-x-1.5' : 'space-x-8'}`}>
            {navLinks.map((link) => {
              const isActive = location.pathname + location.search === link.href;
              return (
                <Link
                  key={link.name}
                  to={link.href}
                  className={
                    isV62
                      ? `px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-200 ${
                          isActive
                            ? 'bg-[#111311] text-white'
                            : 'text-[#4A4E49] hover:text-[#181A18] hover:bg-[#F3F5F2]'
                        }`
                      : `text-xs uppercase tracking-widest font-medium transition-all duration-200 relative py-1 ${
                          isActive
                            ? 'text-charcoal-950 font-semibold'
                            : 'text-charcoal-700 hover:text-charcoal-950'
                        }`
                  }
                >
                  {link.name}
                  {!isV62 && isActive && (
                    <span className="absolute bottom-0 left-0 w-full h-[1.5px] bg-charcoal-900" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Action Icons */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            {/* Inline Capsule Search Pill with Live Type-Ahead on Desktop for v62 */}
            {isV62 && <SearchSuggest variant="capsule" onDone={() => setSearchOpen(false)} />}

            {/* Search Toggle */}
            <button
              onClick={() => setSearchOpen(!searchOpen)}
              className={`${isV62 ? 'md:hidden ' : ''}p-2 sm:p-2.5 text-charcoal-700 hover:text-charcoal-950 transition-colors`}
              aria-label="Search footwear"
            >
              <Search className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            {/* Wishlist Icon */}
            <Link
              to="/wishlist"
              className="p-2 sm:p-2.5 text-charcoal-700 hover:text-charcoal-950 transition-colors relative flex items-center"
              aria-label="View Wishlist"
            >
              <div className="relative">
                <Heart className="w-4 h-4 sm:w-5 sm:h-5" />
                {wishlist.length > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2 text-[10px] font-bold min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center ${
                      isV62 ? 'bg-[#3B664A] text-white' : 'bg-sand-400 text-charcoal-950'
                    }`}
                  >
                    {wishlist.length}
                  </span>
                )}
              </div>
            </Link>

            {/* Account Popover / Login Link */}
            {isAuthenticated && user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-1.5 p-1 sm:p-1.5 text-charcoal-700 hover:text-charcoal-950 focus:outline-none"
                  aria-label="User profile menu"
                >
                  <div
                    className={`w-7 h-7 rounded-full border flex items-center justify-center text-[11px] font-bold ${
                      isV62
                        ? 'bg-[#E3F2E7] text-[#2F6242] border-[#C5DEC9]'
                        : 'bg-sand-200 text-charcoal-900 border-sand-400/50'
                    }`}
                  >
                    {user.name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()}
                  </div>
                </button>

                {/* Dropdown Menu */}
                {userMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setUserMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      className={`absolute right-0 mt-2 w-48 bg-white opacity-100 shadow-xl overflow-hidden z-50 ${
                        isV62 ? 'border border-[#E5E8E3] rounded-2xl' : 'border border-ivory-300 rounded-xs'
                      }`}
                      onMouseLeave={() => setUserMenuOpen(false)}
                    >
                    <div className={`px-3.5 py-2.5 border-b ${isV62 ? 'border-[#ECEEEB]' : 'border-ivory-200'}`}>
                      <p className="text-xs font-semibold text-charcoal-900 truncate">{user.name}</p>
                      <p className="text-[10px] text-charcoal-500 truncate">{user.email}</p>
                    </div>

                    <Link
                      to="/account"
                      onClick={() => setUserMenuOpen(false)}
                      className={`block px-3.5 py-2 text-xs text-charcoal-700 hover:text-charcoal-950 ${
                        isV62 ? 'hover:bg-[#F5F7F4]' : 'hover:bg-ivory-100'
                      }`}
                    >
                      Account & Orders
                    </Link>

                    {isAdminRole(user.role) && (
                      <Link
                        to="/admin"
                        onClick={() => setUserMenuOpen(false)}
                        className={`block px-3.5 py-2 text-xs font-semibold ${
                          isV62
                            ? 'text-[#3B664A] hover:bg-[#E3F2E7]/60'
                            : 'text-sand-700 hover:bg-sand-50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5" /> Admin Control Deck
                        </span>
                      </Link>
                    )}

                    <div className={`border-t ${isV62 ? 'border-[#ECEEEB]' : 'border-ivory-200'}`}>
                      <button
                        onClick={() => {
                          logout();
                          setUserMenuOpen(false);
                          navigate('/');
                        }}
                        className="w-full text-left px-3.5 py-2.5 text-xs text-red-600 hover:bg-red-50 flex items-center gap-1.5"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Sign Out
                      </button>
                    </div>
                  </div>
                  </>
                )}
              </div>
            ) : (
              <Link
                to="/login"
                className="p-2 sm:p-2.5 text-charcoal-700 hover:text-charcoal-950 transition-colors"
                aria-label="Sign In"
              >
                <User className="w-4 h-4 sm:w-5 sm:h-5" />
              </Link>
            )}

            {/* Cart Drawer Toggle */}
            <button
              onClick={toggleCart}
              className={
                isV62
                  ? 'ml-0.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#111311] hover:bg-[#3B664A] text-white transition-colors relative flex items-center gap-1 sm:gap-1.5 group shrink-0'
                  : 'p-2 sm:p-2.5 text-charcoal-900 hover:text-sand-600 transition-colors relative flex items-center gap-2 group shrink-0'
              }
              aria-label="Shopping Bag"
            >
              <div className="relative flex items-center">
                <ShoppingBag className={`w-4 h-4 transition-colors ${isV62 ? 'text-white' : 'sm:w-5 sm:h-5 text-charcoal-900 group-hover:text-sand-600'}`} />
                {!isV62 && totalCartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-charcoal-900 text-ivory-50 text-[10px] font-bold px-1.5 py-0.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center">
                    {totalCartCount}
                  </span>
                )}
              </div>
              {isV62 ? (
                <>
                  <span className="hidden sm:inline text-xs font-medium text-white">
                    {`Bag${totalCartCount > 0 ? ` (${totalCartCount})` : ''}`}
                  </span>
                  {totalCartCount > 0 && (
                    <span className="sm:hidden text-[11px] font-semibold text-white">{totalCartCount}</span>
                  )}
                </>
              ) : (
                <span className="hidden sm:inline-block text-xs uppercase tracking-widest font-medium text-charcoal-700">
                  Bag
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Quick Search Slide-Down Bar */}
        {searchOpen && <SearchSuggest onDone={() => setSearchOpen(false)} />}

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <div
            className={
              isV62
                ? 'lg:hidden absolute inset-x-3 top-[calc(100%+8px)] bg-white border border-[#E5E8E3] rounded-[24px] px-5 py-5 shadow-2xl animate-fade-in z-50 max-h-[calc(100vh-110px)] overflow-y-auto overscroll-contain pointer-events-auto'
                : 'lg:hidden absolute inset-x-0 top-full bg-ivory-100 border-b border-ivory-300 px-6 py-6 shadow-2xl animate-fade-in z-50 max-h-[calc(100vh-90px)] overflow-y-auto overscroll-contain pointer-events-auto'
            }
          >
            <div className="flex flex-col space-y-2.5">
              {navLinks.map((link) => (
                <Link
                  key={link.name}
                  to={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={
                    isV62
                      ? 'text-sm font-medium text-[#181A18] hover:text-[#3B664A] hover:bg-[#F5F7F4] flex items-center justify-between px-3.5 py-2.5 rounded-xl transition-colors'
                      : 'text-sm font-medium uppercase tracking-widest text-charcoal-800 hover:text-charcoal-950 flex items-center justify-between py-2 border-b border-ivory-200'
                  }
                >
                  <span>{link.name}</span>
                  <ArrowRight className={`w-4 h-4 ${isV62 ? 'text-[#3B664A]' : 'text-charcoal-400'}`} />
                </Link>
              ))}
              <div className={`pt-3 flex flex-col gap-1.5 ${isV62 ? 'border-t border-[#ECEEEB]' : ''}`}>
                {isAuthenticated && user ? (
                  <Link
                    to="/account"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`text-xs uppercase tracking-wider font-semibold text-charcoal-800 py-2 flex items-center gap-2 ${isV62 ? 'px-3.5 rounded-xl hover:bg-[#F5F7F4]' : ''}`}
                  >
                    <User className={`w-4 h-4 ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`} /> Account & Orders
                  </Link>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`text-xs uppercase tracking-wider font-semibold text-charcoal-800 py-2 flex items-center gap-2 ${isV62 ? 'px-3.5 rounded-xl hover:bg-[#F5F7F4]' : ''}`}
                  >
                    <User className={`w-4 h-4 ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`} /> Sign In / Register
                  </Link>
                )}
                <Link
                  to="/track-order"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`text-xs uppercase tracking-wider font-medium text-charcoal-600 py-1.5 flex items-center gap-2 ${isV62 ? 'px-3.5 rounded-xl hover:bg-[#F5F7F4]' : ''}`}
                >
                  Track an Order
                </Link>
                {isAuthenticated && isAdminRole(user?.role) && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`text-xs uppercase tracking-wider font-semibold py-2 flex items-center gap-2 ${
                      isV62 ? 'px-3.5 rounded-xl text-[#3B664A] hover:bg-[#E3F2E7]/60' : 'text-sand-600'
                    }`}
                  >
                    <Shield className="w-4 h-4" /> Admin Control Deck
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
    {mobileMenuOpen && (
      <div
        className="lg:hidden fixed inset-0 bg-charcoal-950/45 backdrop-blur-xs z-30"
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />
    )}
    </>
  );
};
