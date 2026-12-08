export type HostedVideo = {
  src: string;
  poster?: string;
  captions?: {src: string; language: string; label: string};
};

// Public delivery only. Upload credentials never belong in storefront code.
export const mediaLibrary: {
  launchVideo?: HostedVideo;
  carlosVideo?: HostedVideo;
  collectiveNote?: string[];
  amorePointImages: {src: string; alt: string}[];
} = {
  carlosVideo: {
    src: 'https://cdn.shopify.com/videos/c/o/v/0c371d01d53f462fbbf81378b74d3577.mp4',
    captions: {src: '/captions/carlos-en.vtt?v=4', language: 'en', label: 'English'},
  },
  amorePointImages: [],
};
