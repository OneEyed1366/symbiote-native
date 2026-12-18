export type ImageResult = {
  uri: string;
  width: number;
  height: number;
  scale: number;
};
export function createIconSourceCache() {
  const cache = new Map<string, ImageResult>();
  const setValue = (key: string, value: ImageResult) => cache.set(key, value);
  const get = (key: string) => cache.get(key);
  return {
    setValue,
    get,
  };
}
