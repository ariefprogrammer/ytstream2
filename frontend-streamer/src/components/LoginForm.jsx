// src/components/LoginForm.jsx
import React, { useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001/api';

const LoginForm = ({ onLoginSuccess, onToggle }) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setMessage('');

        try {
            const response = await axios.post(`${API_URL}/auth/login`, {
                email,
                password,
            });

            const { token, user } = response.data;
            
            // Simpan token ke localStorage (Best Practice untuk Client-Side Auth)
            localStorage.setItem('authToken', token);
            localStorage.setItem('username', user.username);
            
            setMessage(`✅ Login berhasil! Selamat datang, ${user.username}.`);
            
            // Panggil fungsi sukses untuk mengarahkan pengguna atau memperbarui status global
            onLoginSuccess(user);

        } catch (error) {
            console.error("Login gagal:", error.response?.data);
            const errorMessage = error.response?.data?.message || 'Login gagal. Periksa kredensial Anda.';
            setMessage(`❌ ${errorMessage}`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div style={{ padding: '30px', border: '1px solid #ddd', maxWidth: '400px', margin: '0 auto', boxShadow: '0 4px 8px rgba(0,0,0,0.1)' }}>
            <h3>Login ke Aplikasi</h3>
            <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: '15px' }}>
                    <label style={{ display: 'block', marginBottom: '5px' }}>Email:</label>
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        disabled={isLoading}
                        style={{ width: '100%', padding: '10px', boxSizing: 'border-box' }}
                    />
                </div>
                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '5px' }}>Password:</label>
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        disabled={isLoading}
                        style={{ width: '100%', padding: '10px', boxSizing: 'border-box' }}
                    />
                </div>
                <button 
                    type="submit" 
                    disabled={isLoading}
                    style={{ padding: '10px 15px', backgroundColor: '#007BFF', color: 'white', border: 'none', cursor: 'pointer', width: '100%' }}
                >
                    {isLoading ? 'Memproses...' : 'LOGIN'}
                </button>
            </form>
            {message && <p style={{ marginTop: '15px', color: message.startsWith('❌') ? 'red' : 'green' }}>{message}</p>}
            {/* <p style={{ marginTop: '20px', textAlign: 'center' }}>
                Belum punya akun? <button onClick={onToggle} style={{ background: 'none', border: 'none', color: 'blue', cursor: 'pointer', textDecoration: 'underline' }}>Registrasi di sini</button>
            </p> */}
        </div>
    );
};

export default LoginForm;