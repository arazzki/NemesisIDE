export function loadFeatureModules() {
  return Object.values(import.meta.glob('./*/index.js', { eager: true }))
    .map((m) => m.default)
    .filter((m) => m && m.id);
}
