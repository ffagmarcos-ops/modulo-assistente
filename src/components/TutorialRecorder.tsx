import React, { useCallback, useEffect, useRef, useState } from 'react';
import { avatarFoto, type AssistantGender } from '../assistantIdentity';

/* ==========================================================================
   GRAVADOR DE TUTORIAIS EM VÍDEO
   --------------------------------------------------------------------------
   Captura a janela/aba/tela que o usuário escolher no seletor do navegador
   (getDisplayMedia), compõe a imagem num canvas com título + faixa de
   legenda do passo atual e grava com MediaRecorder (WebM).
   A legenda vai "queimada" no vídeo; também exportamos .srt/.vtt separados.
   Microfone é opcional e mixado com o áudio da tela quando houver.
   ========================================================================== */

export interface TutorialStepTiming {
  texto: string;
  inicio: number; // segundos
  fim: number; // segundos
}

export interface TutorialMeta {
  id: string;
  titulo: string;
  passos: string[];
  tempos: TutorialStepTiming[];
  duracaoSegundos: number;
  criadoEm: string; // ISO
}

interface Props {
  assistantName?: string;
  assistantGender?: AssistantGender;
  systemName: string;
  tutoriais: TutorialMeta[];
  onSaveTutorial: (meta: TutorialMeta) => void;
  onDeleteTutorial: (id: string) => void;
}

type Status = 'idle' | 'preview' | 'recording' | 'paused' | 'done';

const CANVAS_W = 1280;
const CANVAS_H = 720;

const inputStyle: React.CSSProperties = {
  width: '100%',
  backgroundColor: '#060C18',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '8px',
  padding: '9px 12px',
  color: '#fff',
  fontSize: '0.78rem',
  outline: 'none',
  fontFamily: 'inherit',
};

