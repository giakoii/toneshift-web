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
