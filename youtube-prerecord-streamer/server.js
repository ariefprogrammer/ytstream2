require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise'); // Menggunakan versi Promise
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs'); // Untuk manajemen file system
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');


const JWT_SECRET = process.env.JWT_SECRET; 
const SALT_ROUNDS = 10;

const activeStreams = new Map();

const app = express();
const PORT = 3001; 

app.use(cors()); // Mengizinkan akses dari frontend (misalnya, localhost:3000)
app.use(express.json()); // 🔥 WAJIB: Mem-parse JSON request body
app.use(express.urlencoded({ extended: true })); // Opsional, untuk form biasa

const { spawn } = require('child_process'); 
const readline = require('readline');

// --- 0. Konfigurasi Database MySQL (Ganti dengan kredensial Anda!) ---

const dbConfig = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
};

// Buat koneksi pool yang dapat digunakan kembali
const pool = mysql.createPool(dbConfig);

const encoder = require('./encoder')(pool);

// register
app.post('/api/auth/register', async (req, res) => {
    const { username, email, password } = req.body;

    // 1. Validasi Input (Keamanan: Mencegah Injeksi dan Data Kosong)
    if (!username || !email || !password) {
        return res.status(400).json({ message: 'Semua field (username, email, password) wajib diisi.' });
    }

    try {
        // 2. Hashing Password (Keamanan: Mencegah Kebocoran Password)
        const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

        // 3. Simpan User ke Database
        const [result] = await pool.execute(
            'INSERT INTO users (username, email, password) SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM users)',
            [username, email, hashedPassword]
        );

        if (result.affectedRows === 0) {
            return res.status(403).json({ message: 'Registrasi sudah ditutup.' });
        }

        res.status(201).json({ 
            message: 'Registrasi berhasil!', 
            userId: result.insertId 
        });

    } catch (error) {
        console.error('Error saat registrasi:', error);

        // Menangani error duplikasi (UNIQUE constraint)
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Username atau Email sudah terdaftar.' });
        }
        // Menghindari serangan siber dengan memberikan pesan error generik
        res.status(500).json({ message: 'Gagal melakukan registrasi akun.' });
    }
});

// login
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;

    // 1. Validasi Input
    if (!email || !password) {
        return res.status(400).json({ message: 'Email dan password wajib diisi.' });
    }

    try {
        // 2. Ambil User dari Database berdasarkan Email
        const [users] = await pool.execute(
            'SELECT id, username, password FROM users WHERE email = ?',
            [email]
        );

        const user = users[0];

        // 3. Verifikasi User dan Password
        if (!user) {
            // Menggunakan pesan generik untuk mencegah enumeration attack
            return res.status(401).json({ message: 'Kredensial tidak valid.' });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({ message: 'Kredensial tidak valid.' });
        }

        // 4. Generate JWT (Keamanan: Autentikasi Stateless)
        const token = jwt.sign(
            { id: user.id, username: user.username }, 
            JWT_SECRET, 
            { expiresIn: '1h' } // Token kadaluarsa dalam 1 jam
        );

        // 5. Kirim Token
        res.status(200).json({
            message: 'Login berhasil!',
            token: token,
            user: { id: user.id, username: user.username }
        });

    } catch (error) {
        console.error('Error saat login:', error);
        res.status(500).json({ message: 'Gagal melakukan login.' });
    }
});

// Middleware untuk memverifikasi JWT
const verifyToken = (req, res, next) => {
    // Ambil token dari Header (Bearer Token)
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Format: Bearer <token>

    if (token == null) {
        return res.status(401).json({ message: 'Akses ditolak. Token tidak disediakan.' }); // Unauthorized
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            // Token tidak valid atau kadaluarsa
            return res.status(403).json({ message: 'Token tidak valid atau kadaluarsa.' }); // Forbidden
        }
        // Token valid, simpan data user di request untuk penggunaan selanjutnya
        req.user = user; 
        next();
    });
};

