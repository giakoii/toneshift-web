import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { exceedsPixelLimit, prepareImage, prepareMeterImage } from './prepare-image.mjs';

const image = (width, height) => sharp({ create: { width, height, channels: 4, background: '#0000' } });

test('doubles a small PNG and composites transparent margins over white', async () => {
    const input = await image(768, 1087).png().toBuffer();
    const output = sharp(await prepareImage(input));
    const { format, width, height, hasAlpha } = await output.metadata();
    const sample = await output.extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();

    assert.deepEqual({ format, width, height, hasAlpha }, { format: 'png', width: 1536, height: 2174, hasAlpha: false });
    assert.ok(sample.every(channel => channel === 255));
});

test('uses the rotation-corrected dimensions and keeps JPEG format', async () => {
    const input = await image(1200, 750).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const { format, width, height, orientation } = await sharp(await prepareImage(input)).metadata();

    assert.deepEqual({ format, width, height, orientation }, { format: 'jpeg', width: 1500, height: 2400, orientation: undefined });
});

test('does not enlarge an image past the height limit', async () => {
    const input = await image(500, 2500).png().toBuffer();
    const { width, height } = await sharp(await prepareImage(input)).metadata();

    assert.ok(width > 500);
    assert.ok(height <= 3072);
});

test('keeps existing full-size images byte-for-byte', async () => {
    const input = await image(3024, 4032).jpeg().toBuffer();

    assert.equal(await prepareImage(input), input);
});

test('flags only images above the 25 megapixel limit', async () => {
    assert.equal(await exceedsPixelLimit(await image(5000, 5000).png().toBuffer()), false);
    assert.equal(await exceedsPixelLimit(await image(5001, 5000).png().toBuffer()), true);
});

test('creates a normalized sharpened PNG for meter suggestions', async () => {
    const input = await image(768, 1087).png().toBuffer();
    const output = sharp(await prepareMeterImage(input));
    const { format, width, height, hasAlpha } = await output.metadata();

    assert.deepEqual({ format, width, height, hasAlpha }, { format: 'png', width: 1536, height: 2174, hasAlpha: false });
});
