import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authService, AuthUser, SavedAddress } from '@/services/authService';
import { COOKIE_SESSION_TOKEN } from '@/lib/auth';
import { isBackendUnreachable } from '@/lib/utils';

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  login: (email: string, password: string) => Promise<boolean>;
  loginWithGoogle: (credential: string) => Promise<boolean>;
  loginAsDemo: (role?: 'patron' | 'admin') => Promise<boolean>;
  register: (name: string, email: string, password: string, phone?: string, turnstileToken?: string) => Promise<boolean>;
  addAddress: (address: SavedAddress) => Promise<boolean>;
  updateProfile: (data: { name?: string; phone?: string }) => Promise<string | null>;
  updateAddress: (id: string, address: Partial<SavedAddress>) => Promise<string | null>;
  removeAddress: (id: string) => Promise<string | null>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string | null>;
  resetPassword: (resetToken: string, newPassword: string) => Promise<string | null>;
  logout: () => void;
  checkAuth: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      login: async (email, password) => {
        set({ isLoading: true, error: null });
        try {
          const res = await authService.login(email, password);
          set({
            user: res.user,
            token: COOKIE_SESSION_TOKEN,
            isAuthenticated: true,
            isLoading: false,
          });
          return true;
        } catch (err: any) {
          // Simulated sessions exist only in local development; production always requires real API auth.
          const offline = import.meta.env.DEV && isBackendUnreachable(err);
          if (offline && email === 'patron@footzi.in' && password === 'Footzi@2026') {
            console.warn('[Footzi Auth] Live login unavailable, falling back to simulated patron session.');
            set({
              user: {
                _id: 'demo-user-1',
                name: 'Arjun Kapoor',
                email: 'patron@footzi.in',
                role: 'customer',
                phone: '+91 98765 43210',
              },
              token: 'demo-jwt-token-authenticated',
              isAuthenticated: true,
              isLoading: false,
            });
            return true;
          }
          if (offline && email === 'demo-admin@footzi.in' && password === 'Footzi@2026') {
            console.warn('[Footzi Auth] Live login unavailable, falling back to simulated admin session.');
            set({
              user: {
                _id: 'demo-admin-1',
                name: 'Demo Admin',
                email: 'demo-admin@footzi.in',
                role: 'demo_admin',
              },
              token: 'demo-jwt-token-admin',
              isAuthenticated: true,
              isLoading: false,
            });
            return true;
          }

          set({ error: err.message || 'Login failed', isLoading: false });
          return false;
        }
      },

      loginAsDemo: async (role = 'patron') => {
        // The public Admin Demo is a read-only account; the full admin account keeps a private password
        const email = role === 'admin' ? 'demo-admin@footzi.in' : 'patron@footzi.in';
        return get().login(email, 'Footzi@2026');
      },

      loginWithGoogle: async (credential) => {
        set({ isLoading: true, error: null });
        try {
          const res = await authService.googleAuth(credential);
          set({
            user: res.user,
            token: COOKIE_SESSION_TOKEN,
            isAuthenticated: true,
            isLoading: false,
          });
          return true;
        } catch (err: any) {
          set({ error: err.message || 'Google sign-in failed', isLoading: false });
          return false;
        }
      },

      register: async (name, email, password, phone, turnstileToken) => {
        set({ isLoading: true, error: null });
        try {
          const res = await authService.register({
            name,
            email,
            password,
            phone,
            ...(turnstileToken ? { turnstileToken } : {}),
          });
          set({
            user: res.user,
            token: COOKIE_SESSION_TOKEN,
            isAuthenticated: true,
            isLoading: false,
          });
          return true;
        } catch (err: any) {
          set({ error: err.message || 'Registration failed', isLoading: false });
          return false;
        }
      },

      addAddress: async (address) => {
        const { token, user } = get();
        if (!token) return false;
        set({ error: null });

        try {
          const updatedUser = await authService.addAddress(address, token);
          set({ user: updatedUser });
          return true;
        } catch (err: any) {
          // If backend offline in simulated demo mode, append locally
          if (token.startsWith('demo-jwt-token') && user) {
            const existing = user.addresses || [];
            const next = address.isDefault
              ? existing.map((a) => ({ ...a, isDefault: false }))
              : [...existing];
            next.push(address);
            set({ user: { ...user, addresses: next } });
            return true;
          }
          set({ error: err.message || 'Failed to save address' });
          return false;
        }
      },

      // Account edits resolve to null on success or to a message the page can show
      updateProfile: async (data) => {
        const { token } = get();
        if (!token) return 'Please sign in again.';
        try {
          set({ user: await authService.updateProfile(data, token) });
          return null;
        } catch (err: any) {
          return err.message || 'Failed to update your profile';
        }
      },

      updateAddress: async (id, address) => {
        const { token } = get();
        if (!token) return 'Please sign in again.';
        try {
          set({ user: await authService.updateAddress(id, address, token) });
          return null;
        } catch (err: any) {
          return err.message || 'Failed to update the address';
        }
      },

      removeAddress: async (id) => {
        const { token } = get();
        if (!token) return 'Please sign in again.';
        try {
          set({ user: await authService.deleteAddress(id, token) });
          return null;
        } catch (err: any) {
          return err.message || 'Failed to remove the address';
        }
      },

      changePassword: async (currentPassword, newPassword) => {
        const { token } = get();
        if (!token) return 'Please sign in again.';
        try {
          const res = await authService.changePassword(currentPassword, newPassword, token);
          // The server voids older tokens and sets a fresh HttpOnly cookie
          set({ user: res.user, token: COOKIE_SESSION_TOKEN, isAuthenticated: true });
          return null;
        } catch (err: any) {
          return err.message || 'Failed to change your password';
        }
      },

      resetPassword: async (resetToken, newPassword) => {
        try {
          const res = await authService.resetPassword(resetToken, newPassword);
          set({ user: res.user, token: COOKIE_SESSION_TOKEN, isAuthenticated: true, error: null });
          return null;
        } catch (err: any) {
          return err.message || 'Could not reset your password';
        }
      },

      logout: () => {
        const currentToken = get().token;
        void authService.logout(currentToken);
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          error: null,
        });
      },

      checkAuth: async () => {
        const { token, isAuthenticated } = get();
        if (!token && !isAuthenticated) return;

        // Auto-heal legacy mock tokens from local storage so live backend routes work cleanly
        if (token?.startsWith('demo-jwt-token')) {
          set({ user: null, token: null, isAuthenticated: false });
          return;
        }

        try {
          const user = await authService.getMe(token || COOKIE_SESSION_TOKEN);
          set({ user, token: token && token !== COOKIE_SESSION_TOKEN ? token : COOKIE_SESSION_TOKEN, isAuthenticated: true });
        } catch {
          // Cookie/token expired, revoked, or invalid
          set({ user: null, token: null, isAuthenticated: false });
        }
      },

      clearError: () => set({ error: null }),
    }),
    {
      name: 'footzi-auth-storage',
      // Never persist raw JWTs in localStorage: real sessions live solely in the HttpOnly cookie
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        if (state.isAuthenticated && !state.token) {
          state.token = COOKIE_SESSION_TOKEN;
        }
        // Scrub any legacy raw token stored before the HttpOnly cookie migration
        try {
          const raw = localStorage.getItem('footzi-auth-storage');
          if (raw && raw.includes('"token"')) {
            const parsed = JSON.parse(raw);
            if (parsed?.state && 'token' in parsed.state) {
              delete parsed.state.token;
              localStorage.setItem('footzi-auth-storage', JSON.stringify(parsed));
            }
          }
        } catch {
          // Ignore storage errors
        }
      },
    }
  )
);
