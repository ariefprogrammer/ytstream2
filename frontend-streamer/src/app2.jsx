// src/App.jsx
import React, { useState } from 'react';
import VideoUpload from './components/VideoUpload';
import StreamControl from './components/StreamControl';
// Anda mungkin ingin menghapus file App.css bawaan atau membuat styling sendiri

function App() {
  const [activeMenu, setActiveMenu] = useState('video'); // 'video' atau 'streaming'

  return (
    <div style={{ padding: '20px', fontFamily: 'Arial, sans-serif' }}>
      <h1>YouTube Prerecord Streamer App</h1>
      
      {/* Tombol Navigasi Sederhana */}
      <div style={{ marginBottom: '30px' }}>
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
          Menu Video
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
}

export default App;