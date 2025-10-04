import React, { useState, useEffect, useCallback } from 'react';
import styled from '@emotion/styled';
import { Button } from '../core-components/Button';

const AudioContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-sm);
`;

const RecordingStatus = styled.div<{ isRecording: boolean }>`
  display: flex;
  align-items: center;
  gap: var(--spacing-xs);
  padding: var(--spacing-xs) var(--spacing-sm);
  border-radius: var(--border-radius);
  background-color: ${props => props.isRecording ? 'var(--color-error-light)' : 'var(--color-background-light)'};
  color: ${props => props.isRecording ? 'var(--color-error)' : 'var(--color-text)'};
  font-size: 0.875rem;
  transition: all 0.2s ease;
`;

const RecordingIndicator = styled.div<{ isRecording: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: ${props => props.isRecording ? 'var(--color-error)' : 'var(--color-text-muted)'};
  animation: ${props => props.isRecording ? 'pulse 1s infinite' : 'none'};
  
  @keyframes pulse {
    0% { opacity: 1; }
    50% { opacity: 0.3; }
    100% { opacity: 1; }
  }
`;

const AudioControls = styled.div`
  display: flex;
  gap: var(--spacing-xs);
  align-items: center;
`;

const ErrorMessage = styled.div`
  padding: var(--spacing-sm);
  background-color: var(--color-error-light);
  border-radius: var(--border-radius);
  border: 1px solid var(--color-error);
  font-size: 0.875rem;
  color: var(--color-error);
`;

const InfoMessage = styled.div`
  padding: var(--spacing-sm);
  background-color: var(--color-info-light);
  border-radius: var(--border-radius);
  border: 1px solid var(--color-info);
  font-size: 0.875rem;
  color: var(--color-info);
`;

const SuccessMessage = styled.div`
  padding: var(--spacing-sm);
  background-color: var(--color-success-light);
  border-radius: var(--border-radius);
  border: 1px solid var(--color-success);
  font-size: 0.875rem;
  color: var(--color-success);
`;

interface AudioRecorderProps {
  onTranscriptionComplete: (text: string) => void;
  disabled?: boolean;
}

export const AudioRecorderComponent: React.FC<AudioRecorderProps> = ({ 
  onTranscriptionComplete, 
  disabled = false 
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string>('');
  const [recordingDuration, setRecordingDuration] = useState(0);

  // Recording duration timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    if (isRecording) {
      interval = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    } else {
      setRecordingDuration(0);
    }

    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [isRecording]);

  const startRecording = useCallback(async () => {
    if (isRecording || isProcessing || disabled) return;

    try {
      setError('');
      setIsRecording(true);
      
      const result = await window.electronAPI!.startAudioRecording();
      
      if (!result.success) {
        throw new Error(result.error || 'Failed to start recording');
      }
    } catch (error) {
      console.error('Failed to start recording:', error);
      setError(`Failed to start recording: ${error instanceof Error ? error.message : 'Unknown error'}`);
      setIsRecording(false);
    }
  }, [isRecording, isProcessing, disabled]);

  const stopRecording = useCallback(async () => {
    if (!isRecording) return;

    try {
      setIsProcessing(true);
      setIsRecording(false);
      
      const result = await window.electronAPI!.stopAudioRecording();
      
      if (result.success) {
        setError('');
        
        // Handle transcription result
        if (result.transcription && result.transcription.success && result.transcription.text) {
          onTranscriptionComplete(result.transcription.text);
        } else {
          // Fallback if transcription failed
          const fallbackText = result.transcription?.error 
            ? `Audio recorded successfully. Transcription error: ${result.transcription.error}`
            : "Audio recorded successfully. Transcription feature coming soon.";
          onTranscriptionComplete(fallbackText);
        }
      } else {
        setError(result.error || 'Recording failed');
      }
      
    } catch (error) {
      console.error('Failed to complete recording:', error);
      setError(`Failed to process audio: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsProcessing(false);
    }
  }, [isRecording, onTranscriptionComplete]);

  const cancelRecording = useCallback(async () => {
    if (!isRecording) return;

    try {
      await window.electronAPI!.cancelAudioRecording();
      setIsRecording(false);
      setIsProcessing(false);
      setError('');
    } catch (error) {
      console.error('Failed to cancel recording:', error);
      setError('Failed to cancel recording.');
    }
  }, [isRecording]);

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!window.electronAPI) {
    return (
      <AudioContainer>
        <ErrorMessage>
          Audio recording is only available in the desktop app. Please use the Electron version.
        </ErrorMessage>
      </AudioContainer>
    );
  }

  return (
    <AudioContainer>
      <RecordingStatus isRecording={isRecording}>
        <RecordingIndicator isRecording={isRecording} />
        {isRecording 
          ? `Recording... ${formatDuration(recordingDuration)}` 
          : isProcessing 
            ? 'Processing audio...' 
            : 'Ready to record'
        }
      </RecordingStatus>

      <AudioControls>
        <Button
          variant={isRecording ? "secondary" : "outlined"}
          onClick={isRecording ? stopRecording : startRecording}
          disabled={disabled || isProcessing}
          size="small"
        >
          {isRecording ? '⏹️ Stop Recording' : '🎤 Start Recording'}
        </Button>
        
        {isRecording && (
          <Button
            variant="secondary"
            onClick={cancelRecording}
            disabled={disabled}
            size="small"
          >
            Cancel
          </Button>
        )}
      </AudioControls>

      <InfoMessage>
        💡 Tip: Speak clearly and pause briefly between sentences for better accuracy.
        <br />
        📝 Audio is streamed directly to OpenAI Whisper API (no files created).
        <br />
        ✅ No additional software installation required.
        <br />
        🤖 Powered by OpenAI Whisper for high-quality transcription!
        <br />
        🔑 Requires OpenAI API key (set OPENAI_API_KEY environment variable).
        <br />
        🚀 Real-time streaming transcription - no temporary files!
      </InfoMessage>

      {error && (
        <ErrorMessage>
          {error}
        </ErrorMessage>
      )}

    </AudioContainer>
  );
};
