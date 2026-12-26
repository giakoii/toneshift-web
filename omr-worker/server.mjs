import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exceedsPixelLimit, prepareImage, prepareMeterImage } from './prepare-image.mjs';
import { recognizeTitle } from './recognize-title.mjs';
import { inspectScoreStructure } from './inspect-score.mjs';

const MAX_INPUT = 4 * 1024 * 1024;
const MAX_OUTPUT = 4 * 1024 * 1024;
const MAX_PDFINFO_OUTPUT = 128 * 1024;
const JOB_TIMEOUT = Number(process.env.OMR_WORKER_TIMEOUT_MS ?? 90_000);
const token = process.env.OMR_WORKER_TOKEN;

if (!token || token.trim().length < 32 || !Number.isInteger(JOB_TIMEOUT) || JOB_TIMEOUT < 1 || JOB_TIMEOUT > 300_000) {
    console.error('Configure OMR_WORKER_TOKEN (at least 32 characters) and a job timeout between 1 and 300000 ms.');
    process.exit(1);
}

const formats = new Map([
    ['application/pdf', { extension: 'pdf', signature: Buffer.from('%PDF-') }],
    ['image/jpeg', { extension: 'jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) }],
    ['image/png', { extension: 'png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
]);
const authorization = hash(`Bearer ${token}`);
const audiveris = process.env.AUDIVERIS_BIN ?? '/opt/audiveris/bin/Audiveris';
const unsupported = 'Tệp phải là PDF, JPEG hoặc PNG hợp lệ.';
const noScore = 'Không nhận dạng được bản nhạc. Hãy thử tệp rõ nét hơn hoặc tải lên MusicXML.';
let busy = false;

class RequestError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function hash(value) {
    return createHash('sha256').update(value).digest();
}

function sendJson(response, status, payload) {
    if (response.destroyed) return;
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Connection': 'close',
    });
    response.end(JSON.stringify(payload));
}

async function readUpload(request, signature) {
    const chunks = [];
    let size = 0;

    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > MAX_INPUT) throw new RequestError(413, 'Tệp vượt quá giới hạn 4 MiB.');
        chunks.push(chunk);
    }

    if (size === 0) throw new RequestError(400, 'Tệp tải lên trống.');
    const data = Buffer.concat(chunks, size);
    if (!data.subarray(0, signature.length).equals(signature)) throw new RequestError(415, unsupported);
    return data;
}

async function rasterizePdfPage(input, outputPrefix, signal, directory) {
    const child = spawn('/usr/bin/prlimit', [
        '--as=536870912', '--fsize=16777216', '--',
        '/usr/bin/pdftoppm', '-f', '1', '-l', '1', '-singlefile',
        '-r', '96', '-png', input, outputPrefix,
    ], {
        cwd: directory,
        killSignal: 'SIGKILL',
        signal,
        stdio: 'ignore',
        env: { LANG: 'C.UTF-8', PATH: '/usr/bin:/bin' },
    });
    const result = await new Promise(resolve => {
        let error;
        child.once('error', cause => { error = cause; });
        child.once('close', code => resolve({ code, error }));
    });
    signal.throwIfAborted();
    if (result.error || result.code !== 0) throw new Error('Unable to rasterize PDF page.');
}

async function countPdfPages(input, signal, directory) {
    const child = spawn('/usr/bin/prlimit', [
        '--as=268435456', '--fsize=131072', '--', '/usr/bin/pdfinfo', input,
    ], {
        cwd: directory,
        env: { LANG: 'C.UTF-8', PATH: '/usr/bin:/bin' },
        killSignal: 'SIGKILL',
        signal,
        stdio: ['ignore', 'pipe', 'ignore'],
    });
    const chunks = [];
    let size = 0;
    let overflow = false;
    child.stdout.on('data', chunk => {
        size += chunk.length;
        if (size <= MAX_PDFINFO_OUTPUT) chunks.push(chunk);
        else overflow = true;
    });
    const result = await new Promise(resolve => {
        let error;
        child.once('error', cause => { error = cause; });
        child.once('close', code => resolve({ code, error }));
    });
    signal.throwIfAborted();
    if (overflow || result.error || result.code !== 0) return null;
    const pages = /^Pages:\s*(\d+)\s*$/mi.exec(Buffer.concat(chunks).toString('utf8'))?.[1];
    const count = pages ? Number(pages) : 0;
    return Number.isSafeInteger(count) && count > 0 ? count : null;
}

function audiverisArgs(input, outputDirectory, isImage) {
    const args = [
        '-batch', '-transcribe', '-export', '-output', outputDirectory,
        '-constant', 'org.audiveris.omr.sheet.BookManager.useSeparateBookFolders=false',
        '-constant', 'org.audiveris.omr.sheet.BookManager.useCompression=false',
    ];
    if (isImage) args.push('-constant', 'org.audiveris.omr.sheet.ProcessingSwitches.indentations=false');
    args.push('--', input);
    return args;
}

