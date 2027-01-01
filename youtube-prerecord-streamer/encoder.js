// Antrean encode: satu video per satu waktu, hasilnya siap disiarkan dengan -c copy
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');

const MIN_DURATION = 600; // video pendek digandakan sampai sekitar 10 menit

module.exports = (pool) => {
    let busy = false;
    let current = null; // { id, child }

    const run = (cmd, args, id) => new Promise((resolve, reject) => {
        const child = spawn(cmd, args);
        current = { id, child };
        if (child.pid) { try { os.setPriority(child.pid, 19); } catch (e) { /* abaikan */ } }
        let out = '';
        let err = '';
        child.stdout.on('data', (d) => { out += d; });
        child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(err || `${cmd} exit ${code}`))));
    });

    const probe = async (file, id) => JSON.parse(await run('ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file], id));

    const encode = async ({ id, filepath }) => {
        const base = filepath.replace(/\.[^./\\]+$/, '');
        const short = `${base}.tmp.mp4`;
        const long = `${base}.long.tmp.mp4`;
        const ready = `${base}-siap.mp4`;
        try {
            const source = await probe(filepath, id);
            const hasAudio = source.streams.some((s) => s.codec_type === 'audio');

            await run('ffmpeg', [
                '-y', '-v', 'error', '-i', filepath,
                // YouTube butuh audio: tambahkan audio hening kalau sumber tidak punya
                ...(hasAudio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']),
                '-map', '0:v:0', '-map', hasAudio ? '0:a:0' : '1:a:0',
                '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1',
                '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-threads', '1',
                '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
                '-b:v', '4500k', '-maxrate', '4500k', '-bufsize', '9000k', '-x264-params', 'nal-hrd=cbr',
                '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
                ...(hasAudio ? [] : ['-shortest']),
                short,
            ], id);

            const duration = parseFloat((await probe(short, id)).format.duration);
            const repeats = Math.ceil(MIN_DURATION / duration);
            if (repeats > 1) {
                await run('ffmpeg', ['-y', '-v', 'error', '-stream_loop', String(repeats - 1),
                    '-i', short, '-c', 'copy', long], id);
                fs.renameSync(long, ready);
            } else {
                fs.renameSync(short, ready);
            }
            return ready;
        } finally {
            for (const f of [short, long]) fs.rmSync(f, { force: true });
        }
    };

    const pump = async () => {
        if (busy) return;
        busy = true;
        try {
            for (;;) {
                const [rows] = await pool.execute(
                    "SELECT id, filepath FROM videos WHERE status = 'pending' ORDER BY id LIMIT 1");
                if (rows.length === 0) break;
                const video = rows[0];
                await pool.execute("UPDATE videos SET status = 'processing' WHERE id = ?", [video.id]);
                console.log(`[Video ${video.id}] Mulai encode`);
                try {
                    const ready = await encode(video);
                    const [result] = await pool.execute(
                        "UPDATE videos SET status = 'ready', ready_path = ? WHERE id = ?", [ready, video.id]);
                    if (result.affectedRows === 0) fs.rmSync(ready, { force: true }); 
                    console.log(`[Video ${video.id}] Encode selesai`);
                } catch (error) {
                    console.error(`[Video ${video.id}] Encode gagal:`, error.message);
                    await pool.execute("UPDATE videos SET status = 'failed' WHERE id = ?", [video.id]);
                }
                current = null;
            }
        } catch (error) {
            console.error('Error antrean encode:', error.message);
        } finally {
            busy = false;
        }
    };

    // Encode yang terputus karena restart diulang dari awal
    const start = async () => {
        try {
            await pool.execute("UPDATE videos SET status = 'pending' WHERE status = 'processing'");
        } catch (error) {
            console.error('Error antrean encode:', error.message);
        }
        pump();
    };

    const cancel = (id) => {
        if (current && current.id === Number(id)) current.child.kill('SIGKILL');
    };

    return { start, pump, cancel };
};