import { useState, useEffect, useRef, useMemo } from "react";
import NayaAvatar, { AvatarState } from "@/components/NayaAvatar";
import ChatBox from "@/components/ChatBox";
import VoiceControl from "@/components/VoiceControl";
import { useNayaChat } from "@/hooks/useNayaChat";
import { Button } from "@/components/ui/button";
import { RotateCcw, Volume2, VolumeX, Sparkles } from "lucide-react";

const Index = () => {
  const [avatarState, setAvatarState] = useState<AvatarState>("idle");
  const [hasStarted, setHasStarted] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const {
    messages,
    isLoading,
    isListening,
    isSpeaking,
    sendMessage,
    startConversation,
    stopConversation,
    clearMessages,
    setVoiceMuted
  } = useNayaChat();

  const bulbs = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => ({
        size: Math.random() * 100 + 50,
        top: Math.random() * 100,
        left: Math.random() * 100,
        delay: i * 1.2,
      })),
    []
  );

  const particles = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        size: Math.random() * 4 + 2,
        top: Math.random() * 100,
        left: Math.random() * 100,
        delay: i * 0.8,
      })),
    []
  );

  // Update avatar state based on speaking/listening/processing
  useEffect(() => {
    if (isSpeaking || isLoading) {
      setAvatarState("talking");
    } else if (isListening) {
      setAvatarState("listening");
    } else {
      setAvatarState("idle");
    }
  }, [isSpeaking, isListening, isLoading]);

  const handleStart = () => {
    setHasStarted(true);
    if (audioRef.current) {
      audioRef.current.play().catch(err => console.log("Autoplay blocked:", err));
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    if (audioRef.current) {
      audioRef.current.muted = nextMuted;
    }
    setVoiceMuted(nextMuted);
    setIsMuted(nextMuted);
  };

  const handleListeningChange = (active: boolean) => {
    if (active) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      startConversation();
    } else {
      stopConversation();
    }
  };

  const handleSendMessage = async (text: string) => {
    try {
      await sendMessage(text);
    } catch (error) {
      console.error("Error sending message:", error);
    }
  };

  const handleClearChat = () => {
    stopConversation();
    clearMessages();
    setAvatarState("idle");
  };

  return (
    <div className="relative h-[100dvh] flex flex-col bg-background text-foreground overflow-hidden selection:bg-primary/20">
      <audio ref={audioRef} src="/opening_sidoarjo.mp3" />

      {/* Dynamic Background with Light Bulbs */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] rounded-full bg-primary/5 blur-[120px] animate-pulse" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] rounded-full bg-accent/5 blur-[120px] animate-pulse" style={{ animationDelay: '3s' }} />

        {/* Light Bulbs / Glowing Orbs */}
        {bulbs.map((bulb, i) => (
          <div
            key={`bulb-${i}`}
            className="absolute rounded-full bg-primary animate-[bulb-glow_6s_infinite] shadow-[0_0_50px_rgba(20,184,166,0.3)]"
            style={{
              width: `${bulb.size}px`,
              height: `${bulb.size}px`,
              top: `${bulb.top}%`,
              left: `${bulb.left}%`,
              animationDelay: `${bulb.delay}s`,
              opacity: 0.1
            }}
          />
        ))}

        {/* Elegant Particles */}
        {particles.map((particle, i) => (
          <div
            key={`particle-${i}`}
            className="absolute rounded-full bg-white animate-[float-particle_10s_infinite]"
            style={{
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              top: `${particle.top}%`,
              left: `${particle.left}%`,
              animationDelay: `${particle.delay}s`,
              opacity: 0.1,
              filter: 'blur(1px)'
            }}
          />
        ))}
      </div>

      {/* Start Overlay */}
      {!hasStarted && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-xl transition-all duration-1000">
          <div className="max-w-md w-full p-6 sm:p-10 rounded-[2rem] sm:rounded-[2.5rem] bg-card/60 border border-white/20 shadow-[0_32px_128px_rgba(0,0,0,0.5)] text-center space-y-6 sm:space-y-8 animate-in fade-in zoom-in-95 slide-in-from-bottom-10 duration-1000">
            <div className="relative mx-auto w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center text-primary-foreground shadow-2xl rotate-3 hover:rotate-0 transition-transform duration-500">
              <Sparkles className="w-10 h-10 sm:w-12 sm:h-12" />
              <div className="absolute -inset-2 rounded-3xl bg-primary/20 blur-xl animate-pulse -z-10" />
            </div>

            <div className="space-y-3 sm:space-y-4">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tighter text-gradient pb-1">Halo Sidoarjo!</h2>
              <p className="text-muted-foreground text-base sm:text-lg leading-relaxed">
                Siap menjelajahi keindahan Sidoarjo bersama <span className="text-foreground font-semibold">AISA</span>?
              </p>
            </div>

            <Button
              size="lg"
              onClick={handleStart}
              className="group relative w-full h-14 sm:h-16 rounded-2xl text-lg sm:text-xl font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-[0_20px_40px_-12px_rgba(20,184,166,0.3)] hover:shadow-[0_20px_40px_-12px_rgba(20,184,166,0.5)] transition-all duration-300 active:scale-[0.98] overflow-hidden"
            >
              <span className="relative z-10">Mulai Petualangan</span>
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
            </Button>

            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/50 font-bold">
              Powered by Advanced AI Technology
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className={`relative flex-none border-b border-white/10 bg-background/40 backdrop-blur-2xl z-50 transition-all duration-500 ${!hasStarted ? 'opacity-0 -translate-y-4' : 'opacity-100 translate-y-0'}`}>
        <div className="container mx-auto flex h-14 sm:h-16 items-center justify-between px-3 sm:px-4">
          <div className="flex items-center gap-2.5 sm:gap-3 group cursor-pointer min-w-0">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/80 shadow-lg group-hover:scale-110 transition-transform">
              <span className="text-base sm:text-lg font-bold text-primary-foreground">A</span>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground group-hover:text-primary transition-colors leading-tight">AISA</h1>
              <p className="text-[9px] sm:text-[10px] uppercase tracking-wider sm:tracking-widest text-muted-foreground font-semibold truncate">DPC HPI Sidoarjo Tourism Agent</p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleMute}
              className="h-9 w-9 rounded-full hover:bg-white/10"
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearChat}
              className="h-9 px-2.5 sm:px-4 rounded-xl text-muted-foreground hover:text-foreground hover:bg-white/10 border border-transparent hover:border-white/10 transition-all"
            >
              <RotateCcw className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Mulai Ulang</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={`relative flex-1 flex flex-col md:flex-row container mx-auto px-2.5 sm:px-4 gap-2 sm:gap-4 md:gap-8 overflow-hidden z-10 transition-all duration-1000 delay-300 ${!hasStarted ? 'opacity-0' : 'opacity-100'}`}>
        {/* Avatar Section */}
        <div className="flex-none md:flex-1 flex flex-col items-center justify-center pt-2 pb-1 md:py-0">
          <NayaAvatar state={avatarState} />
        </div>

        {/* Chat Section */}
        <div className="flex-1 md:flex-[1.2] flex flex-col min-h-0 mb-2 sm:mb-4 md:my-8 rounded-2xl sm:rounded-[2rem] border border-white/10 bg-card/30 backdrop-blur-xl shadow-2xl overflow-hidden transition-all duration-500 hover:border-white/20">
          <div className="flex-1 overflow-hidden">
            <ChatBox messages={messages} isLoading={isLoading} />
          </div>

          {/* Voice & Text Control */}
          <div className="flex-none border-t border-white/5 bg-white/5 backdrop-blur-md p-2.5 sm:p-4 md:p-6 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            <VoiceControl
              onSendMessage={handleSendMessage}
              onListeningChange={handleListeningChange}
              isProcessing={isLoading}
              externalIsListening={isListening}
              isMuted={isMuted}
              onToggleMute={toggleMute}
            />
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className={`relative hidden sm:block flex-none pb-3 text-center transition-all duration-1000 delay-500 ${!hasStarted ? 'opacity-0' : 'opacity-100'}`}>
        <p className="text-[10px] text-muted-foreground font-medium flex items-center justify-center gap-1.5 opacity-60">
          <span>&copy; 2025</span>
          <span className="w-1 h-1 rounded-full bg-muted-foreground/30" />
          <span>Crafted by Hoed with precision for Sidoarjo Tourism</span>
        </p>
      </footer>
    </div>
  );
};

export default Index;


