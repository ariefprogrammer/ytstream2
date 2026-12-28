// src/components/RegisterForm.jsx
import React, { useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001/api';

const RegisterForm = ({ onToggle }) => {
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setMessage('');

        try {
            const response = await axios.post(`${API_URL}/auth/register`, {
                username,
                email,
                password,
            });
            
            // Registrasi Berhasil
            setMessage(`✅ ${response.data.message} Anda dapat login sekarang.`);
            setUsername('');
            setEmail('');
            setPassword('');

        } catch (error) {
            console.error("Registrasi gagal:", error.response?.data);
            const errorMessage = error.response?.data?.message || 'Registrasi gagal. Coba lagi.';
            setMessage(`❌ ${errorMessage}`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div style={{ padding: '30px', border: '1px solid #ddd', maxWidth: '400px', margin: '0 auto', boxShadow: '0 4px 8px rgba(0,0,0,0.1)' }}>
            <h3>Registrasi Akun Baru</h3>
            <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: '15px' }}>
                    <label style={{ display: 'block', marginBottom: '5px' }}>Username:</label>
                    <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        disabled={isLoading}
                        style={{ width: '100%', padding: '10px', boxSizing: 'border-box' }}
                    />
                </div>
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
                    style={{ padding: '10px 15px', backgroundColor: '#4CAF50', color: 'white', border: 'none', cursor: 'pointer', width: '100%' }}
                >
                    {isLoading ? 'Mendaftarkan...' : 'DAFTAR'}
                </button>
            </form>
            {message && <p style={{ marginTop: '15px', color: message.startsWith('❌') ? 'red' : 'green' }}>{message}</p>}
            <p style={{ marginTop: '20px', textAlign: 'center' }}>
                Sudah punya akun? <button onClick={onToggle} style={{ background: 'none', border: 'none', color: 'blue', cursor: 'pointer', textDecoration: 'underline' }}>Login di sini</button>
            </p>
        </div>
    );
};

export default RegisterForm;