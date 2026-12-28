// src/pages/AuthPage.jsx
import React, { useState } from 'react';
import LoginForm from '../components/LoginForm';
import RegisterForm from '../components/RegisterForm';

const AuthPage = ({ onLogin }) => {
    // State untuk mengontrol tampilan (true = Login, false = Register)
    const [isLoginView, setIsLoginView] = useState(true);

    const handleLoginSuccess = (user) => {
        // Panggil fungsi yang diteruskan dari App.js/router untuk navigasi atau pembaruan state global
        alert(`Login Berhasil! Selamat datang, ${user.username}.`);
        if (onLogin) {
            onLogin(user); 
        }
    };

    const handleToggle = () => {
        setIsLoginView(!isLoginView);
    };

    return (
        <div style={{ padding: '50px', textAlign: 'center' }}>
            <h1>Autentikasi Pengguna</h1>
            
            {isLoginView ? (
                <LoginForm onLoginSuccess={handleLoginSuccess} onToggle={handleToggle} />
            ) : (
                <RegisterForm onToggle={handleToggle} />
            )}
        </div>
    );
};

export default AuthPage;