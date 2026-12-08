"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

export default function ReaderPage({ params }: { params: { id: string } }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>("");

  const pageText = "It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness. Welcome to the ReadIt platform. You are listening to the text-to-speech engine.";

  // 1. Load available voices when the page loads
  useEffect(() => {
    const loadVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices();
      setVoices(availableVoices);

      // Try to automatically find a high-quality "Natural" or "Google" voice
      const bestVoice = availableVoices.find(
        (v) => v.name.includes("Natural") || v.name.includes("Google US English")
      );
      
      if (bestVoice) {
        setSelectedVoice(bestVoice.name);
      } else if (availableVoices.length > 0) {
        setSelectedVoice(availableVoices[0].name);
      }
    };

    loadVoices();
    // Chrome loads voices asynchronously
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  const handlePlay = () => {
    if (!("speechSynthesis" in window)) {
      alert("Your browser does not support Text-to-Speech.");
      return;
    }

    if (isPlaying) {
      window.speechSynthesis.cancel();
      setIsPlaying(false);
    } else {
      const utterance = new SpeechSynthesisUtterance(pageText);
      
      // 2. Apply the "Storyteller" Pacing
      utterance.rate = 0.88; // Slower, more dramatic[reference:1]
      utterance.pitch = 0.96; // Slightly deeper, warmer tone[reference:2]
      
      // 3. Apply the selected voice
      const voice = voices.find((v) => v.name === selectedVoice);
      if (voice) {
        utterance.voice = voice;
      }

      utterance.onend = () => setIsPlaying(false);
      window.speechSynthesis.speak(utterance);
      setIsPlaying(true);
    }
  };

  return (
    <main className="p-8 max-w-2xl mx-auto min-h-screen">
      <div className="flex items-center justify-between mb-8 border-b pb-4">
        <Link href="/entertainment" className="text-blue-600 hover:underline">
          ← Back to Library
        </Link>
        <span className="text-sm text-gray-500 font-mono">Book ID: {params.id}</span>
      </div>

      {/* Reader Controls with Voice Selector */}
      <div className="flex flex-col sm:flex-row items-center justify-between bg-gray-100 p-4 rounded-xl mb-8 gap-4">
        <h1 className="text-xl font-bold">Chapter 1</h1>
        
        <div className="flex items-center gap-4">
          {/* Voice Dropdown */}
          <select 
            value={selectedVoice}
            onChange={(e) => setSelectedVoice(e.target.value)}
            className="p-2 border rounded-lg bg-white text-sm max-w-[200px]"
          >
            {voices.map((voice) => (
              <option key={voice.name} value={voice.name}>
                {voice.name}
              </option>
            ))}
          </select>

          <button 
            onClick={handlePlay}
            className={`flex items-center gap-2 px-6 py-2 rounded-full font-bold text-white transition ${isPlaying ? 'bg-red-500 hover:bg-red-600' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {isPlaying ? "⏹ Stop" : "▶ Play"}
          </button>
        </div>
      </div>

      <div className="prose lg:prose-xl text-gray-800 leading-relaxed">
        <p>{pageText}</p>
      </div>
    </main>
  );
}