// --- 1. Endpoint Baru: Memeriksa dan Memperbarui Status Stream ---
app.post('/api/streaming/reload', verifyToken, async (req, res) => {
    let checkedStreams = 0;
    let deactivatedStreams = 0;
    let errorCount = 0;

    try {
        // 1. Ambil semua stream yang statusnya IS_ACTIVE = TRUE dari DB
        const [activeDbStreams] = await pool.execute(
            'SELECT id, ffmpeg_pid FROM streams WHERE is_active = TRUE'
        );

        console.log(`\n--- Memulai Pemeriksaan Stream Aktif (${activeDbStreams.length} ditemukan di DB) ---`);

        // 2. Iterasi melalui setiap stream aktif yang tercatat di DB
        for (const stream of activeDbStreams) {
            checkedStreams++;
            const streamId = stream.id;

            const rawPid = stream.ffmpeg_pid;
            const pid = parseInt(rawPid, 10);

            // CEK VALIDITAS PID
            if (isNaN(pid) || pid <= 0) { 
                console.log(`[ID ${streamId}] Peringatan: PID tidak valid atau NULL. Memperbarui status di DB.`);
                await pool.execute(
                    'UPDATE streams SET is_active = FALSE WHERE id = ?',
                    [streamId]
                );
                deactivatedStreams++;
                continue; // Lanjut ke stream berikutnya
            }

            // Cek apakah stream ID ini masih ada di Map activeStreams (memori server)
            const processInMap = activeStreams.get(streamId);

            if (!processInMap) {
                // KASUS A: Proses tidak ada di Map (kemungkinan sudah mati tanpa notifikasi 'close' yang tepat)
                console.log(`[ID ${streamId}] Peringatan: Proses tidak ada di Map. Memperbarui status di DB.`);

                // Update status di database menjadi tidak aktif
                await pool.execute(
                    'UPDATE streams SET is_active = FALSE WHERE id = ?',
                    [streamId]
                );
                deactivatedStreams++;
                continue;
            }

            // KASUS B: Proses ada di Map, lakukan pengecekan PID
            try {
                // Coba kirim sinyal '0' ke PID. Ini adalah cara non-invasif untuk memeriksa apakah proses masih hidup.
                // Jika proses TIDAK ADA, process.kill akan melempar Error.
                process.kill(pid, 0); 
                
                // Jika kode sampai sini, berarti proses masih hidup
                console.log(`[ID ${streamId} (PID ${pid})] Status: Aktif (Diperiksa melalui process.kill(pid, 0)).`);
                
                // TIDAK PERLU UPDATE DB (biarkan is_active = TRUE)

            } catch (killError) {
                // Jika process.kill melempar error, berarti proses TIDAK ADA (sudah mati)
                if (killError.code === 'ESRCH') {
                    console.log(`[ID ${streamId} (PID ${pid})] Status: Mati (ESRCH). Memperbarui status di DB.`);
                    
                    // Update status di database menjadi tidak aktif
                    await pool.execute(
                        'UPDATE streams SET is_active = FALSE WHERE id = ?',
                        [streamId]
                    );
                    activeStreams.delete(streamId); // Hapus dari map
                    deactivatedStreams++;
                } else {
                    // Error lain (izin, dll)
                    console.error(`[ID ${streamId}] Error saat memeriksa PID ${pid}:`, killError.message);
                    errorCount++;
                }
            }
        }

        console.log(`--- Pemeriksaan Selesai. Total Diperiksa: ${checkedStreams}, Dinonaktifkan: ${deactivatedStreams} ---`);

        const currentMapSize = 
            (typeof activeStreams !== 'undefined' && activeStreams instanceof Map) 
            ? activeStreams.size 
            : 0; 

        res.status(200).json({
            message: 'Pemeriksaan status stream selesai.',
            total_checked_db: activeDbStreams.length,
            deactivated_count: deactivatedStreams,
            map_size_after: currentMapSize, 
            error_count: errorCount
        });

    } catch (dbError) {
        console.error('Error pada endpoint /reload:', dbError);
        res.status(500).json({ message: 'Gagal melakukan pemeriksaan stream. Error Database.' });
    }
});

// --- 2. Konfigurasi Multer untuk Upload File ---
const uploadDir = 'uploads/';
// Pastikan folder 'uploads' ada
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir); 
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  },
});

const upload = multer({ storage: storage });

// --- 4. Endpoint Utama: Upload Video ---
app.post('/api/videos/upload', verifyToken, upload.single('videoFile'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Tidak ada file video yang diunggah.' });
  }

  const { title } = req.body;
  const filepath = req.file.path; 

  try {
    const [result] = await pool.execute(
      'INSERT INTO videos (title, filepath) VALUES (?, ?)',
      [title || req.file.filename, filepath]
    );
    encoder.pump(); // status awal 'pending', diproses di latar belakang

    // Ambil data yang baru di-insert untuk ditampilkan ke user
    const [newVideo] = await pool.execute('SELECT * FROM videos WHERE id = ?', [result.insertId]);
    
    res.status(201).json({ 
        message: 'Video berhasil diunggah dan dicatat!', 
        video: newVideo[0]
    });
  } catch (error) {
    console.error('Error saat menyimpan ke DB:', error);
    // Hapus file yang terlanjur tersimpan jika ada error DB
    fs.unlinkSync(filepath); 
    res.status(500).json({ message: 'Gagal menyimpan data video.' });
  }
});

