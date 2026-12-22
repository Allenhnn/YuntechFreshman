/** Packs a picture as PNG off the main thread (canvasSaver.ts). */
self.onmessage = (e: MessageEvent<ImageBitmap>) => {
  const bmp = e.data;
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  c.convertToBlob({ type: 'image/png' }).then((b) => self.postMessage(b), () => self.postMessage(null));
};
