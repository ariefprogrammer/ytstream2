// src/api/axiosConfig.js
import axios from 'axios';

// Buat instance axios dasar
const api = axios.create({
    baseURL: 'http://localhost:3001/api', // Ganti dengan URL backend Anda
    headers: {
        'Content-Type': 'application/json',
    },
});

// Tambahkan interceptor untuk menyertakan token di setiap request
api.interceptors.request.use(
    (config) => {
        // Ambil token dari localStorage
        const token = localStorage.getItem('authToken');
        
        // Jika token ada, lampirkan ke header Authorization
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

export default api;