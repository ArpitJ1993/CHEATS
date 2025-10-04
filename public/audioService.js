// Audio Service for Electron Main Process
// This file handles streaming audio recording and real-time transcription

// Load environment variables
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const os = require('os');
const OpenAI = require('openai');
const { Blob, File } = require('node:buffer');

class AudioService {
  constructor() {
    this.recordingProcess = null;
    this.isRecording = false;
    this.audioBuffer = [];
    this.bufferSize = 0;
    this.maxBufferSize = 25 * 1024 * 1024; // 25MB max (OpenAI limit)
    
    // Initialize OpenAI client
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY || process.env.REACT_APP_OPENAI_API_KEY
    });
  }

  // Start streaming audio recording
  async startRecording() {
    try {
      console.log('Starting streaming audio recording...');

      // Reset buffer
      this.audioBuffer = [];
      this.bufferSize = 0;

      // Use system audio recording tool
      const platform = os.platform();
      let command, args;

      if (platform === 'darwin') {
        // macOS - use sox/rec
        command = 'rec';
        args = ['-t', 'wav', '-r', '16000', '-c', '1', '-']; // 16kHz, mono, WAV format
      } else if (platform === 'linux') {
        // Linux - use arecord
        command = 'arecord';
        args = ['-f', 'S16_LE', '-r', '16000', '-c', '1', '-']; // 16-bit signed little endian
      } else {
        // Windows - PowerShell fallback
        command = 'powershell';
        args = ['-Command', 'Get-WmiObject -Class Win32_SoundDevice | Select-Object Name'];
      }

      this.recordingProcess = spawn(command, args);

      this.recordingProcess.stdout.on('data', (chunk) => {
        if (this.bufferSize + chunk.length <= this.maxBufferSize) {
          this.audioBuffer.push(chunk);
          this.bufferSize += chunk.length;
        } else {
          console.warn('Audio buffer size limit reached, stopping recording');
          this.stopRecording();
        }
      });

      this.recordingProcess.stderr.on('data', (data) => {
        console.log('Audio recording stderr:', data.toString());
      });

      this.recordingProcess.on('error', (error) => {
        console.error('Recording process error:', error);
        this.isRecording = false;
      });

      this.recordingProcess.on('exit', (code) => {
        console.log('Audio recording process exited with code:', code);
        if (this.isRecording) {
          this.isRecording = false;
        }
      });

      await new Promise(resolve => setTimeout(resolve, 500));

      this.isRecording = true;
      console.log('Streaming audio recording started successfully');
      return { success: true, message: 'Recording started' };

    } catch (error) {
      console.error('Failed to start recording:', error);
      return { success: false, error: error.message };
    }
  }

  // Stop recording and transcribe audio from memory
  async stopRecording() {
    try {
      if (!this.recordingProcess || !this.isRecording) {
        throw new Error('No active recording session');
      }

      console.log('Stopping recording...');

      // Kill the recording process
      this.recordingProcess.kill('SIGTERM');

      await new Promise(resolve => setTimeout(resolve, 1000));

      this.recordingProcess = null;
      this.isRecording = false;

      // Check if we have audio data
      if (this.audioBuffer.length === 0) {
        throw new Error('No audio data recorded');
      }

      console.log('Audio buffer size:', this.bufferSize, 'bytes');

      // Transcribe audio directly from memory
      console.log('Starting transcription from memory...');
      const transcriptionResult = await this.transcribeAudioFromBuffer();
      
      // Clear the buffer after transcription
      this.audioBuffer = [];
      this.bufferSize = 0;

      return {
        success: true,
        message: 'Recording completed successfully',
        transcription: transcriptionResult
      };

    } catch (error) {
      console.error('Failed to stop recording:', error);

      // Clear buffer on error
      this.audioBuffer = [];
      this.bufferSize = 0;
      this.isRecording = false;
      
      return { success: false, error: error.message };
    }
  }

  // Cancel recording
  async cancelRecording() {
    try {
      if (this.recordingProcess) {
        this.recordingProcess.kill('SIGTERM');
        this.recordingProcess = null;
      }

      // Clear buffer
      this.audioBuffer = [];
      this.bufferSize = 0;
      this.isRecording = false;

      console.log('Recording cancelled');
      return { success: true, message: 'Recording cancelled' };

    } catch (error) {
      console.error('Failed to cancel recording:', error);
      return { success: false, error: error.message };
    }
  }

  // Get current status
  getStatus() {
    return {
      isRecording: this.isRecording,
      bufferSize: this.bufferSize,
      platform: process.platform
    };
  }

  // Transcribe audio from memory buffer using OpenAI Whisper API
  async transcribeAudioFromBuffer() {
    try {
      console.log('Starting OpenAI transcription from memory buffer...');
      
      // Check if we have audio data
      if (this.audioBuffer.length === 0) {
        throw new Error('No audio data in buffer');
      }

      // Check if OpenAI API key is available
      if (!process.env.OPENAI_API_KEY && !process.env.REACT_APP_OPENAI_API_KEY) {
        throw new Error('OpenAI API key not found. Please set OPENAI_API_KEY or REACT_APP_OPENAI_API_KEY environment variable.');
      }

      // Combine all audio chunks into a single buffer
      const audioData = Buffer.concat(this.audioBuffer);
      console.log('Audio data size:', audioData.length, 'bytes');

      // Create a Blob from the audio data
      const audioBlob = new Blob([audioData], { type: 'audio/wav' });
      
      // Create a File object from the Blob (required by OpenAI API)
      const audioFile = new File([audioBlob], 'audio.wav', { type: 'audio/wav' });
      
      // Call OpenAI Whisper API
      const transcription = await this.openai.audio.transcriptions.create({
        file: audioFile,
        model: "whisper-1",
        response_format: "verbose_json",
        language: "en" // You can make this configurable
      });

      console.log('OpenAI transcription completed:', transcription.text);
      
      return {
        success: true,
        text: transcription.text,
        confidence: transcription.segments ? 
          transcription.segments.reduce((acc, seg) => acc + seg.avg_logprob, 0) / transcription.segments.length : 
          0.9, // Default confidence if segments not available
        duration: transcription.duration || (audioData.length / 32000) // Use OpenAI duration or estimate
      };

    } catch (error) {
      console.error('OpenAI transcription failed:', error);
      
      // Return a more helpful error message
      let errorMessage = error.message;
      if (error.code === 'insufficient_quota') {
        errorMessage = 'OpenAI API quota exceeded. Please check your billing.';
      } else if (error.code === 'invalid_api_key') {
        errorMessage = 'Invalid OpenAI API key. Please check your API key.';
      } else if (error.message.includes('audio')) {
        errorMessage = 'Audio format not supported. Please ensure the audio is in a supported format.';
      }
      
      return {
        success: false,
        error: errorMessage
      };
    }
  }

  // Cleanup resources
  cleanup() {
    if (this.recordingProcess) {
      this.recordingProcess.stop();
      this.recordingProcess = null;
    }

    // Clear buffer
    this.audioBuffer = [];
    this.bufferSize = 0;
    this.isRecording = false;
    
    console.log('Audio service cleaned up');
  }
}

// Export singleton instance
module.exports = new AudioService();