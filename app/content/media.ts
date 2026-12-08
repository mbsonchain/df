export type HostedVideo = {
  src: string;
  poster?: string;
  captions?: {src: string; language: string; label: string};
};

// Public delivery only. Upload credentials never belong in storefront code.
export const formalMediaBase = 'https://media.strikeout.us/formal/';
export const mediaLibrary: {
  launchVideo?: HostedVideo;
  carlosVideo?: HostedVideo;
  collectiveNote?: string[];
  amorePointImages: {src: string; alt: string}[];
} = {
  carlosVideo: {
    src: `${formalMediaBase}carlosattempt2.mp4`,
    captions: {src: '/captions/carlos-en.vtt?v=3', language: 'en', label: 'English'},
  },
  amorePointImages: [],
};
