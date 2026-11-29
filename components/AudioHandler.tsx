import React, { useEffect, useRef } from 'react';
import { AudioData } from '../types';

interface Props {
  isPlaying: boolean;
  audioUrl?: string;
  onAudioUpdate: (data: AudioData) => void;
}

const AudioHandler: React.FC<Props> = ({ isPlaying, audioUrl, onAudioUpdate }) => {
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  // Initialize Audio Element once
  useEffect(() => {
     if (!audioRef.current) {
         audioRef.current = new Audio();
         audioRef.current.crossOrigin = "anonymous";
         audioRef.current.loop = true;
     }
  }, []);

  // Handle URL updates
  useEffect(() => {
     if (audioRef.current && audioUrl) {
         const wasPlaying = !audioRef.current.paused;
         audioRef.current.src = audioUrl;
         if (wasPlaying || isPlaying) {
             audioRef.current.play().catch(e => console.warn("Playback failed on src change", e));
         }
     }
  }, [audioUrl]);

  // Handle Play/Pause and Context creation
  useEffect(() => {
    if(!audioRef.current) return;

    // 没有音频源（默认就是没有）：直接给静音数据，不发起任何网络请求，
    // 也不去碰 play()，避免控制台里刷一堆 ERR_TIMED_OUT / NotSupportedError
    if (!audioUrl) {
      audioRef.current.pause();
      if(rafRef.current) cancelAnimationFrame(rafRef.current);
      onAudioUpdate({ averageFrequency: 0, frequencyData: new Uint8Array(0) });
      return;
    }

    if(isPlaying) {
        // Init context on first user interaction (isPlaying)
        if(!audioContextRef.current) {
            const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
            audioContextRef.current = new AudioContextClass();
            analyserRef.current = audioContextRef.current.createAnalyser();
            analyserRef.current.fftSize = 256;
            
            sourceRef.current = audioContextRef.current.createMediaElementSource(audioRef.current);
            sourceRef.current.connect(analyserRef.current);
            analyserRef.current.connect(audioContextRef.current.destination);
        }

        if(audioContextRef.current?.state === 'suspended') {
            audioContextRef.current.resume();
        }
        
        // Ensure source is set if it was initialized empty
        if (!audioRef.current.src && audioUrl) {
            audioRef.current.src = audioUrl;
        }

        const playPromise = audioRef.current.play();
        if (playPromise !== undefined) {
            playPromise.catch(error => {
                console.warn("Audio autoplay prevented or failed:", error);
            });
        }

        const update = () => {
            if (analyserRef.current) {
                const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
                analyserRef.current.getByteFrequencyData(dataArray);
                
                // Calculate average
                let sum = 0;
                for (let i = 0; i < dataArray.length; i++) {
                    sum += dataArray[i];
                }
                const average = sum / dataArray.length;
                
                onAudioUpdate({
                    averageFrequency: average,
                    frequencyData: dataArray
                });
            }
            rafRef.current = requestAnimationFrame(update);
        };
        update();
    } else {
        audioRef.current.pause();
        if(rafRef.current) cancelAnimationFrame(rafRef.current);
    }

    return () => {
        if(rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, onAudioUpdate, audioUrl]); // audioUrl 进来后要重连 analyser

  return null;
};

export default AudioHandler;