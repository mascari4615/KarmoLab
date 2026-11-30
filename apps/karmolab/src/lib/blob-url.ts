export function retainBlobUrl(blob: Blob): { url: string; release: () => void } {
  const url = URL.createObjectURL(blob);
  return { url, release: () => URL.revokeObjectURL(url) };
}