const smallBtn: React.CSSProperties = {
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.12)',
  color: '#fff',
  borderRadius: '6px',
  padding: '5px 9px',
  fontSize: '0.68rem',
  fontWeight: 700,
  cursor: 'pointer',
};

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatTimestamp(seconds: number, separator: ',' | '.'): string {
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  const s = Math.floor(seconds) % 60;
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

function buildSrt(tempos: TutorialStepTiming[]): string {
  return tempos
    .map((t, i) => `${i + 1}\n${formatTimestamp(t.inicio, ',')} --> ${formatTimestamp(t.fim, ',')}\n${t.texto}\n`)
    .join('\n');
}

function buildVtt(tempos: TutorialStepTiming[]): string {
  return (
    'WEBVTT\n\n' +
    tempos
      .map((t) => `${formatTimestamp(t.inicio, '.')} --> ${formatTimestamp(t.fim, '.')}\n${t.texto}\n`)
      .join('\n')
  );
}

/* Roteiro de narração (.txt limpo) para gerar o áudio depois num editor,
   junto com o .srt (mesmos tempos por passo). */
function buildNarrationTxt(titulo: string, tempos: TutorialStepTiming[]): string {
  return (
    `Roteiro de narração — ${titulo}\n` +
    'Gerado pelo Guia. Use junto com o arquivo .srt (mesmos tempos) para gerar o áudio num editor.\n\n' +
    tempos
      .map((t, i) => `[${formatTimestamp(t.inicio, ',')} --> ${formatTimestamp(t.fim, ',')}] Passo ${i + 1}: ${t.texto}`)
      .join('\n\n') +
    '\n'
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'tutorial'
  );
}

export function TutorialRecorder({ assistantName = 'Sofia', assistantGender = 'feminino', systemName, tutoriais, onSaveTutorial, onDeleteTutorial }: Props) {
  const [titulo, setTitulo] = useState(`Tutorial — ${systemName}`);
  const [passos, setPassos] = useState<string[]>([
    'Bem-vindo! Neste tutorial você vai aprender o passo a passo.',
    'Observe a tela e acompanhe cada ação.',
    'Pronto! Se ficar alguma dúvida, fale com o suporte.',
  ]);
  const [status, setStatus] = useState<Status>('idle');
  const [currentStep, setCurrentStep] = useState(0);
  const [useMic, setUseMic] = useState(false);
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [tempos, setTempos] = useState<TutorialStepTiming[]>([]);
  const [savedNotice, setSavedNotice] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const startAtRef = useRef(0);
  const pausedTotalRef = useRef(0);
  const pauseStartRef = useRef(0);
  const segmentStartRef = useRef(0);
  const temposRef = useRef<TutorialStepTiming[]>([]);
  const statusRef = useRef<Status>('idle');
  const currentStepRef = useRef(0);
  const passosRef = useRef(passos);
  const tituloRef = useRef(titulo);
  const identityRef = useRef({ nome: assistantName, genero: assistantGender });
  const avatarImgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    identityRef.current = { nome: assistantName, genero: assistantGender };
    const img = new Image();
    img.src = avatarFoto(assistantGender);
    avatarImgRef.current = img;
  }, [assistantName, assistantGender]);

  useEffect(() => {
    statusRef.current = status;
    currentStepRef.current = currentStep;
    passosRef.current = passos;
    tituloRef.current = titulo;
  }, [status, currentStep, passos, titulo]);

  const elapsedNow = useCallback((): number => {
    if (!startAtRef.current) return 0;
    const pausedExtra = statusRef.current === 'paused' ? performance.now() - pauseStartRef.current : 0;
    return Math.max(0, (performance.now() - startAtRef.current - pausedTotalRef.current - pausedExtra) / 1000);
  }, []);

  /* ---------- desenho do canvas (tela + título + legenda) ---------- */
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#060C18';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const titleBarH = 56;
    const subtitleH = 110;
    const areaY = titleBarH;
    const areaH = CANVAS_H - titleBarH - subtitleH;

    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      const scale = Math.min(CANVAS_W / video.videoWidth, areaH / video.videoHeight);
      const w = video.videoWidth * scale;
      const h = video.videoHeight * scale;
      ctx.drawImage(video, (CANVAS_W - w) / 2, areaY + (areaH - h) / 2, w, h);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '600 26px Outfit, Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Selecione a janela do seu sistema para começar', CANVAS_W / 2, CANVAS_H / 2);
    }

    // Barra de título
    const grad = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
    grad.addColorStop(0, '#2563EB');
    grad.addColorStop(1, '#38BDF8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, titleBarH);
    ctx.fillStyle = '#fff';
    ctx.font = '800 26px Outfit, Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const titleText = tituloRef.current.trim() || 'Tutorial';
    ctx.fillText(titleText.slice(0, 70), 28, titleBarH / 2 + 1);

    if (statusRef.current === 'recording' || statusRef.current === 'paused') {
      ctx.textAlign = 'right';
      ctx.font = '800 22px Outfit, Inter, system-ui, sans-serif';
      ctx.fillText(
        `${statusRef.current === 'paused' ? '⏸' : '●'} ${formatClock(elapsedNow())}`,
        CANVAS_W - 28,
        titleBarH / 2 + 1
      );
    }

    // Faixa de legenda
    ctx.fillStyle = 'rgba(6,12,24,0.92)';
    ctx.fillRect(0, CANVAS_H - subtitleH, CANVAS_W, subtitleH);
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(0, CANVAS_H - subtitleH, CANVAS_W, 3);

    const steps = passosRef.current.filter((p) => p.trim());
    const idx = Math.min(currentStepRef.current, Math.max(0, steps.length - 1));
    const caption = steps[idx] || '';

    // Avatar circular + nome do assistente (personalizado antes da gravação)
    const textX = 128;
    const img = avatarImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(66, CANVAS_H - subtitleH / 2, 40, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, 26, CANVAS_H - subtitleH / 2 - 40, 80, 80);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(66, CANVAS_H - subtitleH / 2, 40, 0, Math.PI * 2);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '800 18px Outfit, Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${identityRef.current.nome}  •  ${steps.length ? `PASSO ${idx + 1} DE ${steps.length}` : 'SEM ROTEIRO'}`, textX, CANVAS_H - subtitleH + 26);

    // Quebra de linha da legenda
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px Outfit, Inter, system-ui, sans-serif';
    const maxWidth = CANVAS_W - 128 - 28;
    const words = caption.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    lines.slice(0, 2).forEach((l, i) => {
      ctx.fillText(l, 128, CANVAS_H - subtitleH + 62 + i * 36);
    });
    ctx.textBaseline = 'alphabetic';
  }, [elapsedNow]);

  const startDrawLoop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    const loop = () => {
      drawFrame();
      rafRef.current = requestAnimationFrame(loop);
    };
    loop();
  }, [drawFrame]);

  useEffect(() => {
    startDrawLoop();
    return () => cancelAnimationFrame(rafRef.current);
  }, [startDrawLoop]);

  // Cronômetro visível
  useEffect(() => {
    if (status !== 'recording' && status !== 'paused') return;
    const id = setInterval(() => setElapsed(elapsedNow()), 250);
    return () => clearInterval(id);
  }, [status, elapsedNow]);

  const stopStreams = useCallback(() => {
    displayStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    displayStreamRef.current = null;
    micStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
  }, []);

  useEffect(() => () => stopStreams(), [stopStreams]);

  /* ---------- seleção da tela ---------- */
  const handleSelectScreen = async () => {
    setError('');
    setSavedNotice('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Este navegador não suporta captura de tela. Use o Chrome ou o Edge no computador.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      });
      displayStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (statusRef.current === 'recording' || statusRef.current === 'paused') {
          handleStop();
        } else {
          stopStreams();
          setStatus('idle');
        }
      });
      setStatus('preview');
    } catch (err) { const e = err as { name?: string };
      if (e?.name === 'NotAllowedError') {
        setError('Você cancelou ou negou a seleção da tela. Clique em "Selecionar tela" e escolha a janela do seu sistema para gravar.');
      } else {
        setError(`Não foi possível capturar a tela (${e?.name || 'erro desconhecido'}). Tente de novo no Chrome ou Edge.`);
      }
    }
  };

  /* ---------- gravação ---------- */
  const closeSegment = useCallback(() => {
    const steps = passosRef.current.filter((p) => p.trim());
    const idx = Math.min(currentStepRef.current, Math.max(0, steps.length - 1));
    const end = elapsedNow();
    if (steps[idx]) {
      temposRef.current = [
        ...temposRef.current,
        { texto: steps[idx], inicio: segmentStartRef.current, fim: Math.max(end, segmentStartRef.current + 0.1) },
      ];
    }
    segmentStartRef.current = end;
  }, [elapsedNow]);

  const handleStartRecording = async () => {
    setError('');
    const canvas = canvasRef.current;
    if (!canvas || !displayStreamRef.current) {
      setError('Primeiro clique em "Selecionar tela" e escolha a janela do seu sistema.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Este navegador não suporta gravação de vídeo (MediaRecorder). Use o Chrome ou o Edge.');
      return;
    }

    try {
      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Áudio: microfone (opcional) + áudio da tela, mixados quando houver os dois
      const audioSources: MediaStream[] = [];
      const displayAudio = displayStreamRef.current.getAudioTracks();
      if (displayAudio.length > 0) audioSources.push(new MediaStream(displayAudio));

      if (useMic) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStreamRef.current = mic;
          audioSources.push(mic);
        } catch {
          setError('Microfone negado ou indisponível — a gravação vai continuar sem a sua voz. Você pode narrar depois ou liberar o microfone nas permissões do navegador.');
        }
      }

      if (audioSources.length === 1) {
        tracks.push(...audioSources[0].getAudioTracks());
      } else if (audioSources.length > 1) {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const dest = ctx.createMediaStreamDestination();
        audioSources.forEach((src) => ctx.createMediaStreamSource(src).connect(dest));
        tracks.push(...dest.stream.getAudioTracks());
      }

      const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = new MediaRecorder(new MediaStream(tracks), {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 5_000_000,
      });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        setVideoBlob(blob);
        setVideoUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
        setTempos(temposRef.current);
        setElapsed(elapsedNow());
        setStatus('done');
        stopStreams();
      };

      temposRef.current = [];
      segmentStartRef.current = 0;
      pausedTotalRef.current = 0;
      setCurrentStep(0);
      currentStepRef.current = 0;
      startAtRef.current = performance.now();
      recorderRef.current = recorder;
      recorder.start(1000);
      setStatus('recording');
      statusRef.current = 'recording';
    } catch (err) { const e = err as { name?: string };
      setError(`Não foi possível iniciar a gravação (${e?.name || 'erro desconhecido'}). Verifique as permissões do navegador e tente de novo.`);
    }
  };

  const handlePauseResume = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (status === 'recording' && recorder.state === 'recording') {
      recorder.pause();
      pauseStartRef.current = performance.now();
      setStatus('paused');
      statusRef.current = 'paused';
    } else if (status === 'paused' && recorder.state === 'paused') {
      pausedTotalRef.current += performance.now() - pauseStartRef.current;
      recorder.resume();
      setStatus('recording');
      statusRef.current = 'recording';
    }
  };

  const handleNextStep = useCallback(() => {
    const steps = passosRef.current.filter((p) => p.trim());
    if (currentStepRef.current >= steps.length - 1) return;
    if (statusRef.current === 'recording' || statusRef.current === 'paused') closeSegment();
    const next = currentStepRef.current + 1;
    currentStepRef.current = next;
    setCurrentStep(next);
  }, [closeSegment]);

  const handlePrevStep = useCallback(() => {
    if (currentStepRef.current <= 0) return;
    if (statusRef.current === 'recording' || statusRef.current === 'paused') closeSegment();
    const prev = currentStepRef.current - 1;
    currentStepRef.current = prev;
    setCurrentStep(prev);
  }, [closeSegment]);

  const handleStop = useCallback(() => {
    if (statusRef.current === 'recording' || statusRef.current === 'paused') closeSegment();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop(); // onstop monta o vídeo e encerra as trilhas
    } else {
      stopStreams();
      setStatus('idle');
    }
  }, [closeSegment, stopStreams]);

  // Atalhos de teclado (funcionam com a janela do portal em foco)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (statusRef.current !== 'recording' && statusRef.current !== 'paused') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handleNextStep();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrevStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleNextStep, handlePrevStep]);

  /* ---------- roteiro ---------- */
  const updateStep = (i: number, value: string) =>
    setPassos((prev) => prev.map((p, idx) => (idx === i ? value : p)));
  const addStep = () => setPassos((prev) => [...prev, '']);
  const removeStep = (i: number) => setPassos((prev) => prev.filter((_, idx) => idx !== i));
  const moveStep = (i: number, dir: -1 | 1) =>
    setPassos((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const importStepsFromText = (text: string) => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length) setPassos(lines);
  };

  /* ---------- salvar / baixar ---------- */
  const handleSaveMeta = () => {
    const meta: TutorialMeta = {
      id: Date.now().toString(),
      titulo: titulo.trim() || 'Tutorial sem título',
      passos: passos.filter((p) => p.trim()),
      tempos,
      duracaoSegundos: Math.round(elapsed),
      criadoEm: new Date().toISOString(),
    };
    onSaveTutorial(meta);
    setSavedNotice('Tutorial salvo no assistente ativo (título, roteiro e tempos). O arquivo de vídeo fica no seu computador — baixe o WebM para enviar aos clientes.');
  };

  const isRecording = status === 'recording' || status === 'paused';

  return (
    <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h4 style={{ fontSize: '0.92rem', color: '#fff', fontWeight: 900, margin: 0 }}>
          🎬 Gravador de Tutoriais em Vídeo
        </h4>
        <p style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '5px', lineHeight: 1.55 }}>
          Rode o seu software, escolha a janela dele no seletor do navegador e grave enquanto faz as ações.
          A legenda de cada passo é <strong style={{ color: '#F1F5F9' }}>queimada no vídeo</strong> (fica visível em
          qualquer player) e você ainda baixa as legendas separadas em .srt/.vtt — o .srt serve para gerar o áudio/narração depois num editor, junto com o roteiro .txt. O vídeo sai em{' '}
          <strong style={{ color: '#F1F5F9' }}>WebM</strong> — abre no Chrome, Edge, VLC e YouTube; para WhatsApp,
          converta para MP4 se precisar.
        </p>
      </div>

      {error && (
        <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: '8px', padding: '10px 14px', fontSize: '0.74rem', color: '#fca5a5', lineHeight: 1.5 }}>
          ⚠️ {error}
        </div>
      )}
      {savedNotice && (
        <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: '8px', padding: '10px 14px', fontSize: '0.74rem', color: '#6ee7b7', lineHeight: 1.5 }}>
          ✅ {savedNotice}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(260px, 1fr)', gap: '16px', alignItems: 'start' }}>
        {/* Prévia / gravação */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            style={{ width: '100%', aspectRatio: '16/9', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)', background: '#060C18' }}
          />
          <video ref={videoRef} muted playsInline style={{ display: 'none' }} />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {(status === 'idle' || status === 'done') && (
              <button className="btn btn-primary" onClick={handleSelectScreen}>
                <i className="fas fa-desktop"></i> Selecionar tela / janela
              </button>
            )}
            {status === 'preview' && (
              <>
                <button className="btn btn-danger" onClick={handleStartRecording}>
                  <i className="fas fa-circle"></i> Iniciar gravação
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    stopStreams();
                    setStatus('idle');
                  }}
                >
                  Cancelar seleção
                </button>
              </>
            )}
            {isRecording && (
              <>
                <button className="btn btn-secondary" onClick={handlePrevStep} disabled={currentStep === 0}>
                  <i className="fas fa-backward-step"></i> Passo anterior
                </button>
                <button className="btn btn-primary" onClick={handleNextStep}>
                  Próximo passo <i className="fas fa-forward-step"></i>
                </button>
                <button className="btn btn-secondary" onClick={handlePauseResume}>
                  <i className={`fas ${status === 'paused' ? 'fa-play' : 'fa-pause'}`}></i>{' '}
                  {status === 'paused' ? 'Retomar' : 'Pausar'}
                </button>
                <button className="btn btn-danger" onClick={handleStop}>
                  <i className="fas fa-stop"></i> Parar e gerar vídeo
                </button>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: status === 'paused' ? '#f59e0b' : '#ef4444' }}>
                  {status === 'paused' ? '⏸ Pausado' : '● Gravando'} {formatClock(elapsed)}
                </span>
              </>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.72rem', color: '#F1F5F9', cursor: 'pointer', marginLeft: 'auto' }}>
              <input type="checkbox" checked={useMic} onChange={(e) => setUseMic(e.target.checked)} disabled={isRecording} />
              🎙️ Gravar minha voz (microfone)
            </label>
          </div>
          <p style={{ fontSize: '0.66rem', color: '#94A3B8', lineHeight: 1.5, margin: 0 }}>
            Dica: deixe esta aba visível ao lado da janela do seu sistema (ou use dois monitores) para clicar em
            “Próximo passo”. Com o portal em foco, as setas <strong>← →</strong> também trocam o passo da legenda.
            Se você parar o compartilhamento pelo navegador, a gravação é encerrada e o vídeo é gerado.
          </p>

          {status === 'done' && videoUrl && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '14px' }}>
              <strong style={{ fontSize: '0.8rem', color: '#fff' }}>
                ✅ Vídeo pronto — {formatClock(elapsed)} de duração
              </strong>
              <video src={videoUrl} controls style={{ width: '100%', borderRadius: '8px', background: '#000' }} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  className="btn btn-success"
                  onClick={() => videoBlob && downloadBlob(videoBlob, `${slugify(titulo)}.webm`)}
                >
                  <i className="fas fa-download"></i> Baixar vídeo (.webm)
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => downloadBlob(new Blob([buildSrt(tempos)], { type: 'text/plain;charset=utf-8' }), `${slugify(titulo)}.srt`)}
                >
                  Legenda .srt (gerar áudio depois)
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => downloadBlob(new Blob([buildVtt(tempos)], { type: 'text/vtt;charset=utf-8' }), `${slugify(titulo)}.vtt`)}
                >
                  Legendas .vtt
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => downloadBlob(new Blob([buildNarrationTxt(titulo, tempos)], { type: 'text/plain;charset=utf-8' }), `${slugify(titulo)}-roteiro-narracao.txt`)}
                >
                  Roteiro de narração (.txt)
                </button>
                <button className="btn btn-primary" onClick={handleSaveMeta}>
                  <i className="fas fa-save"></i> Salvar tutorial no assistente
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Roteiro */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '14px' }}>
          <label style={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', letterSpacing: '0.05em' }}>
            TÍTULO DO TUTORIAL
          </label>
          <input style={inputStyle} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Como cadastrar um cliente" />

          <label style={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', letterSpacing: '0.05em', marginTop: '4px' }}>
            ROTEIRO — LEGENDA DE CADA PASSO
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '340px', overflowY: 'auto', paddingRight: '2px' }}>
            {passos.map((passo, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  gap: '6px',
                  alignItems: 'flex-start',
                  padding: '8px',
                  borderRadius: '8px',
                  border: `1px solid ${isRecording && i === currentStep ? '#2563EB' : 'rgba(255,255,255,0.07)'}`,
                  background: isRecording && i === currentStep ? 'rgba(37,99,235,0.12)' : 'rgba(255,255,255,0.015)',
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 900, color: '#7DD3FC', paddingTop: '9px', minWidth: '18px', textAlign: 'center' }}>
                  {i + 1}
                </span>
                <textarea
                  style={{ ...inputStyle, resize: 'vertical', minHeight: '38px', lineHeight: 1.4 }}
                  value={passo}
                  onChange={(e) => updateStep(i, e.target.value)}
                  placeholder={`Legenda do passo ${i + 1}...`}
                  rows={2}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <button style={smallBtn} onClick={() => moveStep(i, -1)} title="Subir passo">↑</button>
                  <button style={smallBtn} onClick={() => moveStep(i, 1)} title="Descer passo">↓</button>
                  <button style={{ ...smallBtn, color: '#fca5a5' }} onClick={() => removeStep(i)} title="Remover passo">✕</button>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" onClick={addStep}>
              <i className="fas fa-plus"></i> Adicionar passo
            </button>
            <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
              <i className="fas fa-file-import"></i> Importar roteiro (.txt)
              <input
                type="file"
                accept=".txt,.md"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then(importStepsFromText).catch(() => setError('Não foi possível ler o arquivo de roteiro.'));
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <p style={{ fontSize: '0.64rem', color: '#94A3B8', lineHeight: 1.5, margin: 0 }}>
            Um passo por linha no arquivo .txt. Durante a gravação, avance os passos conforme executa cada ação no
            seu sistema — o tempo de cada legenda é registrado automaticamente.
          </p>
        </div>
      </div>

      {/* Tutoriais salvos */}
      {tutoriais.length > 0 && (
        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '14px' }}>
          <strong style={{ fontSize: '0.8rem', color: '#fff' }}>📼 Tutoriais salvos neste assistente ({tutoriais.length})</strong>
          <p style={{ fontSize: '0.66rem', color: '#94A3B8', margin: '4px 0 10px' }}>
            Aqui ficam título, roteiro e tempos (o arquivo de vídeo fica no seu computador). Carregue um roteiro para
            regravar ou baixe as legendas de novo.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {tutoriais.map((t) => (
              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '9px 12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.07)', background: 'rgba(255,255,255,0.015)' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fff' }}>{t.titulo}</div>
                  <div style={{ fontSize: '0.66rem', color: '#94A3B8' }}>
                    {t.passos.length} passos • {formatClock(t.duracaoSegundos)} •{' '}
                    {new Date(t.criadoEm).toLocaleString('pt-BR')}
                  </div>
                </div>
                <button
                  style={smallBtn}
                  onClick={() => {
                    setTitulo(t.titulo);
                    setPassos(t.passos.length ? t.passos : ['']);
                    setCurrentStep(0);
                  }}
                >
                  Carregar roteiro
                </button>
                <button
                  style={smallBtn}
                  onClick={() => downloadBlob(new Blob([buildSrt(t.tempos)], { type: 'text/plain;charset=utf-8' }), `${slugify(t.titulo)}.srt`)}
                >
                  .srt
                </button>
                <button
                  style={smallBtn}
                  onClick={() => downloadBlob(new Blob([buildVtt(t.tempos)], { type: 'text/vtt;charset=utf-8' }), `${slugify(t.titulo)}.vtt`)}
                >
                  .vtt
                </button>
                <button
                  style={smallBtn}
                  title="Roteiro de narração para gerar o áudio depois (use com o .srt)"
                  onClick={() => downloadBlob(new Blob([buildNarrationTxt(t.titulo, t.tempos)], { type: 'text/plain;charset=utf-8' }), `${slugify(t.titulo)}-roteiro-narracao.txt`)}
                >
                  roteiro .txt
                </button>
                <button style={{ ...smallBtn, color: '#fca5a5' }} onClick={() => onDeleteTutorial(t.id)}>
                  Excluir
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
