/** Next includes the loader's Function#toString in the persistent cache key.
 * Minification changes closure names between cron and page bundles. A bound
 * function has a native, bundle-independent representation; each caller must
 * supply a distinct, versioned keyParts for its stream or status record. */
export function hostedCacheLoader<T>(load: () => Promise<T>): () => Promise<T> {
  return load.bind(undefined);
}
