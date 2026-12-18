import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';

const exec = promisify(execFile);
const MAX_TITLE_LENGTH = 120;
const TESSDATA = '/usr/share/tesseract-ocr/5/tessdata';
const NON_TITLES = /^(?:allegro|andante|largo|adagio|lento|vivace|presto|moderato|tempo|bản nhạc|sheet music)(?:[.!:]|\s+[\d= ]+)?$/iu;
const CREDIT = /^(?:(?:nhạc|lời|sáng tác|hòa âm|composer|lyrics|arrangement)\s*[:–-]|(?:music|lyrics|arranged)\s+by\b)/iu;

export function pickTitle(tsv, pageWidth) {
    const lines = new Map();
    for (const row of tsv.split(/\r?\n/)) {
        const [level, page, block, paragraph, line, , left, , width, height, confidence, word] = row.split('\t');
        if (level !== '5' || !word?.trim()) continue;
        const [x, wordWidth, wordHeight, certainty] = [left, width, height, confidence].map(Number);
        if (!Number.isFinite(x) || !(wordWidth > 0) || !(wordHeight > 0) || !Number.isFinite(certainty)) continue;
        const key = [page, block, paragraph, line].join('/');
        const words = lines.get(key) ?? [];
        words.push({ left: x, width: wordWidth, height: wordHeight, confidence: certainty, word: word.trim() });
        lines.set(key, words);
    }

    let best = null;
    for (const words of lines.values()) {
        const text = words.map(({ word }) => word).join(' ').normalize('NFC');
        const letters = text.match(/\p{L}/gu)?.length ?? 0;
        if (text.length > MAX_TITLE_LENGTH || letters < 2 || letters < text.length / 2 || /[\p{Cc}\p{Cf}]/u.test(text) ||
            NON_TITLES.test(text) || CREDIT.test(text)) continue;

        const left = Math.min(...words.map((word) => word.left));
        const right = Math.max(...words.map((word) => word.left + word.width));
        const center = (left + right) / (2 * pageWidth);
        const height = words.reduce((sum, word) => sum + word.height, 0) / words.length;
        const confidence = words.reduce((sum, word) => sum + word.confidence, 0) / words.length;
        if (center < 0.10 || center > 0.86 || height < Math.max(12, pageWidth * 0.018) || confidence < 65) continue;
        if (letters === 2 && (confidence < 85 || Math.abs(center - 0.5) > 0.3)) continue;

        const rank = height * (1 - Math.abs(center - 0.5) / 2) * (confidence / 100);
        if (!best || rank > best.rank) best = { text, rank };
    }
    return best?.text ?? '';
}

async function runTool(program, args, signal) {
    signal.throwIfAborted();
    const { stdout } = await exec('/usr/bin/prlimit', ['--as=536870912', '--fsize=16777216', '--', program, ...args], {
        signal,
        killSignal: 'SIGKILL',
        maxBuffer: 128 * 1024,
        env: { LANG: 'C.UTF-8', OMP_THREAD_LIMIT: '1' },
    });
    return stdout;
}

export async function recognizeTitle(input, isImage, directory, jobSignal) {
    const signal = AbortSignal.any([jobSignal, AbortSignal.timeout(6500)]);
    let page = input;
    if (!isImage) {
        const firstPage = join(directory, 'title-page');
        await runTool('/usr/bin/pdftoppm', ['-f', '1', '-l', '1', '-singlefile', '-scale-to', '2000', '-png', input, firstPage], signal);
        page = firstPage + '.png';
    }

    const { data, info } = await sharp(page, { limitInputPixels: 25_000_000 })
        .autoOrient()
        .resize({ width: 1600, height: 2300, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
    signal.throwIfAborted();
    const heading = join(directory, 'title-crop.png');
    await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
        .extract({ left: 0, top: 0, width: info.width, height: Math.ceil(info.height / 4) })
        .png()
        .toFile(heading);

    const tsv = await runTool('/usr/bin/tesseract', [heading, 'stdout', '--tessdata-dir', TESSDATA,
        '-l', 'vie+eng', '--oem', '1', '--psm', '11', 'tsv'], signal);
    return pickTitle(tsv, info.width);
}
