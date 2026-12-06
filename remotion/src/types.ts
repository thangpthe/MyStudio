export interface VideoScene {
  imageUrl: string;
  durationSeconds: number;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface VideoCompositionProps {
  title?: string;
  scenes: VideoScene[];
  audioUrl?: string;
  subtitles: SubtitleCue[];
  fps: number;
}
