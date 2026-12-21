import sharp from 'sharp';

const SMALL_IMAGE_WIDTH = 1024;
const MAX_WIDTH = 1536;
const MAX_HEIGHT = 3072;

export async function prepareImage(data) {
    const { format, autoOrient: { width, height } } = await sharp(data).metadata();
    if (width >= SMALL_IMAGE_WIDTH) return data;

    const scale = Math.min(2, MAX_WIDTH / width, MAX_HEIGHT / height);
    if (scale <= 1) return data;

    const image = sharp(data, { limitInputPixels: MAX_WIDTH * MAX_HEIGHT })
        .autoOrient()
        .flatten({ background: '#ffffff' })
        .resize({ width: Math.floor(width * scale), kernel: 'lanczos3' })
        .greyscale();
    if (format === 'jpeg') image.jpeg({ quality: 95 });
    return image.toBuffer();
}

// A second, sharpened pass is used only to suggest a missing meter.
// The original MusicXML remains the score returned to the browser.
export async function prepareMeterImage(data) {
    const { width, height } = await sharp(data).metadata();
    if (!width || !height) throw new Error('Unable to read image dimensions.');
    const scale = Math.min(2, MAX_WIDTH / width, MAX_HEIGHT / height);
    const image = sharp(data, { limitInputPixels: MAX_WIDTH * MAX_HEIGHT })
        .autoOrient()
        .flatten({ background: '#ffffff' })
        .resize({ width: Math.max(1, Math.floor(width * Math.max(1, scale))), kernel: 'lanczos3' })
        .greyscale()
        .normalize()
        .sharpen({ sigma: 1.2 });
    return image.png().toBuffer();
}
