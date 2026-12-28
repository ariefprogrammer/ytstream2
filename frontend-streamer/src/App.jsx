// src/App.jsx
import { Container, Navbar, Nav, Button } from 'react-bootstrap';
import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
import VideoUpload from './components/VideoUpload';
import StreamControl from './components/StreamControl';
import AuthPage from './pages/AuthPage'; // Pastikan path ini benar

// --- Komponen Layout Utama ---
const MainLayout = ({ activeMenu, setActiveMenu, onLogout, username }) => {
    return (

        
        <div className='container'>
            <nav class="navbar bg-dark border-bottom border-body">
                <div class="container-fluid">
                    <a class="navbar-brand text-light" href="#">YTStream</a>
                    
                    {username && (
                        <div>
                            <button 
                                onClick={onLogout}
                                className='btn btn-danger'
                            >
                                Logout
                            </button>
                        </div>
                    )}
                </div>
            </nav>
            
            {/* Tombol Navigasi Menu */}
            <div className='mt-2'>
                <button 
                    onClick={() => setActiveMenu('video')}
                    style={{ 
                        padding: '10px 15px', 
                        marginRight: '10px', 
                        backgroundColor: activeMenu === 'video' ? '#007bff' : '#f0f0f0',
                        color: activeMenu === 'video' ? 'white' : 'black',
                        border: 'none',
                        cursor: 'pointer'
                    }}
                >
                    Video Source
                </button>
                <button 
                    onClick={() => setActiveMenu('streaming')}
                    style={{ 
                        padding: '10px 15px', 
                        backgroundColor: activeMenu === 'streaming' ? '#007bff' : '#f0f0f0',
                        color: activeMenu === 'streaming' ? 'white' : 'black',
                        border: 'none',
                        cursor: 'pointer'
                    }}
                >
                    Menu Streaming
                </button>
            </div>

            <hr />

            {/* Konten Menu */}
            {activeMenu === 'video' && <VideoUpload />}
            {activeMenu === 'streaming' && <StreamControl />}
        </div>
    );
};

// --- Komponen Utama Aplikasi ---
function App() {
    // user: menyimpan data pengguna jika login (misal: {id: 1, username: 'user1'})
    const [user, setUser] = useState(null); 
    const [activeMenu, setActiveMenu] = useState('video'); 

    // 1. Cek Status Login Saat Aplikasi Dimuat
    useEffect(() => {
        // Cek jika token/username ada di localStorage
        const token = localStorage.getItem('authToken');
        const username = localStorage.getItem('username');
        
        if (token && username) {
            // Dalam aplikasi nyata, di sini Anda akan memverifikasi token ke backend
            // Untuk demo, kita asumsikan token valid jika ada
            setUser({ username, token }); 
        }
    }, []);

    // 2. Handler Login
    const handleLogin = (userData) => {
        // userData dari LoginForm.jsx: {id, username, token}
        setUser(userData);
        // localStorage sudah diatur di LoginForm.jsx
    };

    // 3. Handler Logout
    const handleLogout = () => {
        localStorage.removeItem('authToken');
        localStorage.removeItem('username');
        setUser(null);
    };

    // Tentukan username untuk ditampilkan
    const username = user?.username || '';
    
    return (
        <Router>
            <Routes>
                {/* Rute Autentikasi */}
                <Route 
                    path="/auth" 
                    element={
                        user ? (
                            // Jika sudah login, redirect ke menu utama
                            <Navigate to="/" replace />
                        ) : (
                            // Tampilkan halaman login/register
                            <AuthPage onLogin={handleLogin} />
                        )
                    } 
                />

                {/* Rute Aplikasi Utama (Dilindungi) */}
                <Route 
                    path="/" 
                    element={
                        user ? (
                            // Jika login, tampilkan MainLayout
                            <MainLayout 
                                activeMenu={activeMenu} 
                                setActiveMenu={setActiveMenu} 
                                onLogout={handleLogout}
                                username={username}
                            />
                        ) : (
                            // Jika belum login, redirect ke halaman auth
                            <Navigate to="/auth" replace />
                        )
                    } 
                />
            </Routes>
        </Router>
    );
}

export default App;