async function runAudiveris(input, outputDirectory, isImage, signal) {
    return new Promise(resolve => {
        const child = spawn('/usr/bin/prlimit', ['--fsize=33554432', '--', audiveris,
            ...audiverisArgs(input, outputDirectory, isImage)], {
            cwd: outputDirectory,
            env: {
                HOME: outputDirectory,
                XDG_CACHE_HOME: outputDirectory,
                XDG_CONFIG_HOME: outputDirectory,
                XDG_DATA_HOME: outputDirectory,
                TMPDIR: outputDirectory,
                LANG: 'C.UTF-8',
                PATH: '/usr/bin:/bin',
                GDK_SCALE: '1',
                OMP_THREAD_LIMIT: '2',
                TESSDATA_PREFIX: process.env.TESSDATA_PREFIX ?? '/opt/tessdata',
                _JAVA_OPTIONS: `-Djava.awt.headless=true -Duser.home=${outputDirectory} -Djava.io.tmpdir=${outputDirectory} -Xmx1300m -XX:ActiveProcessorCount=2 -XX:-UsePerfData`,
            },
            killSignal: 'SIGKILL',
            signal,
            stdio: 'ignore',
        });
        let error;
        child.once('error', cause => { error = cause; });
        child.once('close', code => resolve({ code, error }));
    });
}

async function readMusicXml(directory, signal) {
    const files = await readdir(directory, { withFileTypes: true });
    const scores = files.filter(file => file.isFile() && /\.(musicxml|xml)$/i.test(file.name));
    if (scores.length !== 1) return { kind: 'missing' };
    const path = join(directory, scores[0].name);
    if ((await stat(path)).size > MAX_OUTPUT) return { kind: 'too-large' };
    const output = await readFile(path, { signal });
    if (!/<score-(partwise|timewise)[\s>]/.test(output.toString('utf8'))) return { kind: 'invalid' };
    return { kind: 'valid', output };
}

