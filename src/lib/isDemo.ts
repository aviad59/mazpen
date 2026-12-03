/** True only in the demo build (`vite --mode demo`). Statically replaced by Vite, so demo code is tree-shaken from production. */
export const IS_DEMO = import.meta.env.MODE === "demo";
