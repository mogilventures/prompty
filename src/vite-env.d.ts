/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CONVEX_URL: string;
  readonly VITE_STRIPE_EVENT_KIT_URL?: string;
  readonly VITE_STRIPE_TEAM_EVENT_URL?: string;
  readonly VITE_STRIPE_TEAM_MONTHLY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
