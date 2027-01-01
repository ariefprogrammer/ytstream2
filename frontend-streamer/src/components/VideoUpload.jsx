// src/components/VideoUpload.jsx
import React, { useState, useEffect } from 'react';
import api from '../api/axiosConfig';

const VideoUpload = () => {
    // State untuk Upload
    const [file, setFile] = useState(null);
    const [title, setTitle] = useState('');
    const [videos, setVideos] = useState([]);
    const [message, setMessage] = useState('');

    const [uploadProgress, setUploadProgress] = useState(0);

    // State untuk Edit Judul
    const [editingId, setEditingId] = useState(null); // ID video yang sedang diedit
    const [newTitle, setNewTitle] = useState(''); // Judul baru untuk video yang diedit

    // --- Fungsi untuk Mengambil Daftar Video ---
    const fetchVideos = async () => {
        try {
            const response = await api.get('/videos'); 
            setVideos(response.data);
        } catch (error) {
            console.error("Gagal mengambil daftar video:", error);
            setMessage("Error saat memuat daftar video.");
        }
    };

    useEffect(() => {
        fetchVideos();
        // Perbarui status encode tiap 5 detik
        const intervalId = setInterval(fetchVideos, 5000);
        return () => clearInterval(intervalId);
    }, []);

    // --- Fungsi untuk Mengunggah Video ---
    const handleUpload = async (e) => {
        e.preventDefault();
        setMessage('Mengunggah...');
        setUploadProgress(0); // Reset progress sebelum upload dimulai

        if (!file) {
            setMessage('Pilih file video terlebih dahulu.');
            return;
        }

        const formData = new FormData();
        formData.append('videoFile', file);
        formData.append('title', title);

        try {
            const response = await api.post('/videos/upload', formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
                // 🔥 OPSI BARU: Callback untuk melacak progress
                onUploadProgress: (progressEvent) => {
                    const percentCompleted = Math.round(
                        (progressEvent.loaded * 100) / progressEvent.total
                    );
                    setUploadProgress(percentCompleted);
                    setMessage(`Mengunggah... ${percentCompleted}%`);
                }
            });
            
            setUploadProgress(100); // Pastikan 100% setelah berhasil
            setMessage(`Sukses: ${response.data.message}`);
            setFile(null);
            setTitle('');
            fetchVideos(); // Muat ulang daftar video
        } catch (error) {
            // Jika gagal, reset progress
            setUploadProgress(0); 
            console.error("Gagal mengunggah:", error.response ? error.response.data : error.message);
            setMessage(`Gagal mengunggah: ${error.response?.data?.message || error.message}`);
        }
    };

    // --- Fungsi Baru: Memulai Mode Edit ---
    const startEdit = (video) => {
        // Jika sedang edit, jangan izinkan edit video lain
        if (editingId !== null) return;
        setEditingId(video.id);
        setNewTitle(video.title);
        setMessage('');
    };

    // --- Fungsi Baru: Menyimpan Perubahan Judul ---
    const handleEditTitle = async (videoId) => {
        if (!newTitle.trim()) {
            setMessage('Judul tidak boleh kosong.');
            return;
        }

        setMessage('Memperbarui judul...');
        try {
            const response = await api.put(`/videos/${videoId}`, { title: newTitle });
            setMessage(`Sukses: ${response.data.message}`);
            setEditingId(null); // Keluar dari mode edit
            setNewTitle('');
            fetchVideos(); // Muat ulang daftar video
        } catch (error) {
            console.error("Gagal memperbarui judul:", error.response ? error.response.data : error.message);
            setMessage(`Gagal memperbarui: ${error.response?.data?.message || error.message}`);
        }
    };
    
    // -----------------------------------------------------------------------
    // --- FUNGSI BARU: Menghapus Video ---
    // -----------------------------------------------------------------------
    const handleDeleteVideo = async (videoId, videoTitle) => {
        // Konfirmasi sebelum menghapus
        if (!window.confirm(`Anda yakin ingin menghapus video: "${videoTitle}" (ID: ${videoId})? Tindakan ini tidak dapat dibatalkan.`)) {
            return;
        }

        setMessage(`Menghapus video (ID: ${videoId})...`);
        try {
            const response = await api.delete(`/videos/${videoId}`);
            
            setMessage(`Sukses: ${response.data.message}`);
            fetchVideos(); // Muat ulang daftar video
        } catch (error) {
            console.error("Gagal menghapus video:", error.response ? error.response.data : error.message);
            setMessage(`Gagal menghapus: ${error.response?.data?.message || error.message}`);
        }
    };

    // -----------------------------------------------------------------------

    return (
        <div>
            <div className="card mt-4">
                <div className="card-body">
                    <h4 className="text-center mb-3">Upload Video</h4>
            
                    <form onSubmit={handleUpload}>
                        <input 
                            type="text" 
                            placeholder="Judul Video (Opsional)" 
                            value={title} 
                            onChange={(e) => setTitle(e.target.value)} 
                            className='form-control mb-3'
                        />
                        <input 
                            type="file" 
                            onChange={(e) => setFile(e.target.files[0])} 
                            accept="video/*" 
                            className='form-control mb-3'
                        />

                        {uploadProgress > 0 && uploadProgress < 100 && (
                            <div style={{ marginTop: '10px', width: '100%', backgroundColor: '#f3f3f3', border: '1px solid #ccc' }}>
                                <div 
                                    style={{ 
                                        height: '20px', 
                                        width: `${uploadProgress}%`, 
                                        backgroundColor: '#4CAF50', 
                                        textAlign: 'center',
                                        color: 'white',
                                        transition: 'width 0.3s'
                                    }}
                                >
                                    {uploadProgress}%
                                </div>
                            </div>
                        )}

                        <p style={{ color: message.startsWith('Gagal') ? 'red' : 'green' }}>{message}</p>

                        <button className='btn btn-primary' type="submit" disabled={!file}>💾 Upload Video</button>
                    </form>
                    
                </div>
            </div>

            <div className="card mt-3">
                <div className="card-body">
                    <h4 className='text-center mb-3'>Video Source ({videos.length})</h4>

                    <div className="row">
                        {videos.map((vid) => (
                            <div className="col-md-4" key={vid.id}>
                                <div className="card mt-2">
                                    <div className="card-body">
                                        <h5 style={{ padding: '8px' }}>
                                            {editingId === vid.id ? (
                                                <input
                                                    type="text"
                                                    value={newTitle}
                                                    onChange={(e) => setNewTitle(e.target.value)}
                                                    className='form-control'
                                                />
                                            ) : (
                                                vid.title
                                            )}
                                        </h5>
                                        <p>{new Date(vid.upload_date).toLocaleDateString()}</p>
                                        <p>
                                            {vid.status === 'ready' && <span className='badge bg-success'>Siap disiarkan</span>}
                                            {vid.status === 'processing' && <span className='badge bg-warning text-dark'>Sedang diproses...</span>}
                                            {vid.status === 'pending' && <span className='badge bg-secondary'>Menunggu antrean</span>}
                                            {vid.status === 'failed' && <span className='badge bg-danger'>Gagal diproses, upload ulang</span>}
                                        </p>

                                        {editingId === vid.id ? (
                                            // Mode Edit
                                            <>
                                                <button 
                                                    onClick={() => handleEditTitle(vid.id)} 
                                                    className='btn btn-success col-12'
                                                >
                                                    💾 Save
                                                </button>
                                                <button 
                                                    onClick={() => setEditingId(null)} 
                                                    className='btn btn-warning col-12 mt-2'
                                                >
                                                    Cancel
                                                </button>
                                            </>
                                        ) : (
                                            // Mode Normal: Tombol Edit dan Hapus
                                            <>
                                                <button 
                                                    onClick={() => startEdit(vid)}
                                                    className='btn btn-warning col-12'
                                                >
                                                    📝 Edit
                                                </button>
                                                <button 
                                                    onClick={() => handleDeleteVideo(vid.id, vid.title)}
                                                    className='btn btn-danger col-12 mt-2'
                                                >
                                                    🗑️ Delete
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default VideoUpload;