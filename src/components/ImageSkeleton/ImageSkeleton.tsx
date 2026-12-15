import styles from './ImageSkeleton.module.css';

export interface ImageSkeletonProps {
  variant?: 'image' | 'banner';
  animated?: boolean;
}

export function ImageSkeleton({
  variant = 'image',
  animated = true,
}: ImageSkeletonProps) {
  return (
    <span
      className={styles.skeleton}
      data-animated={animated}
      aria-hidden="true"
    >
      {variant === 'banner' && (
        <svg className={styles.meeple} viewBox="0 0 64 64" focusable="false">
          <path
            fill="currentColor"
            d="M32 5c-6 0-10 5-9 11l-2 2c-5 2-11 6-16 12-2 3 0 7 4 7l12-3-7 19c-1 3 1 5 4 5h6c2 0 3-1 4-3l4-8 4 8c1 2 2 3 4 3h6c3 0 5-2 4-5l-7-19 12 3c4 0 6-4 4-7-5-6-11-10-16-12l-2-2c1-6-3-11-9-11Z"
          />
        </svg>
      )}
    </span>
  );
}