// --- 5. Endpoint Tambahan: Daftar Video ---
app.get('/api/videos', verifyToken, async (req, res) => {
    try {
        const [rows] = await pool.execute('SELECT id, title, upload_date, status FROM videos ORDER BY id DESC');
        res.status(200).json(rows);
    } catch (error) {
        console.error('Error saat mengambil daftar video:', error);
        res.status(500).json({ message: 'Gagal mengambil daftar video.' });
    }
});

// --- 5.5. Endpoint Baru: Mengubah Judul Video ---
app.put('/api/videos/:id', verifyToken, async (req, res) => {
    const videoId = req.params.id; // Ambil ID video dari URL
    const { title } = req.body; // Ambil judul baru dari body request

    // Validasi input
    if (!title) {
        return res.status(400).json({ message: 'Judul baru tidak boleh kosong.' });
    }

    try {
        // Query untuk memperbarui judul video berdasarkan ID
        const [result] = await pool.execute(
            'UPDATE videos SET title = ? WHERE id = ?',
            [title, videoId]
        );

        // Cek apakah ada baris yang terpengaruh (video ditemukan)
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Video dengan ID tersebut tidak ditemukan.' });
        }

        // Ambil data video yang baru diubah untuk konfirmasi respons
        const [updatedVideo] = await pool.execute('SELECT id, title, upload_date FROM videos WHERE id = ?', [videoId]);

        res.status(200).json({ 
            message: 'Judul video berhasil diperbarui! 🚀', 
            video: updatedVideo[0] 
        });
    } catch (error) {
        console.error('Error saat memperbarui judul video:', error);
        res.status(500).json({ message: 'Gagal memperbarui judul video.' });
    }
});

// --- 5.6. Endpoint Baru: Menghapus Video ---
app.delete('/api/videos/:id', verifyToken, async (req, res) => {
    const videoId = req.params.id;

    let connection;
    try {
        // 1. Ambil path file video dari database
        const [videoRows] = await pool.execute('SELECT filepath, ready_path FROM videos WHERE id = ?', [videoId]);
        
        if (videoRows.length === 0) {
            return res.status(404).json({ message: 'Video tidak ditemukan di database.' });
        }

        const filepath = videoRows[0].filepath;

        // 2. Hapus record dari database
        const [deleteResult] = await pool.execute('DELETE FROM videos WHERE id = ?', [videoId]);

        if (deleteResult.affectedRows === 0) {
            // Ini seharusnya tidak terjadi karena sudah dicek di langkah 1
            return res.status(404).json({ message: 'Video tidak ditemukan di database.' });
        }

        // Hentikan encode yang sedang berjalan dan hapus hasil encode
        encoder.cancel(videoId);
        if (videoRows[0].ready_path) fs.rmSync(videoRows[0].ready_path, { force: true });

        // 3. Hapus file fisik dari folder 'uploads/'
        // Menggunakan fs.unlink untuk menghapus file
        if (fs.existsSync(filepath)) {
            fs.unlinkSync(filepath);
            console.log(`File berhasil dihapus: ${filepath}`);
        } else {
            console.warn(`File tidak ditemukan di path: ${filepath}. Hanya menghapus record DB.`);
        }
        
        res.status(200).json({ 
            message: `Video (ID: ${videoId}) dan file terkait berhasil dihapus.` 
        });

    } catch (error) {
        console.error('Error saat menghapus video:', error);
        res.status(500).json({ message: 'Gagal menghapus video, mungkin video sedang digunakan live' });
    }
});

