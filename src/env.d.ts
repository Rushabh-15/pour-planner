/// <reference types="astro/client" />

// @fontsource packages are imported for their side effects (CSS @font-face) and
// don't ship type declarations for the bare import.
declare module '@fontsource-variable/inter';

interface Window {
  /** The address bar's query string, set up by src/components/Analytics.astro. */
  planAddress?: { readonly query: string; show(search: string): void };
}
