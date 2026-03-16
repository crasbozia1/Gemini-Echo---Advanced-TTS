
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { VoiceName, VoiceOption, AudioItem, LanguageCode, LanguageOption } from './types';
import { VOICE_OPTIONS, SAMPLE_TEXTS, LANGUAGES } from './constants';
import { generateTTS } from './services/geminiTTS';
import { audioBufferToWavBlob } from './services/audioUtils';
import Visualizer from './components/Visualizer';

const App: React.FC = () => {
  const [text, setText] = useState<string>('');
  const [selectedVoice, setSelectedVoice] = useState<VoiceOption>(VOICE_OPTIONS[0]);
  const [selectedLang, setSelectedLang] = useState<LanguageCode>('en');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [history, setHistory] = useState<AudioItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  
  // Filters
  const [genderFilter, setGenderFilter] = useState<'All' | 'Male' | 'Female'>('All');
  const [styleFilter, setStyleFilter] = useState<string>('All');
  const [langSearch, setLangSearch] = useState<string>('');
  const [isLangPickerOpen, setIsLangPickerOpen] = useState<boolean>(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const currentLangOption = useMemo(() => 
    LANGUAGES.find(l => l.code === selectedLang) || LANGUAGES[0],
    [selectedLang]
  );

  const filteredVoices = useMemo(() => {
    return VOICE_OPTIONS.filter(v => {
      const matchGender = genderFilter === 'All' || v.gender === genderFilter;
      const matchStyle = styleFilter === 'All' || v.style === styleFilter;
      return matchGender && matchStyle;
    });
  }, [genderFilter, styleFilter]);

  const filteredLanguages = useMemo(() => {
    if (!langSearch) return LANGUAGES;
    const search = langSearch.toLowerCase();
    return LANGUAGES.filter(l => 
      l.label.toLowerCase().includes(search) || 
      l.code.toLowerCase().includes(search)
    );
  }, [langSearch]);

  const getAudioContext = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      analyserRef.current = audioContextRef.current.createAnalyser();
      analyserRef.current.fftSize = 256;
      analyserRef.current.connect(audioContextRef.current.destination);
    }
    return audioContextRef.current;
  };

  const handleGenerate = async () => {
    if (!text.trim()) {
      setError("Please enter some text first.");
      return;
    }

    setIsGenerating(true);
    setError(null);
    
    try {
      const ctx = getAudioContext();
      const buffer = await generateTTS(text, selectedVoice.id, selectedLang, ctx);
      
      const newItem: AudioItem = {
        id: crypto.randomUUID(),
        text: text.slice(0, 50) + (text.length > 50 ? '...' : ''),
        voice: selectedVoice.id,
        language: selectedLang,
        timestamp: Date.now(),
        buffer
      };

      setHistory(prev => [newItem, ...prev].slice(0, 15));
      playBuffer(buffer);
    } catch (err: any) {
      setError(err.message || "Failed to generate speech.");
    } finally {
      setIsGenerating(false);
    }
  };

  const playBuffer = (buffer: AudioBuffer) => {
    const ctx = getAudioContext();
    if (sourceNodeRef.current) {
      try { sourceNodeRef.current.stop(); } catch(e) {}
      sourceNodeRef.current.disconnect();
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(analyserRef.current!);
    source.onended = () => setIsPlaying(false);
    source.start(0);
    sourceNodeRef.current = source;
    setIsPlaying(true);
  };

  const stopPlayback = () => {
    if (sourceNodeRef.current) {
      try { sourceNodeRef.current.stop(); } catch(e) {}
      setIsPlaying(false);
    }
  };

  const handleDownload = (item: AudioItem) => {
    const blob = audioBufferToWavBlob(item.buffer);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gemini-echo-${item.id.slice(0,8)}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = (id: string) => {
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  return (
    <div className="min-h-screen text-slate-100 flex flex-col relative overflow-x-hidden">
      {/* Searchable Language Modal */}
      {isLangPickerOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={() => setIsLangPickerOpen(false)} />
          <div className="relative glass-morphism w-full max-w-2xl max-h-[80vh] rounded-3xl overflow-hidden flex flex-col shadow-2xl">
            <div className="p-6 border-b border-slate-700 bg-slate-800/50">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold">Select Language</h3>
                <button onClick={() => setIsLangPickerOpen(false)} className="text-slate-400 hover:text-white transition-colors">
                  <i className="fa-solid fa-xmark text-xl"></i>
                </button>
              </div>
              <div className="relative">
                <i className="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"></i>
                <input 
                  type="text" 
                  placeholder="Search 100+ languages..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl py-3 pl-12 pr-4 focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 md:grid-cols-3 gap-2">
              {filteredLanguages.map(lang => (
                <button
                  key={lang.code}
                  onClick={() => {
                    setSelectedLang(lang.code);
                    setIsLangPickerOpen(false);
                    setText('');
                  }}
                  className={`flex items-center space-x-3 p-3 rounded-xl transition-all ${
                    selectedLang === lang.code ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <span className="text-xl">{lang.flag}</span>
                  <span className="text-sm font-medium truncate">{lang.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="py-6 px-8 flex justify-between items-center glass-morphism sticky top-0 z-50">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center shadow-lg shadow-blue-500/20">
            <i className="fa-solid fa-waveform text-xl text-white"></i>
          </div>
          <div>
            <h1 className="text-xl font-bold gradient-text">Gemini Echo</h1>
            <p className="text-xs text-slate-400 font-medium">Multilingual TTS Studio</p>
          </div>
        </div>
        <button 
          onClick={() => setIsLangPickerOpen(true)}
          className="flex items-center space-x-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 rounded-xl transition-all shadow-lg group"
        >
          <span className="text-lg">{currentLangOption.flag}</span>
          <span className="font-semibold text-slate-200">{currentLangOption.label}</span>
          <i className="fa-solid fa-chevron-down text-[10px] text-slate-500 group-hover:text-blue-400 transition-colors"></i>
        </button>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Side: Input & Workspace */}
        <div className="lg:col-span-8 space-y-6">
          <div className="glass-morphism rounded-3xl p-6 md:p-8 space-y-6 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
                <label className="text-sm font-bold text-slate-300 uppercase tracking-widest">Workspace</label>
              </div>
              <span className="text-xs font-mono text-slate-500">{text.length} / 5000</span>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Enter text in ${currentLangOption.label}...`}
              dir={currentLangOption.dir}
              className={`w-full h-56 bg-slate-900/50 rounded-2xl p-6 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all border border-slate-700/50 resize-none text-xl leading-relaxed ${
                currentLangOption.dir === 'rtl' ? 'font-serif' : 'font-sans'
              }`}
            />
            
            <div className="flex flex-wrap gap-2">
              {(SAMPLE_TEXTS[selectedLang] || SAMPLE_TEXTS['en']).map((sample, idx) => (
                <button
                  key={idx}
                  onClick={() => setText(sample)}
                  className="text-xs bg-slate-800/80 hover:bg-blue-600/20 hover:text-blue-400 text-slate-400 px-4 py-2 rounded-full border border-slate-700 transition-all"
                >
                  {sample.slice(0, 40)}...
                </button>
              ))}
            </div>

            <div className="space-y-6">
              <Visualizer analyser={analyserRef.current} isPlaying={isPlaying} />
              
              <div className="flex flex-col md:flex-row items-center gap-4">
                {error && (
                  <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs px-4 py-2 rounded-lg flex items-center gap-2">
                    <i className="fa-solid fa-triangle-exclamation"></i>
                    {error}
                  </div>
                )}
                <div className="flex-1" />
                <button
                  onClick={isPlaying ? stopPlayback : handleGenerate}
                  disabled={isGenerating}
                  className={`w-full md:w-auto flex items-center justify-center space-x-3 px-10 py-4 rounded-2xl font-black transition-all shadow-xl group ${
                    isGenerating 
                      ? 'bg-slate-800 text-slate-600 cursor-not-allowed' 
                      : isPlaying
                      ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-500/20'
                      : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/20 transform hover:-translate-y-1'
                  }`}
                >
                  {isGenerating ? (
                    <>
                      <i className="fa-solid fa-spinner-third fa-spin text-xl"></i>
                      <span>Synthesizing...</span>
                    </>
                  ) : isPlaying ? (
                    <>
                      <i className="fa-solid fa-stop-circle text-xl"></i>
                      <span>Stop Voice</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-sparkles text-xl group-hover:rotate-12 transition-transform"></i>
                      <span>Speak Now</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* History */}
          <div className="glass-morphism rounded-3xl p-6">
            <h3 className="text-lg font-bold mb-6 flex items-center space-x-3">
              <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center">
                <i className="fa-solid fa-history text-blue-400 text-sm"></i>
              </div>
              <span>Generated History</span>
            </h3>
            <div className="grid gap-3">
              {history.length === 0 ? (
                <div className="text-center py-12 text-slate-500 border-2 border-dashed border-slate-800 rounded-2xl">
                  Generated audio will appear here for review and download.
                </div>
              ) : (
                history.map((item) => (
                  <div key={item.id} className="group flex flex-col md:flex-row md:items-center justify-between p-4 bg-slate-900/30 rounded-2xl border border-slate-800 hover:border-blue-500/30 transition-all hover:bg-slate-800/40 gap-4">
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm text-slate-300 truncate font-medium ${LANGUAGES.find(l => l.code === item.language)?.dir === 'rtl' ? 'text-right' : 'text-left'}`} dir={LANGUAGES.find(l => l.code === item.language)?.dir}>
                        "{item.text}"
                      </p>
                      <div className="flex items-center space-x-4 mt-2 text-[10px] uppercase font-black tracking-tighter text-slate-500">
                        <span className="text-blue-500/80">{LANGUAGES.find(l => l.code === item.language)?.label}</span>
                        <span className="w-1 h-1 bg-slate-700 rounded-full"></span>
                        <span>{item.voice}</span>
                        <span className="w-1 h-1 bg-slate-700 rounded-full"></span>
                        <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
                      </div>
                    </div>
                    
                    <div className="flex items-center justify-end space-x-2 shrink-0">
                      <button
                        onClick={() => playBuffer(item.buffer)}
                        title="Play"
                        className="w-10 h-10 rounded-xl bg-blue-600/10 hover:bg-blue-600 text-blue-500 hover:text-white flex items-center justify-center transition-all shadow-lg"
                      >
                        <i className="fa-solid fa-play ml-0.5"></i>
                      </button>
                      
                      <button
                        onClick={() => handleDownload(item)}
                        title="Download WAV"
                        className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-emerald-600 text-slate-400 hover:text-white flex items-center justify-center transition-all shadow-lg"
                      >
                        <i className="fa-solid fa-download"></i>
                      </button>
                      
                      <button
                        onClick={() => handleDelete(item.id)}
                        title="Delete"
                        className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-red-600 text-slate-500 hover:text-white flex items-center justify-center transition-all shadow-lg"
                      >
                        <i className="fa-solid fa-trash-can"></i>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Advanced Voice Controls */}
        <div className="lg:col-span-4 space-y-6">
          <div className="glass-morphism rounded-3xl p-6 sticky top-28 h-fit shadow-2xl">
            <div className="mb-8">
              <h3 className="text-xl font-black mb-1">Voice Palette</h3>
              <p className="text-xs text-slate-500 font-bold uppercase tracking-widest">Select your character</p>
            </div>

            {/* Filters */}
            <div className="space-y-6 mb-8">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Gender</label>
                <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
                  {['All', 'Male', 'Female'].map(g => (
                    <button
                      key={g}
                      onClick={() => setGenderFilter(g as any)}
                      className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                        genderFilter === g ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Style</label>
                <select 
                  value={styleFilter}
                  onChange={(e) => setStyleFilter(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 text-xs font-bold py-3 px-4 rounded-xl text-slate-300 outline-none focus:ring-2 focus:ring-blue-500/50 transition-all appearance-none cursor-pointer"
                  style={{backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' fill=\'none\' viewBox=\'0 0 24 24\' stroke=\'%2364748b\'%3E%3Cpath stroke-linecap=\'round\' stroke-linejoin=\'round\' stroke-width=\'2\' d=\'M19 9l-7 7-7-7\'/%3E%3C/svg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 1rem center', backgroundSize: '1rem'}}
                >
                  <option value="All">All Styles</option>
                  <option value="Cheerful">Cheerful</option>
                  <option value="Dynamic">Dynamic</option>
                  <option value="Narrative">Narrative</option>
                  <option value="Professional">Professional</option>
                  <option value="Conversational">Conversational</option>
                </select>
              </div>
            </div>

            {/* Voice Gallery */}
            <div className="space-y-3">
              {filteredVoices.map((voice) => (
                <button
                  key={voice.id}
                  onClick={() => setSelectedVoice(voice)}
                  className={`w-full p-4 rounded-2xl border transition-all text-left flex items-center space-x-4 relative group ${
                    selectedVoice.id === voice.id
                      ? 'bg-blue-600/10 border-blue-500/50 shadow-inner'
                      : 'bg-slate-900/40 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-transform group-active:scale-95 ${
                    selectedVoice.id === voice.id ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'bg-slate-800 text-slate-500'
                  }`}>
                    <i className={`fa-solid ${voice.gender === 'Male' ? 'fa-user-tie' : 'fa-user-hair'} text-lg`}></i>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className={`font-black text-sm tracking-tight ${selectedVoice.id === voice.id ? 'text-blue-400' : 'text-slate-200'}`}>
                        {voice.name}
                      </span>
                      {selectedVoice.id === voice.id && (
                        <div className="flex space-x-0.5">
                          {[1,2,3].map(i => <div key={i} className="w-1 h-3 bg-blue-500 rounded-full animate-pulse" style={{animationDelay: `${i*0.2}s`}}></div>)}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-[9px] bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded font-black tracking-tighter uppercase">
                        {voice.style}
                      </span>
                      <p className="text-[10px] text-slate-500 truncate font-medium">{voice.description}</p>
                    </div>
                  </div>
                </button>
              ))}
              {filteredVoices.length === 0 && (
                <div className="text-center py-8 text-slate-600 text-xs font-bold uppercase tracking-widest">
                  No matching voices
                </div>
              )}
            </div>

            <div className="mt-10 pt-6 border-t border-slate-800">
              <div className="bg-blue-500/5 rounded-2xl p-4 border border-blue-500/10">
                <div className="flex items-center space-x-2 mb-2">
                  <i className="fa-solid fa-shield-check text-blue-500 text-xs"></i>
                  <span className="text-[10px] font-black uppercase tracking-widest text-blue-400">Neural Engine</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed font-medium">
                  Optimized for Gemini 2.5 Flash with sub-500ms latency for all 100+ supported languages.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-12 px-8 border-t border-slate-900 bg-slate-950/50 mt-20">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center text-slate-600 text-xs font-bold uppercase tracking-[0.2em]">
          <div className="flex items-center space-x-4 mb-4 md:mb-0">
            <span className="text-blue-500 hover:text-blue-400 transition-colors cursor-pointer">Privacy</span>
            <span className="w-1 h-1 bg-slate-800 rounded-full"></span>
            <span className="text-blue-500 hover:text-blue-400 transition-colors cursor-pointer">Terms</span>
          </div>
          <p>© 2024 Gemini Echo • Global Voice Access</p>
        </div>
      </footer>
    </div>
  );
};

export default App;
