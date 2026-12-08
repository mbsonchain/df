export const galleryViews = ['view one', 'view all'] as const;
export const galleryViewLinks = ['/gallery?view=single', '/gallery?view=all'] as const;

// Keep the gallery links shared from earlier previews working.
export function galleryViewIndex(value: string | null) {
  return ['all', 'scattered', 'multi', 'capsule'].includes(value ?? '') ? 1 : 0;
}