// --- 6. Endpoint untuk memulai streaming
app.post('/api/streaming/start', verifyToken, async (req, res) => {

    const { video_id, stream_title, stream_key } = req.body; // Kembali ke stream_key tunggal
    
    if (!video_id || !stream_key || !stream_title) {
        return res.status(400).json({ message: 'Data konfigurasi stream tidak lengkap.' });
    }

    let filepath;
    let streamId; // Variabel untuk menyimpan ID stream yang baru dibuat

    // 1. Dapatkan filepath dan Buat Entri Database
    try {
        const [videoRows] = await pool.execute('SELECT ready_path, status FROM videos WHERE id = ?', [video_id]);
        
        if (videoRows.length === 0) {
            return res.status(404).json({ message: 'Video tidak ditemukan di server.' });
        }
        if (videoRows[0].status !== 'ready') {
            return res.status(409).json({ message: 'Video belum siap disiarkan.' });
        }
        filepath = videoRows[0].ready_path;
        
        // Simpan status stream ke database dan dapatkan ID-nya
        const [result] = await pool.execute(
            'INSERT INTO streams (video_id, stream_title, youtube_stream_key, is_active, start_time) VALUES (?, ?, ?, TRUE, NOW())',
            [video_id, stream_title, stream_key]
        );
        streamId = result.insertId; // ID unik untuk stream ini
        
    } catch (dbError) {
        console.error('DB Error:', dbError);
        return res.status(500).json({ message: 'Error database.' });
    }
    
    // 2. Konfigurasi dan Jalankan FFmpeg (Kembali ke satu URL RTMP)
    const RTMP_URL = `rtmps://a.rtmps.youtube.com:443/live2/${stream_key}`;

    const ffmpegArgs = [
        '-re', '-stream_loop', '-1', '-i', filepath,
        '-c', 'copy', '-f', 'flv', RTMP_URL
    ];

    try {
        const ffmpegProcess = spawn('ffmpeg', ffmpegArgs);
        
        // 3. Simpan proses baru ke Map dengan Stream ID sebagai kunci
        activeStreams.set(streamId, ffmpegProcess); 
        const pid = ffmpegProcess.pid;
        
        // 4. Update PID di database
        await pool.execute(
            'UPDATE streams SET ffmpeg_pid = ? WHERE id = ?',
            [pid, streamId]
        );

        console.log(`\n--- START FFmpeg Stream ID: ${streamId} (PID: ${pid}) ---`);
        console.log(`[ID ${streamId}] RTMP Target: ${RTMP_URL}`);
        console.log(`[ID ${streamId}] Argumen: ${ffmpegArgs.join(' ')}\n`);

        // Logging stdout (Biasanya kosong, hanya digunakan untuk memastikan pipe terbuka)
        ffmpegProcess.stdout.on('data', (data) => {
            console.log(`[ID ${streamId}][FFmpeg STDOUT]: ${data.toString().trim()}`);
        });

        // Baca per baris supaya stream key tidak terpotong antar-chunk
        readline.createInterface({ input: ffmpegProcess.stderr }).on('line', (line) => {
            console.error(`[ID ${streamId}][FFmpeg STDERR]: ${line.replaceAll(stream_key, '***')}`);
        });

        // Logic saat proses close
        ffmpegProcess.on('close', async (code) => {
            console.log(`\n--- END FFmpeg Stream ID: ${streamId} (PID: ${pid}) ---`);
            console.log(`FFmpeg process (Stream ID: ${streamId}) exited with code ${code}`);
            activeStreams.delete(streamId); // Hapus dari map
            // Update status di DB
            await pool.execute('UPDATE streams SET is_active = FALSE WHERE id = ?', [streamId]);
        });
        
        ffmpegProcess.on('error', (err) => {
            console.error(`[ID ${streamId}] FFmpeg FAILED TO START: ${err.message}`);
            activeStreams.delete(streamId);
        });

        res.json({ 
            message: `Stream baru (ID: ${streamId}) berhasil dimulai!`, 
            stream_id: streamId, 
            pid: pid 
        });

    } catch (e) {
        console.error('Error saat menjalankan FFmpeg:', e);
        // Pastikan record DB dihapus jika proses gagal dijalankan
        await pool.execute('DELETE FROM streams WHERE id = ?', [streamId]); 
        res.status(500).json({ message: 'Gagal menjalankan FFmpeg.' });
    }
});

