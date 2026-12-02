import assert from 'node:assert/strict';

// Compare specified ink with the surface behind the rendered glyphs, including gradients.
// Antialiased edge pixels locate the text but never stand in for its foreground color.
export async function inspectTextContrast(page, locator, label) {
  const position = await page.evaluate(() => [scrollX, scrollY]);
  await locator.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
  const style = await locator.evaluate(element => {
    const computed = getComputedStyle(element);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.fillStyle = computed.webkitTextFillColor || computed.color;
    context.fillRect(0, 0, 1, 1);
    const rgba = [...context.getImageData(0, 0, 1, 1).data];
    let opaque = true;
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const paint = getComputedStyle(ancestor);
      if (Number(paint.opacity) !== 1 || paint.mixBlendMode !== 'normal' || paint.filter !== 'none') opaque = false;
    }
    return {
      text: element.textContent.trim(), rgba, opaque,
      size: parseFloat(computed.fontSize), weight: Number(computed.fontWeight),
      old: element.style.getPropertyValue('-webkit-text-fill-color'),
      priority: element.style.getPropertyPriority('-webkit-text-fill-color'),
    };
  });
  assert.ok(style.opaque && style.rgba[3] === 255, `A composed foreground requires separate measurement: ${label}`);
  const screenshotOptions = { animations: 'disabled', scale: 'css' };
  const visible = await locator.screenshot(screenshotOptions);
  let hidden;
  try {
    await locator.evaluate(element => element.style.setProperty('-webkit-text-fill-color', 'transparent', 'important'));
    hidden = await locator.screenshot(screenshotOptions);
  } finally {
    await locator.evaluate((element, { old, priority }) => {
      if (old) element.style.setProperty('-webkit-text-fill-color', old, priority);
      else element.style.removeProperty('-webkit-text-fill-color');
    }, style);
    await page.evaluate(([left, top]) => scrollTo({ left, top, behavior: 'instant' }), position);
  }
  const measurement = await page.evaluate(async ({ nativeImage, bareImage, foreground }) => {
    async function readPixels(base64) {
      const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      image.close();
      return context.getImageData(0, 0, canvas.width, canvas.height);
    }
    function linear(byte) {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }
    function luminance(rgb) {
      return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
    }
    const [image, background] = await Promise.all([readPixels(nativeImage), readPixels(bareImage)]);
    if (image.width !== background.width || image.height !== background.height) throw new Error('Text masking changed the measured geometry');
    const foregroundLuminance = luminance(foreground);
    let min = Infinity;
    let sampled = 0;
    let worst = null;
    for (let i = 0; i < image.data.length; i += 4) {
      const channelDeltas = [0, 1, 2].map(channel => Math.abs(image.data[i + channel] - background.data[i + channel]));
      if (Math.max(...channelDeltas) < 3) continue;
      const rgb = background.data.subarray(i, i + 3);
      const backgroundLuminance = luminance(rgb);
      const ratio = (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
      if (ratio < min) {
        min = ratio;
        worst = [...rgb];
      }
      sampled++;
    }
    return { min: Number.isFinite(min) ? min : null, sampled, worst, foreground: foreground.slice(0, 3) };
  }, { nativeImage: visible.toString('base64'), bareImage: hidden.toString('base64'), foreground: style.rgba });
  const large = style.size >= 24 || (style.size >= 56 / 3 && style.weight >= 700);
  const required = large ? 3 : 4.5;
  assert.ok(measurement.sampled >= 2 && measurement.min >= required, `${label}: ${JSON.stringify(measurement)}; requires ${required}`);
  return { label, text: style.text, required, ...measurement };
}
