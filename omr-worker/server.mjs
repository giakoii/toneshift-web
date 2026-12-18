import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareImage } from './prepare-image.mjs';
import { recognizeTitle } from './recognize-title.mjs';

const MAX_INPUT = 4 * 1024 * 1024;
const MAX_OUTPUT = 4 * 1024 * 1024;
const JOB_TIMEOUT = Number(process.env.OMR_WORKER_TIMEOUT_MS ?? 90_000);
const token = process.env.OMR_WORKER_TOKEN;

if (!token?.trim() || !Number.isInteger(JOB_TIMEOUT) || JOB_TIMEOUT < 1 || JOB_TIMEOUT > 300_000) {
    console.error('Configure OMR_WORKER_TOKEN and a job timeout between 1 and 300000 ms.');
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

async function recognize(data, extension, disconnect) {
    const directory = await mkdtemp(join(tmpdir(), 'toneshift-omr-'));
    const cancelTitle = new AbortController();
    let titleScan;
    try {
        const input = join(directory, `score.${extension}`);
        const isImage = extension !== 'pdf';
        const prepared = isImage ? await prepareImage(data).catch(() => {
            throw new RequestError(422, noScore);
        }) : data;
        await writeFile(input, prepared, { signal: disconnect });

        const timeout = AbortSignal.timeout(JOB_TIMEOUT);
        const signal = AbortSignal.any([disconnect, timeout]);
        signal.throwIfAborted();
        // Title OCR runs alongside transcription and can fail independently.
        titleScan = recognizeTitle(input, isImage, directory, AbortSignal.any([signal, cancelTitle.signal])).catch(() => '');
        const args = [
            '-batch', '-transcribe', '-export', '-output', directory,
            '-constant', 'org.audiveris.omr.sheet.BookManager.useSeparateBookFolders=false',
            '-constant', 'org.audiveris.omr.sheet.BookManager.useCompression=false',
        ];
        // Uneven staff margins in a single scan can look like movement boundaries.
        if (isImage) args.push('-constant', 'org.audiveris.omr.sheet.ProcessingSwitches.indentations=false');
        args.push('--', input);

        const processResult = await new Promise(resolve => {
            // Run the launcher without a shell. Limit each generated file, including logs.
            const child = spawn('/usr/bin/prlimit', ['--fsize=33554432', '--', audiveris, ...args], {
                cwd: directory,
                env: {
                    HOME: directory,
                    XDG_CACHE_HOME: directory,
                    XDG_CONFIG_HOME: directory,
                    XDG_DATA_HOME: directory,
                    TMPDIR: directory,
                    LANG: 'C.UTF-8',
                    PATH: '/usr/bin:/bin',
                    // Audiveris skips its desktop scaling probe when this value is set.
                    GDK_SCALE: '1',
                    OMP_THREAD_LIMIT: '2',
                    TESSDATA_PREFIX: process.env.TESSDATA_PREFIX ?? '/opt/tessdata',
                    _JAVA_OPTIONS: `-Djava.awt.headless=true -Duser.home=${directory} -Djava.io.tmpdir=${directory} -Xmx1300m -XX:ActiveProcessorCount=2 -XX:-UsePerfData`,
                },
                killSignal: 'SIGKILL',
                signal,
                stdio: 'ignore',
            });
            let error;
            child.once('error', cause => { error = cause; });
            // Keep the job slot until the killed process has exited.
            child.once('close', code => resolve({ code, error }));
        });

        disconnect.throwIfAborted();
        if (timeout.aborted) throw new RequestError(504, 'Nhận dạng bản nhạc đã hết thời gian chờ.');
        if (processResult.error || processResult.code === 126 || processResult.code === 127) {
            throw new Error('Unable to start Audiveris');
        }
        if (processResult.code !== 0) throw new RequestError(422, noScore);

        const files = await readdir(directory, { withFileTypes: true });
        const scores = files.filter(file => file.isFile() && /\.(musicxml|xml)$/i.test(file.name));
        if (scores.length !== 1) throw new RequestError(422, noScore);

        const path = join(directory, scores[0].name);
        if ((await stat(path)).size > MAX_OUTPUT) {
            throw new RequestError(422, 'MusicXML tạo ra quá lớn. Hãy thử chia bản nhạc thành nhiều tệp.');
        }
        const output = await readFile(path, { signal: disconnect });
        if (!/<score-(partwise|timewise)[\s>]/.test(output.toString('utf8'))) {
            throw new RequestError(422, noScore);
        }
        return { output, title: await titleScan };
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
            const { output, title } = await recognize(data, format.extension, disconnect.signal);
            if (response.destroyed) return;
            response.writeHead(200, {
                'Content-Type': 'application/vnd.recordare.musicxml+xml',
                'Content-Length': output.length,
                'Cache-Control': 'no-store',
                ...(title && { 'X-Sheet-Title': encodeURIComponent(title) }),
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