// --- 7. Endpoint untuk menghentikan streaming
app.post('/api/streaming/stop', verifyToken, async (req, res) => {
    const { stream_id } = req.body; // Menerima ID stream yang akan dihentikan
    
    if (!stream_id) {
        return res.status(400).json({ message: 'Harap sediakan stream_id untuk dihentikan.' });
    }
    
    const streamId = parseInt(stream_id, 10);
    const processToKill = activeStreams.get(streamId);

    if (!processToKill) {
        // Cek juga di DB jika proses sudah mati tapi status belum terupdate
        const [rows] = await pool.execute('SELECT is_active FROM streams WHERE id = ?', [streamId]);
        if (rows.length > 0 && !rows[0].is_active) {
            return res.status(400).json({ message: `Stream ID ${streamId} sudah tidak aktif.` });
        }
        return res.status(404).json({ message: `Proses streaming dengan ID ${streamId} tidak ditemukan di server.` });
    }

    try {
        process.kill(processToKill.pid, 'SIGTERM'); 
        activeStreams.delete(streamId); // Hapus dari map

        // Update status di DB
        await pool.execute(
            'UPDATE streams SET is_active = FALSE WHERE id = ?',
            [streamId]
        );

        res.json({ message: `Streaming ID ${streamId} berhasil dihentikan.`, stream_id: streamId });

    } catch (error) {
        console.error(`Gagal menghentikan proses FFmpeg ID ${streamId}:`, error);
        // Hapus dari map jika error saat kill (mungkin proses sudah mati)
        activeStreams.delete(streamId); 
        await pool.execute('UPDATE streams SET is_active = FALSE WHERE id = ?', [streamId]);

        res.status(500).json({ message: `Gagal menghentikan proses streaming ID ${streamId}.` });
    }
});

// --- 8. Endpoint untuk mendapatkan daftar stream
app.get('/api/streams', verifyToken, async (req, res) => {
    try {
        // Ambil semua stream (atau hanya yang aktif jika diinginkan)
        const [rows] = await pool.execute(
            'SELECT s.id, s.stream_title, s.youtube_stream_key, s.is_active, s.video_id, v.title AS video_title ' +
            'FROM streams s JOIN videos v ON s.video_id = v.id ORDER BY s.start_time DESC'
        );
        res.status(200).json(rows);
    } catch (error) {
        console.error('Error saat mengambil daftar stream:', error);
        res.status(500).json({ message: 'Gagal mengambil daftar stream.' });
    }
});

// --- 9. ENDPOINT BARU: Menghapus Stream
app.delete('/api/streams/:id', verifyToken, async (req, res) => {
    const streamId = req.params.id;

    if (!streamId) {
        return res.status(400).json({ message: 'Harap sediakan ID stream yang akan dihapus.' });
    }

    try {
        // 1. Cek status stream di database
        const [streamRows] = await pool.execute(
            'SELECT is_active FROM streams WHERE id = ?', 
            [streamId]
        );

        if (streamRows.length === 0) {
            return res.status(404).json({ message: 'Stream dengan ID tersebut tidak ditemukan.' });
        }

        // Cek apakah stream masih aktif
        if (streamRows[0].is_active) {
            // Jika aktif, tolak penghapusan
            return res.status(409).json({ message: 'Tidak dapat menghapus stream aktif. Harap hentikan stream terlebih dahulu.' });
        }

        // 2. Hapus record dari database
        const [deleteResult] = await pool.execute(
            'DELETE FROM streams WHERE id = ?', 
            [streamId]
        );

        if (deleteResult.affectedRows === 0) {
            // Seharusnya tidak terjadi jika sudah lolos cek 1
            return res.status(404).json({ message: 'Gagal menghapus stream. Stream mungkin sudah dihapus.' });
        }
        
        console.log(`Stream ID ${streamId} berhasil dihapus dari DB.`);
        
        res.status(200).json({ 
            message: `Stream (ID: ${streamId}) berhasil dihapus.`, 
            stream_id: streamId
        });

    } catch (error) {
        console.error('Error saat menghapus stream:', error);
        res.status(500).json({ message: 'Gagal menghapus stream karena error server/database.' });
    }
});

// --- 8. Endpoint untuk mendapatkan status (opsional tapi berguna)
app.get('/api/streaming/status', verifyToken, (req, res) => {
    const isActive = !!currentStreamProcess;
    res.json({ 
        is_active: isActive,
        pid: isActive ? currentStreamProcess.pid : null,
        message: isActive ? 'Streaming sedang aktif.' : 'Streaming tidak aktif.'
    });
});

// --- 10. Jalankan Server ---
app.listen(PORT, () => {
  console.log(`Server Backend berjalan di http://localhost:${PORT}`);
  console.log('Pastikan FFmpeg sudah terinstal!');
  encoder.start();
});