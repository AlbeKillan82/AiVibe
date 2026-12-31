import React, { useEffect, useState } from 'react';
import { getLocalImage } from '../lib/imageCache';

interface LocalThumbnailProps {
  itemId: string;
  hasLocalImage: boolean;
  alt: string;
  className?: string;
}

export const LocalThumbnail: React.FC<LocalThumbnailProps> = ({
  itemId,
  hasLocalImage,
  alt,
  className = '',
}) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!hasLocalImage) {
      setSrc(null);
      return;
    }
    getLocalImage(itemId).then((dataUrl) => {
      if (active) setSrc(dataUrl);
    });
    return () => {
      active = false;
    };
  }, [itemId, hasLocalImage]);

  if (!src) return null;

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
    />
  );
};
