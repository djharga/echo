/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { motion, AnimatePresence } from 'framer-motion';
import Sentiment from 'sentiment';
import { io, Socket } from 'socket.io-client';

// Define types for message and mood
interface Mood {
  hue: number;
  intensity: number;
}

interface Message {
  id: number | string;
  text: string;
  side: 'left' | 'right';
  mood: Mood;
}

// --- WaveCanvas Component ---
function WaveCanvas({ hue = 200, intensity = 0.5 }: { hue: number; intensity: number; }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    let raf: number;
    let t = 0;

    function draw() {
      const w = canvas.width = canvas.clientWidth * devicePixelRatio;
      const h = canvas.height = 120 * devicePixelRatio;
      ctx!.clearRect(0, 0, w, h);
      const amp = 14 + intensity * 32;
      const freq = 0.008 + intensity * 0.02;
      ctx!.lineWidth = 2 * devicePixelRatio;
      
      const grad = ctx!.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, `hsla(${hue},80%,60%,0.12)`);
      grad.addColorStop(1, `hsla(${(hue + 60) % 360},80%,50%,0.08)`);
      ctx!.fillStyle = grad;
      ctx!.fillRect(0, 0, w, h);

      ctx!.beginPath();
      for (let x = 0; x < w; x += 2) {
        const px = x;
        const y = h / 2 + Math.sin((x * freq) + t) * amp * Math.sin(t * 0.3);
        if (x === 0) ctx!.moveTo(px, y);
        else ctx!.lineTo(px, y);
      }
      ctx!.strokeStyle = `hsla(${hue},90%,70%,0.95)`;
      ctx!.stroke();

      t += 0.08 + intensity * 0.06;
      raf = requestAnimationFrame(draw);
    }
    
    draw();
    return () => cancelAnimationFrame(raf);
  }, [hue, intensity]);

  return (
    <div className="w-full rounded-xl overflow-hidden" style={{ height: 120 }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}


// --- MessageBubble Component ---
function MessageBubble({ text, side = 'left', mood }: { text: string, side?: 'left' | 'right', mood: Mood }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: 5 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      layout
      className={`flex ${side === 'right' ? 'justify-end' : 'justify-start'}`}
    >
      <div className="max-w-xs sm:max-w-md">
        <div style={{
          background: `linear-gradient(135deg, hsla(${mood.hue},80%,60%,0.18), hsla(${(mood.hue + 40) % 360},80%,60%,0.08))`,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
          backdropFilter: 'blur(8px)'
        }} className="backdrop-blur-lg rounded-2xl px-4 py-3 text-white shadow-inner">
          <div className="text-sm leading-snug">{text}</div>
        </div>
      </div>
    </motion.div>
  );
}

// --- App Component ---
const sentiment = new Sentiment();

function moodFromScore(score: number): Mood {
  const clamp = (v: number) => Math.max(-5, Math.min(5, v));
  const s = clamp(score);
  const normalized = (s + 5) / 10;
  const hue = Math.round(240 - normalized * 240);
  const intensity = 0.4 + Math.abs(normalized - 0.5);
  return { hue, intensity };
}

const SOCKET_URL = 'http://localhost:3001';

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [value, setValue] = useState('');
  const [globalMood, setGlobalMood] = useState<Mood>({ hue: 200, intensity: 0.5 });
  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    socket.on('connect', () => console.log('Connected to socket server'));
    socket.on('disconnect', () => console.log('Disconnected from socket server'));

    socket.on('history', (history: Message[]) => {
      setMessages(history.map(msg => ({...msg, side: 'left' })));
    });

    socket.on('message', (msg: Message) => {
        setMessages(prev => {
            if (prev.some(m => m.id === msg.id)) return prev;
            return [...prev, { ...msg, side: 'left' }];
        });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const send = (text: string) => {
    const res = sentiment.analyze(text);
    const mood = moodFromScore(res.score);
    const m: Message = { id: Date.now(), text, side: 'right', mood };
    
    setMessages(prev => [...prev, m]);
    socketRef.current?.emit('message', m);

    setGlobalMood(prev => ({
      hue: Math.round((prev.hue * 0.7 + mood.hue * 0.3)),
      intensity: Math.min(1, prev.intensity * 0.8 + mood.intensity * 0.2)
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    send(value);
    setValue('');
  };

  return (
    <div className="h-full flex flex-col p-4 bg-gray-900" style={{
      background: `linear-gradient(135deg, hsl(${globalMood.hue} 70% ${40 + globalMood.intensity * 10}%), hsl(${(globalMood.hue + 60) % 360} 70% ${30 + globalMood.intensity * 10}%))`
    }}>

      <header className="flex-shrink-0 flex items-center justify-between mb-4 px-2">
        <h1 className="text-white text-2xl font-bold">Echo</h1>
        <div className="text-white/80 text-sm">Real-time Mood Chat</div>
      </header>

      <main className="flex-1 overflow-y-auto space-y-4 pb-4 px-2">
        <AnimatePresence initial={false}>
          {messages.map(msg => (
            <MessageBubble key={msg.id} text={msg.text} side={msg.side} mood={msg.mood} />
          ))}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </main>
      
      <div className="flex-shrink-0 mb-4">
        <WaveCanvas hue={globalMood.hue} intensity={globalMood.intensity} />
      </div>

      <form onSubmit={handleSubmit} className="flex-shrink-0 flex gap-2 items-center">
        <input 
          value={value} 
          onChange={e => setValue(e.target.value)} 
          placeholder="Type an expressive message..." 
          className="flex-1 rounded-full px-5 py-3 bg-black/20 placeholder-white/60 text-white focus:outline-none focus:ring-2 focus:ring-white/50 transition-shadow duration-300" 
          aria-label="Chat input"
        />
        <button 
          type="submit" 
          className="bg-white/20 rounded-full w-12 h-12 flex items-center justify-center hover:bg-white/30 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-white/50"
          aria-label="Send message"
        >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6 text-white">
                <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
            </svg>
        </button>
      </form>
    </div>
  );
}


// --- React App Entry Point ---
const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
} else {
    console.error("Root element not found");
}
