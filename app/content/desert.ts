import type {HostedVideo} from './media';

export type Offering = {
  id: string;
  kind: 'text' | 'video' | 'website' | 'collage';
  location: string;
  detail: string;
  title: string;
  description: string;
  href?: string;
  cover?: string;
};

export type ArchiveWork = Offering & {
  href: string;
  linkLabel: string;
  video?: HostedVideo;
};
