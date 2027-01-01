// src/components/StreamControl.jsx
import React, { useState, useEffect } from 'react';
import api from '../api/axiosConfig';

const StreamControl = () => {
    const [videos, setVideos] = useState([]);
    const [selectedVideoId, setSelectedVideoId] = useState('');
    const [streamTitle, setStreamTitle] = useState('');
    const [streamKey, setStreamKey] = useState(''); // Stream Key tunggal per stream
    
    // State untuk daftar stream yang sedang/pernah aktif
    const [activeStreamsList, setActiveStreamsList] = useState([]); 
    const [statusMessage, setStatusMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false); // Untuk menonaktifkan tombol saat proses berjalan

    // --- 1. Ambil Daftar Video (untuk dropdown) ---
    const fetchVideos = async () => {
        try {
            const response = await api.get(`/videos`);
            const ready = response.data.filter((v) => v.status === 'ready');
            setVideos(ready);
            // Pertahankan pilihan user; kalau tidak ada, pilih video siap pertama
            setSelectedVideoId((prev) =>
                ready.some((v) => String(v.id) === String(prev)) ? prev : (ready[0]?.id ?? ''));
        } catch (error) {
            console.error("Gagal mengambil daftar video:", error);
            setStatusMessage("Error saat memuat daftar video.");
        }
    };

    // --- 2. Ambil Daftar Stream Aktif/Historis ---
    // Endpoint baru: GET /api/streams
    const fetchActiveStreams = async () => {
        try {
            const response = await api.get(`/streams`);
            setActiveStreamsList(response.data);
        } catch (error) {
            console.error("Gagal mengambil daftar stream:", error);
        }
    };

    useEffect(() => {
        fetchVideos();
        fetchActiveStreams();
        
        // Polling: Ambil status stream setiap 5 detik
        const intervalId = setInterval(() => { fetchActiveStreams(); fetchVideos(); }, 5000);
        return () => clearInterval(intervalId); // Cleanup interval saat komponen di-unmount
    }, []);

    // --- 3. Handler untuk START Streaming Baru ---
    const handleStartStream = async () => {
        if (!selectedVideoId || !streamKey || !streamTitle) {
            setStatusMessage("Harap lengkapi Judul Stream, Stream Key, dan pilih Video.");
            return;
        }

        setIsLoading(true);
        setStatusMessage('Memulai streaming baru...');
        
        try {
            const response = await api.post(`/streaming/start`, {
                video_id: selectedVideoId,
                stream_title: streamTitle,
                stream_key: streamKey // Mengirim stream_key tunggal
            });

            setStatusMessage(response.data.message);
            // setStreamKey(''); // Biarkan key tetap di input untuk memudahkan pengulangan
            fetchActiveStreams(); // Muat ulang daftar stream untuk melihat yang baru
        } catch (error) {
            console.error("Gagal memulai streaming:", error.response?.data);
            setStatusMessage(`Gagal memulai: ${error.response?.data?.message || 'Server error.'}`);
        } finally {
            setIsLoading(false);
        }
    };

    // --- 4. Handler untuk STOP Streaming ---
    const handleStopStream = async (streamId) => {
        if (isLoading) return;

        setIsLoading(true);
        setStatusMessage(`Menghentikan stream ID ${streamId}...`);
        
        try {
            const response = await api.post(`/streaming/stop`, {
                stream_id: streamId // Mengirim ID stream yang akan dihentikan
            });

            setStatusMessage(response.data.message);
            // Tidak perlu update state is_active secara manual, polling akan melakukannya.
        } catch (error) {
            console.error("Gagal menghentikan streaming:", error.response?.data);
            setStatusMessage(`Gagal menghentikan: ${error.response?.data?.message || 'Server error.'}`);
        } finally {
            setIsLoading(false);
        }
    };

    // --- 5. Handler untuk RELOAD Status Stream ---
    const handleReloadStatus = async () => {
        if (isLoading) return;

        setIsLoading(true);
        setStatusMessage('Memeriksa dan menyinkronkan status stream...'); 

        try {
            const response = await api.post(`/streaming/reload`);

            // Memastikan respons sukses (Status 200) dan body data ada
            if (response.status === 200 && response.data) {
                const data = response.data;
                
                // 🔥 Gunakan format yang sama dengan log terminal (atau yang paling relevan dari body respons)
                setStatusMessage(
                    `Sinkronisasi Selesai. Total Diperiksa: ${data.total_checked_db}, Dinonaktifkan: ${data.deactivated_count}. (Error: ${data.error_count || 0})`
                );
                
                fetchActiveStreams(); 
            } else {
                // Skenario Status 200, tapi respons tidak terduga/kosong
                setStatusMessage('Gagal sinkronisasi: Respon sukses, tetapi data respons tidak valid.');
            }

        } catch (error) {
            // Skenario Gagal (Status 4xx, 5xx, atau Network Error)
            console.error("Gagal menyinkronkan status stream:", error.response?.data || error.message);
            
            // Tangani Network Error secara spesifik jika memungkinkan
            const errorMessage = error.response?.data?.message 
                               || (error.message === 'Network Error' ? 'Gagal koneksi server. Periksa server Node.js Anda.' : error.message)
                               || 'Server error.';
            
            setStatusMessage(`Gagal sinkronisasi: ${errorMessage}`);
        } finally {
            setIsLoading(false);
        }
    };

    // --- 6. Restart stream
    const handleRestartStream = async (stream) => {
        // Step 1: Konfirmasi dari pengguna
        if (!window.confirm(`Anda yakin ingin me-RESTART stream: "${stream.youtube_stream_key}"?`)) {
            return;
        }

        setIsLoading(true);
        setStatusMessage(`Memulai RESTART untuk Stream ID ${stream.id}. Ini mungkin memakan waktu...`);

        try {
            // 1. Hentikan stream
            await handleStopStream(stream.id); 

            setStatusMessage(`Stream ID ${stream.id} berhasil dihentikan. Memulai kembali...`);

            // 2. Mulai stream baru dengan payload yang sama
            const restartPayload = {
                video_id: stream.video_id, 
                stream_title: stream.stream_title,
                stream_key: stream.youtube_stream_key
            };

            const response = await api.post('/streaming/start', restartPayload);
            
            setStatusMessage(
                `RESTART Sukses! Stream baru (ID: ${response.data.stream_id}) berhasil dimulai.`
            );
            
            // 🔥 PERBAIKAN: Gunakan fungsi yang benar
            fetchActiveStreams(); // Memastikan status terbaru dimuat setelah start
            
        } catch (error) {
            console.error("Gagal melakukan restart:", error);
            // Catatan: Anda mungkin ingin menggunakan alert 'danger' atau semacamnya di UI
            setStatusMessage(`RESTART Gagal: ${error.response?.data?.message || error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    // --- 7. Handler untuk DELETE Stream (DELETE /api/streams/:id) ---
    const handleDeleteStream = async (streamId) => {
        // Cek konfirmasi
        if (!window.confirm(`Anda yakin ingin menghapus history Stream ID ${streamId} secara permanen?`)) {
            return;
        }

        const stream = activeStreamsList.find(s => s.id === streamId);
        if (stream && stream.is_active) {
            setStatusMessage(`Gagal: Stream ID ${streamId} masih AKTIF. Harap hentikan stream sebelum menghapusnya.`);
            return;
        }

        if (isLoading) return;

        setIsLoading(true);
        setStatusMessage(`Menghapus history stream ID ${streamId}...`);
        
        try {
            // Panggilan ke Endpoint DELETE /api/streams/:id
            const response = await api.delete(`/streams/${streamId}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                // DELETE biasanya tidak memerlukan body, tetapi fetch tetap memerlukan headers
            }); 
            // const data = await handleApiResponse(response);
            const data = response.data;

            setStatusMessage(data.message || `History stream ID ${streamId} berhasil dihapus.`);
            
            fetchActiveStreams(); // Muat ulang daftar stream

        } catch (error) {
            console.error("Gagal menghapus stream:", error.response?.data);
            
            const errorMessage = error.response?.data?.message || 'Gagal menghapus: Error koneksi atau server.';
            
            setStatusMessage(`Gagal menghapus: ${errorMessage}`);
        } finally {
            setIsLoading(false);
        }
    };


    const activeCount = activeStreamsList.filter(s => s.is_active).length;
    
    return (
        <div className="row">
            <div className="col-md-6 mt-3">
                <div className="card" style={{ 
                minHeight : '290px'
                }}>
                    <div className="card-body">
                        <h4 className="text-center mb-3">Status Stream</h4>
                        <div className={activeCount > 0 ? 'alert alert-success' : 'alert alert-danger' }>
                            Status : {activeCount > 0 ? `LIVE (${activeCount})` : 'Tidak ada LIVE'}
                        </div>
                        <div class="alert alert-secondary" role="alert" style={{ 
                            minHeight : '115px'
                        }}>
                            Response : {statusMessage}
                        </div>
                    </div>
                </div>
            </div>
            <div className="col-md-6 mt-3">
                <div className="card" style={{ 
                minHeight : '290px'
                }}>
                    <div className="card-body">
                        <h4 className="text-center mb-3">Add New Stream</h4>

                        <select 
                            value={selectedVideoId} 
                            onChange={(e) => setSelectedVideoId(e.target.value)}
                            disabled={isLoading}
                            className='form-select mb-3'
                        >
                            {videos.map((vid) => (
                                <option key={vid.id} value={vid.id}>
                                    {vid.title} (ID: {vid.id})
                                </option>
                            ))}
                        </select>

                        <input 
                            type="text" 
                            value={streamTitle} 
                            onChange={(e) => setStreamTitle(e.target.value)}
                            disabled={isLoading}
                            placeholder='Stream Title'
                            className='form-control mb-3'
                        />

                        <input 
                            type="text" 
                            value={streamKey} 
                            onChange={(e) => setStreamKey(e.target.value)}
                            disabled={isLoading}
                            placeholder="Your youtube stream key from YT Studio"
                            className='form-control mb-3'
                        />

                        <button 
                            onClick={handleStartStream} 
                            disabled={isLoading || !selectedVideoId || !streamKey || !streamTitle}
                            className='btn btn-primary'
                        >
                            {isLoading ? 'MEMULAI...' : '📡 Start Stream'}
                        </button>
                    </div>
                </div>
            </div>
            <div className="col-12 mt-3">
                <div className="card">
                    <div className="card-body">
                        <h4 className="text-center mb-3">Stream List ({activeStreamsList.length})</h4>
                        <button
                            onClick={handleReloadStatus}
                            disabled={isLoading}
                            className='btn btn-warning mb-3'
                        >
                            {isLoading ? 'Memproses Reload...' : '🔄 Reload Status'}
                        </button>

                        <table class="table">
                            <thead>
                                <tr>
                                    <th className='text-center'>ID</th>
                                    <th>Stream title</th>
                                    <th>Video src</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {activeStreamsList.map((stream) => (
                                    <tr>
                                    <th className='text-center'>{stream.id}</th>
                                    <td>{stream.stream_title}</td>
                                    <td>{stream.video_title}</td>
                                    <td>{stream.is_active ? 'AKTIF' : 'BERHENTI'}</td>
                                    <td>
                                        <button 
                                            onClick={() => handleStopStream(stream.id)} 
                                            disabled={!stream.is_active || isLoading}
                                            className='btn btn-warning'
                                        >
                                            ◼️ STOP
                                        </button>
                                        <button 
                                            variant="warning" 
                                            size="sm"
                                            onClick={() => handleRestartStream(stream)}
                                            disabled={stream.is_active || isLoading}
                                            className="btn btn-success ms-2"
                                        >
                                            ▶️ Restart
                                        </button>
                                        <button 
                                            onClick={() => handleDeleteStream(stream.id)} 
                                            disabled={stream.is_active || isLoading}
                                            className="btn btn-danger ms-2"
                                        >
                                            🗑️ Delete
                                        </button>
                                    </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default StreamControl;