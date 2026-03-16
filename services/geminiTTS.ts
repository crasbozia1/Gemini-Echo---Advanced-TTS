
import { GoogleGenAI, Modality } from "@google/genai";
import { VoiceName, LanguageCode } from "../types";
import { decode, decodeAudioData } from "./audioUtils";
import { LANGUAGES } from "../constants";

const API_KEY = process.env.API_KEY || "";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Generates speech from text using the Gemini TTS model.
 * Handles retries for 500/INTERNAL errors and provides specific feedback for safety/other blocks.
 */
export const generateTTS = async (
  text: string, 
  voice: VoiceName,
  language: LanguageCode,
  audioContext: AudioContext,
  retries: number = 3
): Promise<AudioBuffer> => {
  if (!API_KEY) {
    throw new Error("Gemini API key is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey: API_KEY });
  
  // Find the descriptive label for the language code
  const langObj = LANGUAGES.find(l => l.code === language);
  const languageLabel = langObj ? langObj.label : 'English';
  
  /**
   * We vary the prompt slightly on each retry if we hit an 'OTHER' finish reason.
   * Sometimes the model blocks a specific instruction pattern but works with another.
   */
  const promptVariants = [
    `Please speak the following text clearly in ${languageLabel}: "${text.trim()}"`,
    `Narrate this in ${languageLabel}: ${text.trim()}`,
    `Say the following in ${languageLabel}: ${text.trim()}`,
    `Text to speech in ${languageLabel}: ${text.trim()}`
  ];

  const currentPrompt = promptVariants[Math.max(0, 3 - retries)] || promptVariants[0];
  
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: currentPrompt }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    });

    const candidate = response.candidates?.[0];
    
    if (candidate?.finishReason === 'SAFETY') {
      throw new Error("The content was flagged by safety filters and cannot be converted to speech.");
    }
    
    if (candidate?.finishReason === 'OTHER') {
      if (retries > 0) {
        // Log for debugging and retry with a different prompt variant
        console.warn(`Encountered 'OTHER' finish reason. Retrying with variant... (${retries} left)`);
        await sleep(800);
        return generateTTS(text, voice, language, audioContext, retries - 1);
      }
      throw new Error("The AI model is having trouble processing this specific text. Try making it shorter or using a different voice.");
    }

    if (!candidate || !candidate.content || !candidate.content.parts) {
      const reason = candidate?.finishReason || "No Content";
      throw new Error(`TTS service failed. (Reason: ${reason})`);
    }

    let base64Audio: string | undefined;
    for (const part of candidate.content.parts) {
      if (part.inlineData && part.inlineData.data) {
        base64Audio = part.inlineData.data;
        break;
      }
    }
    
    if (!base64Audio) {
      // If no audio but we have text, maybe it's an error message from the model
      const textPart = candidate.content.parts.find(p => p.text)?.text;
      if (textPart) {
        throw new Error(`The model returned text instead of audio: ${textPart}`);
      }
      throw new Error("The AI responded successfully but no audio data was generated.");
    }

    const audioBytes = decode(base64Audio);
    return await decodeAudioData(audioBytes, audioContext, 24000, 1);
    
  } catch (error: any) {
    const errorMsg = error?.message || "";
    const isTransient = 
      errorMsg.includes('500') || 
      errorMsg.includes('INTERNAL') || 
      errorMsg.includes('429') ||
      errorMsg.includes('OTHER');

    if (retries > 0 && isTransient) {
      const backoff = (4 - retries) * 1000;
      await sleep(backoff);
      return generateTTS(text, voice, language, audioContext, retries - 1);
    }

    console.error("Critical TTS Error:", error);
    
    if (error instanceof Error) {
      if (errorMsg.includes('429')) {
        throw new Error("Rate limit exceeded. Please wait a moment before trying again.");
      }
      if (errorMsg.includes('API key not found')) {
        throw new Error("Invalid or missing API key. Please check your configuration.");
      }
      throw error;
    }
    
    throw new Error("An unexpected error occurred during speech synthesis.");
  }
};