async function suggestMeterFromImage(data, extension, sourcePath, parentDirectory, signal, baseline) {
    const directory = await mkdtemp(join(parentDirectory, 'meter-'));
    try {
        const input = join(directory, 'meter.png');
        const visualInput = extension === 'pdf'
            ? join(directory, 'page-1.png')
            : input;
        if (extension === 'pdf') {
            await rasterizePdfPage(sourcePath, join(directory, 'page-1'), signal, directory);
        }
        const visualBytes = extension === 'pdf' ? await readFile(visualInput, { signal }) : data;
        await writeFile(input, await prepareMeterImage(visualBytes), { signal });
        const processResult = await runAudiveris(input, directory, true, signal);
        signal.throwIfAborted();
        if (processResult.error || processResult.code !== 0) return null;
        const score = await readMusicXml(directory, signal);
        if (score.kind !== 'valid') return null;
        const structure = inspectScoreStructure(score.output);
        if (!structure.meter || structure.measureCount !== baseline.measureCount) return null;
        return {
            meter: structure.meter,
            scope: extension === 'pdf' ? 'page1' : 'image',
        };
    } catch {
        return null;
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

async function recognize(data, extension, disconnect) {
    const directory = await mkdtemp(join(tmpdir(), 'toneshift-omr-'));
    const cancelTitle = new AbortController();
    let titleScan;
    try {
        const input = join(directory, `score.${extension}`);
        const isImage = extension !== 'pdf';
        if (isImage && await exceedsPixelLimit(data).catch(() => false)) {
            throw new RequestError(422, 'Ảnh vượt quá giới hạn 25 megapixel. Hãy giảm độ phân giải rồi thử lại.');
        }
        const prepared = isImage ? await prepareImage(data).catch(() => {
            throw new RequestError(422, noScore);
        }) : data;
        await writeFile(input, prepared, { signal: disconnect });

        const timeout = AbortSignal.timeout(JOB_TIMEOUT);
        const signal = AbortSignal.any([disconnect, timeout]);
        signal.throwIfAborted();
        // Title OCR runs alongside transcription and can fail independently.
        titleScan = recognizeTitle(input, isImage, directory, AbortSignal.any([signal, cancelTitle.signal])).catch(() => '');
        const processResult = await runAudiveris(input, directory, isImage, signal);

        disconnect.throwIfAborted();
        if (timeout.aborted) throw new RequestError(504, 'Nhận dạng bản nhạc đã hết thời gian chờ.');
        let score = await readMusicXml(directory, disconnect);

        // Some one-page PDFs embed a low-resolution raster that Audiveris cannot
        // open directly. Retry only after pdfinfo confirms that no page would be
        // silently dropped. The retry uses the same bounded image pipeline as a
        // direct upload and shares the original job timeout.
        if (score.kind !== 'valid' && extension === 'pdf') {
            try {
                const pageCount = await countPdfPages(input, signal, directory);
                if (pageCount === 1) {
                    const retryDirectory = await mkdtemp(join(directory, 'pdf-image-'));
                    try {
                        const rasterPrefix = join(retryDirectory, 'score');
                        await rasterizePdfPage(input, rasterPrefix, signal, retryDirectory);
                        const rasterPath = rasterPrefix + '.png';
                        const raster = await readFile(rasterPath, { signal });
                        if (await exceedsPixelLimit(raster)) throw new Error('PDF page raster is too large.');
                        const retryInput = join(retryDirectory, 'score.png');
                        await writeFile(retryInput, await prepareImage(raster), { signal });
                        await runAudiveris(retryInput, retryDirectory, true, signal);
                        disconnect.throwIfAborted();
                        if (timeout.aborted) throw new RequestError(504, 'Nhận dạng bản nhạc đã hết thời gian chờ.');
                        const retryScore = await readMusicXml(retryDirectory, signal);
                        if (retryScore.kind === 'valid') score = retryScore;
                        else if (score.kind === 'missing' || score.kind === 'invalid') score = retryScore;
                    } finally {
                        await rm(retryDirectory, { recursive: true, force: true });
                    }
                }
            } catch (error) {
                if (disconnect.aborted) throw error;
                if (timeout.aborted) throw new RequestError(504, 'Nhận dạng bản nhạc đã hết thời gian chờ.');
                // A rasterizer/renderer failure is an ordinary recognition miss;
                // preserve the final 422 contract instead of leaking a 500.
            }
        }

        if (score.kind === 'too-large') {
            throw new RequestError(422, 'MusicXML tạo ra quá lớn. Hãy thử chia bản nhạc thành nhiều tệp.');
        }
        if (score.kind !== 'valid') {
            if (processResult.error || processResult.code === 126 || processResult.code === 127) {
                throw new Error('Unable to start Audiveris');
            }
            throw new RequestError(422, noScore);
        }

        const output = score.output;
        const structure = inspectScoreStructure(output);
        const meterSuggestion = !structure.meter
            ? await suggestMeterFromImage(data, extension, input, directory, signal, structure)
            : null;
        disconnect.throwIfAborted();
        // The primary MusicXML has already passed its timeout check above. The
        // visual pass is optional and may consume the remaining budget; never
        // discard a valid primary score just because that hint timed out.
        return {
            output,
            title: await titleScan,
            structure: meterSuggestion
                ? { ...structure, meterSuggestion: meterSuggestion.meter, meterSuggestionScope: meterSuggestion.scope, meterConfidence: 'suggested' }
                : structure,
        };
    } finally {
        cancelTitle.abort();
        await titleScan;
        await rm(directory, { recursive: true, force: true });
    }
}

const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 1_000 },
    async (request, response) => {
        if (request.method === 'GET' && request.url === '/health') {
            sendJson(response, 200, { status: 'ok' });
            return;
        }
        if (request.url !== '/recognize') {
            sendJson(response, 404, { message: 'Không tìm thấy đường dẫn.' });
            return;
        }
        if (request.method !== 'POST') {
            response.setHeader('Allow', 'POST');
            sendJson(response, 405, { message: 'Phương thức yêu cầu không được hỗ trợ.' });
            return;
        }
        if (!timingSafeEqual(authorization, hash(request.headers.authorization ?? ''))) {
            sendJson(response, 401, { message: 'Yêu cầu chưa được xác thực.' });
            return;
        }
        const contentType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
        const format = formats.get(contentType);
        if (!format) {
            sendJson(response, 415, { message: unsupported });
            return;
        }
        if (Number(request.headers['content-length']) > MAX_INPUT) {
            sendJson(response, 413, { message: 'Tệp vượt quá giới hạn 4 MiB.' });
            return;
        }
        if (busy) {
            response.setHeader('Retry-After', '5');
            sendJson(response, 503, { message: 'Dịch vụ đang nhận dạng tệp khác. Vui lòng thử lại sau.' });
            return;
        }

        busy = true;
        const disconnect = new AbortController();
        response.once('close', () => disconnect.abort());
        try {
            const data = await readUpload(request, format.signature);
            const { output, title, structure } = await recognize(data, format.extension, disconnect.signal);
            if (response.destroyed) return;
            response.writeHead(200, {
                'Content-Type': 'application/vnd.recordare.musicxml+xml',
                'Content-Length': output.length,
                'Cache-Control': 'no-store',
                ...(title && { 'X-Sheet-Title': encodeURIComponent(title) }),
                ...((structure.meter ?? structure.meterSuggestion) && {
                    'X-Sheet-Meter': structure.meter ?? structure.meterSuggestion,
                    'X-Sheet-Meter-Source': structure.meter ? 'musicxml' : 'visual-suggestion',
                    'X-Sheet-Meter-Scope': structure.meter ? 'score' : structure.meterSuggestionScope,
                }),
            });
            response.end(output);
        } catch (error) {
            if (disconnect.signal.aborted) return;
            if (error instanceof RequestError) {
                sendJson(response, error.status, { message: error.message });
            } else {
                console.error('OMR job failed internally.');
                sendJson(response, 500, { message: 'Lỗi dịch vụ nhận dạng bản nhạc.' });
            }
        } finally {
            busy = false;
        }
    });

server.listen(8080, '0.0.0.0');
